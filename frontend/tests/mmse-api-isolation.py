"""T-020 MMSE 真实接口流程与数据隔离冒烟测试（对运行中的演示服务执行）。

用法：先启动 `node tests/t019-demo.mjs`（frontend 目录），再运行
    python frontend/tests/mmse-api-isolation.py [base_url]
默认 base_url = http://127.0.0.1:54173/api。
验证：两份虚构答卷（A 卷全 1 分、C 卷仅原答）互不串读；提交→快照→复核（通过/退回）→修订再提交；
未评分提交 422；家属 MMSE 只读；预置待复核快照为模拟患者问卷 28/30。
脚本会修改演示服务数据，跑完请重启演示服务恢复预置数据。
"""
import json, os, sys, urllib.request, http.cookiejar

BASE = (sys.argv[1] if len(sys.argv) > 1 else os.environ.get('AD_SCALE_DEMO_URL', 'http://127.0.0.1:54173')).rstrip('/') + '/api'


class Client:
    def __init__(self):
        self.jar = http.cookiejar.CookieJar()
        self.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))
        self.token = None

    def req(self, method, path, body=None, token=None):
        headers = {'Accept': 'application/json'}
        data = None
        if body is not None:
            data = json.dumps(body).encode()
            headers['Content-Type'] = 'application/json'
        if token:
            headers['X-XSRF-TOKEN'] = token
        r = urllib.request.Request(BASE + path, data=data, headers=headers, method=method)
        try:
            with self.op.open(r) as resp:
                raw = resp.read().decode()
                return resp.status, (json.loads(raw) if raw else None)
        except urllib.error.HTTPError as e:
            raw = e.read().decode()
            return e.code, (json.loads(raw) if raw else None)

    def csrf(self):
        s, d = self.req('GET', '/auth/csrf')
        self.token = d['token']
        return self.token


doc = Client()
s, d = doc.req('GET', '/auth/csrf')
s, d = doc.req('POST', '/auth/login', {'username': 'doctor', 'password': 'test-fixture'}, d['token'])
assert s == 200, (s, d)
print('[1] doctor login ok')

s, d = doc.req('GET', '/patients')
pid = d['items'][0]['patientId']
s, d = doc.req('GET', f'/patients/{pid}/assessments')
records = [(a['assessedAt'], r) for a in d['items'] for r in a['records']]
print('[2] history records:', [(r['status'], r.get('latestSubmissionId')) for _, r in records])
draft = next(r for _, r in records if r['status'] == 'DRAFT')
review = next(r for _, r in records if r['status'] == 'PENDING_REVIEW')
assert review.get('latestSubmissionId'), 'review record should carry latestSubmissionId'

# 新建第二份草稿记录（记录 C）
s, d = doc.req('POST', f'/patients/{pid}/assessments', {
    'assessedAt': '2026-12-25T02:00:00.000Z',
    'scales': [{'scaleCode': 'MMSE', 'scaleVersion': '1'}],
    'confirmedProfileFields': [],
}, doc.csrf())
assert s == 201, (s, d)
record_c = d['records'][0]['recordId']
print('[3] created record C:', record_c)


def fill(record_id, prefix):
    def tok(): return doc.csrf()
    changes, score_changes = [], []
    for n in range(1, 31):
        p = str(n).zfill(2)
        changes.append({'fieldId': f'mmse.item_{p}.answer', 'occurrenceKey': 'default',
                        'answerState': 'ANSWERED', 'value': f'{prefix}-{n}'})
        if prefix == 'A':
            score_changes.append({'fieldId': f'mmse.item_{p}.score', 'occurrenceKey': 'default',
                                  'answerState': 'ANSWERED', 'value': 1})
    payload = {'expectedRevision': None, 'changes': changes}
    if score_changes:
        payload['scoreChanges'] = score_changes
    return tok(), payload


# 记录 A（预置草稿）填入 A 卷
s, d = doc.req('GET', f'/scale-records/{draft["recordId"]}')
assert s == 200 and d['status'] == 'DRAFT' and d['effectiveActions'] == ['READ', 'ASSESS', 'SUBMIT'], d
_, payload = fill(draft['recordId'], 'A')
payload['expectedRevision'] = d['revision']
s, d = doc.req('PATCH', f'/scale-records/{draft["recordId"]}/answers', payload, doc.csrf())
assert s == 200 and len(d['answers']) == 30 and len(d['scores']) == 30, (s, d)
rev_a = d['revision']
print('[4] record A saved (answers+scores), revision', rev_a)

# 记录 C 填入 C 卷
_, payload = fill(record_c, 'C')
payload['expectedRevision'] = 0
s, d = doc.req('PATCH', f'/scale-records/{record_c}/answers', payload, doc.csrf())
assert s == 200, (s, d)
print('[5] record C saved')

# 数据隔离：A / C / 待复核记录各读各的
s, a = doc.req('GET', f'/scale-records/{draft["recordId"]}')
s, c = doc.req('GET', f'/scale-records/{record_c}')
s, r = doc.req('GET', f'/scale-records/{review["recordId"]}')
ans_a = {e['fieldId']: e['value'] for e in a['answers']}
ans_c = {e['fieldId']: e['value'] for e in c['answers']}
ans_r = {e['fieldId']: e['value'] for e in r['answers']}
assert ans_a['mmse.item_01.answer'] == 'A-1' and ans_c['mmse.item_01.answer'] == 'C-1'
assert ans_a['mmse.item_30.answer'] == 'A-30' and ans_c['mmse.item_30.answer'] == 'C-30'
assert ans_r['mmse.item_01.answer'] == '2026' and ans_a['mmse.item_01.answer'] != ans_r['mmse.item_01.answer']
sc_a = {e['fieldId']: e['value'] for e in a['scores']}
assert sc_a['mmse.item_01.score'] == 1 and c['scores'] == []
print('[6] isolation ok: A=1分卷 / C=仅原答未评卷 / 待复核=模拟问卷，互不串读')

# 提交 A → 待复核
s, d = doc.req('POST', f'/scale-records/{draft["recordId"]}/submissions',
               {'expectedRevision': rev_a}, doc.csrf())
assert s == 201 and d['status'] == 'PENDING_REVIEW', (s, d)
sub_a = d['submissionId']
rev_a = d['revision']
s, a = doc.req('GET', f'/scale-records/{draft["recordId"]}')
assert a['status'] == 'PENDING_REVIEW' and a['effectiveActions'] == ['READ', 'REVIEW'], a
# 草稿提交后不可再改
s, d2 = doc.req('PATCH', f'/scale-records/{draft["recordId"]}/answers',
                {'expectedRevision': rev_a, 'changes': [{'fieldId': 'mmse.item_01.answer', 'occurrenceKey': 'default', 'answerState': 'ANSWERED', 'value': 'X'}]}, doc.csrf())
assert s == 409, (s, d2)
print('[7] record A submitted -> PENDING_REVIEW, further edits rejected 409')

# 快照回读
s, snap = doc.req('GET', f'/scale-records/{draft["recordId"]}/submissions/{sub_a}')
assert s == 200 and len(snap['answers']) == 30 and len(snap['scores']) == 30, (s, snap)
assert {e['fieldId']: e['value'] for e in snap['answers']}['mmse.item_02.answer'] == 'A-2'
print('[8] snapshot A read ok')

# 复核 A：通过
s, rv = doc.req('POST', f'/scale-records/{draft["recordId"]}/submissions/{sub_a}/review',
                {'expectedRevision': rev_a, 'decision': 'APPROVE'}, doc.csrf())
assert s == 201 and rv['status'] == 'APPROVED', (s, rv)
rev_a = rv['revision']
# 重复复核 409
s, dup = doc.req('POST', f'/scale-records/{draft["recordId"]}/submissions/{sub_a}/review',
                 {'expectedRevision': rev_a, 'decision': 'APPROVE'}, doc.csrf())
assert s == 409, (s, dup)
s, snap = doc.req('GET', f'/scale-records/{draft["recordId"]}/submissions/{sub_a}')
assert snap['review']['decision'] == 'APPROVE'
print('[9] review A approve -> APPROVED; duplicate review 409')

# 提交 C 缺评分 → 422（30 项）
s, d = doc.req('POST', f'/scale-records/{record_c}/submissions', {'expectedRevision': 1}, doc.csrf())
assert s == 422 and d['code'] == 'VALIDATION_FAILED' and len(d['fieldErrors']) == 30, (s, d)
print('[10] unscored submit rejected 422 with 30 fieldErrors')

# C 评 0 分并提交 → 退回
score_changes = [{'fieldId': f'mmse.item_{str(n).zfill(2)}.score', 'occurrenceKey': 'default',
                  'answerState': 'ANSWERED', 'value': 0} for n in range(1, 31)]
s, d = doc.req('PATCH', f'/scale-records/{record_c}/answers',
               {'expectedRevision': 1, 'scoreChanges': score_changes}, doc.csrf())
assert s == 200, (s, d)
s, d = doc.req('POST', f'/scale-records/{record_c}/submissions', {'expectedRevision': d['revision']}, doc.csrf())
assert s == 201, (s, d)
sub_c = d['submissionId']
s, rv = doc.req('POST', f'/scale-records/{record_c}/submissions/{sub_c}/review',
                {'expectedRevision': d['revision'], 'decision': 'RETURN', 'reason': '请核对 2.4 日期评分'}, doc.csrf())
assert s == 201 and rv['status'] == 'RETURNED', (s, rv)
s, c = doc.req('GET', f'/scale-records/{record_c}')
assert c['status'] == 'RETURNED' and c['effectiveActions'] == ['READ', 'ASSESS', 'SUBMIT']
# 退回后修订并重新提交
s, d = doc.req('PATCH', f'/scale-records/{record_c}/answers',
               {'expectedRevision': rv['revision'], 'scoreChanges': [{'fieldId': 'mmse.item_04.score', 'occurrenceKey': 'default', 'answerState': 'ANSWERED', 'value': 1}]}, doc.csrf())
assert s == 200, (s, d)
s, d = doc.req('POST', f'/scale-records/{record_c}/submissions', {'expectedRevision': d['revision']}, doc.csrf())
assert s == 201 and d['submissionId'] != sub_c, (s, d)
print('[11] record C: return + revise + resubmit ok, new submission', d['submissionId'])

# 家属只读
fam = Client()
s, d = fam.req('GET', '/auth/csrf')
s, d = fam.req('POST', '/auth/login', {'username': 'family', 'password': 'test-fixture'}, d['token'])
s, d = fam.req('GET', f'/scale-records/{review["recordId"]}')
assert s == 200 and d['effectiveActions'] == ['READ'] and d['editableFieldIds'] == [], d
s, d = fam.req('POST', f'/scale-records/{review["recordId"]}/submissions', {'expectedRevision': d.get('revision', 0)}, fam.csrf())
assert s in (403, 409), (s, d)
print('[12] family read-only ok (READ, no editable fields, submit rejected)')

# 待复核预置记录：快照 = 模拟患者问卷 28/30
s, r = doc.req('GET', f'/scale-records/{review["recordId"]}')
s, snap = doc.req('GET', f'/scale-records/{review["recordId"]}/submissions/{review["latestSubmissionId"]}')
scores = {e['fieldId']: e for e in snap['scores']}
ones = sum(1 for n in range(1, 31) if scores[f'mmse.item_{str(n).zfill(2)}.score'].get('value') == 1)
zeros = sum(1 for n in range(1, 31) if scores[f'mmse.item_{str(n).zfill(2)}.score'].get('answerState') == 'ANSWERED' and scores[f'mmse.item_{str(n).zfill(2)}.score'].get('value') == 0)
assert ones == 28 and zeros == 2, (ones, zeros)
print(f'[13] seeded review snapshot = simulated questionnaire: {ones} correct, {zeros} wrong (28/30), submittedBy:', snap['submittedBy'])

print('ALL MMSE API CHECKS PASSED')
