#!/usr/bin/env python3
"""把五份字段分片合并为 docs/week1/field-dictionary.csv（T-011）。

用法（仓库根目录执行）：

    python tests/tools/merge_field_dictionaries.py \
        --t007 docs/week1/field-dictionary-t007.csv \
        --t008 docs/week1/field-dictionary-t008.csv \
        --t009 docs/week1/field-dictionary-t009.csv \
        --t010 docs/week1/field-dictionary-t010.csv \
        --cdr-adas docs/week1/field-dictionary-cdr-adas.csv \
        --out docs/week1/field-dictionary.csv

规则见 docs/week1/field-dictionary-merge-plan.md。
正式输出要求五份分片行数正确。显式使用 --preview 可生成分片未齐的预览。
两种模式都校验字段取值与疑点登记，校验失败时不写出 CSV。
"""

import argparse
from collections import Counter
import csv
import io
from pathlib import Path
import re
import sys
from tempfile import NamedTemporaryFile

# 分片顺序：主表、普通问卷、计分量表、专用题型、独立量表。
SHARD_ORDER = ['t008', 't009', 't007', 't010', 'cdr-adas']

MISSING_STATE = {
    '未填': '未填',
    '未填；条件不适用': '未填、条件不适用',
    '未填；不适用(NA)': '未填、条件不适用',
    '未填；条件不适用；无法回答（无法完成）': '未填、条件不适用、无法完成',
    '未填；无法完成': '未填、无法完成',
    '未填；条件不适用；无法完成': '未填、条件不适用、无法完成',
    '未填；未查': '未填、未查',
}

ROLE = {
    '医务人员': '医务人员',
    '医务评定人员': '医务评定人员',
    '医生': '医生',
    '系统（只读来源）': '系统（只读）',
    '医务人员；其他账号待授权确认': '医务人员、其他账号（待授权）',
    '医务人员；家属待授权确认': '医务人员、家属（待授权）',
    '医务人员、家属（待授权）': '医务人员、家属（待授权）',
    '医务人员（家属可录范围待 T-003／T-012 确认）': '医务人员、家属（待授权）',
}

CONFIRM = {
    '原文已核对': ('已核对', '—'),
    '原文已核对；项目口径已确认': ('已确认', '—'),
    '原文已核对；录入口径已确认': ('已确认', '—'),
    '原文已核对；分档边界已确认': ('已确认', '—'),
    '原文已核对；待BE2复核': ('待复核', 'BE2'),
    '原文已核对；待FE1复核': ('待复核', 'FE1'),
    '原文已核对；待FE2复核': ('待复核', 'FE2'),
    '原文已核对；待QA复核': ('待复核', 'QA'),
    '原文已核对；疑点待确认': ('待确认', '见疑点'),
    '题号跳号（缺2），待确认': ('待确认', '见疑点'),
}

MODULE_PREFIX = {
    'HAMD': 'hamd', 'HAMA': 'hama', 'HANDEDNESS': 'handedness', 'NPI': 'npi', 'PSQI': 'psqi',
    'MAIN-COVER': 'cover', 'DEMOGRAPHICS': 'demographics', 'MEDICAL-HISTORY': 'history',
    'LIFESTYLE': 'lifestyle', 'SCD-INTERVIEW-PAT': 'scd_interview', 'SCD-INTERVIEW-INF': 'scd_informant',
    'CURRENT-HISTORY': 'current_history', 'LABS': 'labs', 'BIOMARKERS': 'biomarkers',
    'DIAGNOSIS': 'diagnosis', 'FOLLOWUP': 'followup',
    'SCD-Q9': 'scdq9', 'GDS': 'gds', 'FAQ': 'faq', 'ECOG': 'ecog', 'RBDSQ': 'rbdsq', 'ESS': 'ess',
    'MMSE': 'mmse', 'AVLT': 'avlt', 'VFT': 'vft', 'BNT': 'bnt', 'STT': 'stt',
    'LOGICAL-MEMORY': 'logical_memory', 'MES': 'mes', 'MOCA-B': 'moca_b',
    '情景选择题': 'scenario', 'CDR': 'cdr', 'ADAS-Cog': 'adas',
}

# 模块在总表中的排列顺序
MODULE_ORDER = [
    'MAIN-COVER', 'DEMOGRAPHICS', 'MEDICAL-HISTORY', 'LIFESTYLE', 'SCD-INTERVIEW-PAT',
    'SCD-INTERVIEW-INF', 'CURRENT-HISTORY', 'LABS', 'BIOMARKERS', 'DIAGNOSIS', 'FOLLOWUP',
    'SCD-Q9', 'GDS', 'FAQ', 'ECOG', 'RBDSQ', 'ESS', '情景选择题',
    'HAMD', 'HAMA', 'HANDEDNESS', 'NPI', 'PSQI',
    'MMSE', 'AVLT', 'VFT', 'BNT', 'STT', 'LOGICAL-MEMORY', 'MES', 'MOCA-B',
    'CDR', 'ADAS-Cog',
]

EXPECTED_SHARD_ROWS = {"t007": 152, "t008": 190, "t009": 91, "t010": 629, "cdr-adas": 48}
FORMAL_OUTPUT = Path("docs/week1/field-dictionary.csv")
PREVIEW_OUTPUT = FORMAL_OUTPUT.with_name("field-dictionary-preview.csv")
ISSUE_LEDGER = FORMAL_OUTPUT.with_name("material-issues.md")

# 仅重现 PR #11 的旧阶段表时使用，正式汇总以分片的规则版本为准。
LEGACY_SCENARIO_VERSION_IDS = {
    "scenario.cog_01.answer", "scenario.cog_03.answer", "scenario.cog_04.answer",
    "scenario.emo_01.answer", "scenario.emo_02.answer", "scenario.emo_03.answer",
}


def read(path):
    with io.open(path, encoding='utf-8-sig', newline='') as f:
        reader = csv.DictReader(f)
        return reader.fieldnames, list(reader)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--t007', required=True)
    ap.add_argument('--t008', required=True)
    ap.add_argument('--t009', required=True)
    ap.add_argument('--t010', help='T-010 字段字典，正式汇总必填')
    ap.add_argument('--cdr-adas', required=True, dest='cdr_adas')
    ap.add_argument('--issues', type=Path, default=ISSUE_LEDGER, help='材料疑点台账 Markdown 文件')
    ap.add_argument('--preview', action='store_true', help='允许分片未齐的预汇总，仍执行字段校验')
    ap.add_argument('--out', type=Path)
    args = ap.parse_args()
    output = args.out or (PREVIEW_OUTPUT if args.preview else FORMAL_OUTPUT)
    if args.preview and output.resolve().name.casefold() == FORMAL_OUTPUT.name:
        ap.error('预汇总请使用独立输出文件，不能写入正式总表')
    if not args.preview and not args.t010:
        ap.error('正式汇总须提供 --t010')
    try:
        ledger = args.issues.read_text(encoding='utf-8-sig')
    except (OSError, UnicodeError) as error:
        ap.error('无法读取疑点台账 %s：%s' % (args.issues, error))
    known_issues = set(re.findall(r'^\|[^\S\n]*(MAT-[A-Z0-9-]+)[^\S\n]*\|', ledger, re.MULTILINE))

    paths = {'t007': args.t007, 't008': args.t008, 't009': args.t009,
             't010': args.t010, 'cdr-adas': args.cdr_adas}
    errors, warns = [], []
    rows = []
    header = None

    for shard in SHARD_ORDER:
        if not paths[shard]:
            warns.append('%s 尚未提供' % shard)
            continue
        h, rs = read(paths[shard])
        expected = EXPECTED_SHARD_ROWS[shard]
        if len(rs) != expected:
            message = '%s 行数 %d，预期 %d' % (shard, len(rs), expected)
            (warns if args.preview else errors).append(message)
        if header is None:
            header = h
        elif h != header:
            errors.append('%s 表头与首个分片不一致' % shard)

        for r in rs:
            if not (r.get('规则版本') or '').strip():
                if (args.preview and shard == 't009' and len(rs) == 84
                        and r['所属模块'] == '情景选择题' and r['字段ID'] in LEGACY_SCENARIO_VERSION_IDS):
                    r['规则版本'] = 'ad-course-scenario-v1'
                else:
                    errors.append('%s 缺少规则版本：%s' % (r['字段ID'], r['显示名称']))

            # 模块与 ID 前缀必须对应
            mod = r['所属模块']
            pref = r['字段ID'].split('.')[0]
            want = MODULE_PREFIX.get(mod)
            if want is None:
                errors.append('%s 出现未登记模块名：%s' % (r['字段ID'], mod))
            elif pref != want:
                errors.append('%s 的 ID 前缀 %s 与模块 %s 不匹配（应为 %s）' % (r['字段ID'], pref, mod, want))

            # 词表归一
            raw = (r.get('允许缺失状态') or '').strip()
            if raw not in MISSING_STATE:
                errors.append('%s 出现未登记的缺失状态：%s' % (r['字段ID'], raw))
            else:
                r['允许缺失状态'] = MISSING_STATE[raw]

            raw = (r.get('允许录入角色') or '').strip()
            if raw not in ROLE:
                errors.append('%s 出现未登记的录入角色：%s' % (r['字段ID'], raw))
            else:
                r['允许录入角色'] = ROLE[raw]

            raw = (r.get('确认状态') or '').strip()
            if raw not in CONFIRM:
                errors.append('%s 出现未登记的确认状态：%s' % (r['字段ID'], raw))
                r['确认状态'], r['复核岗位'] = raw, '—'
            else:
                r['确认状态'], r['复核岗位'] = CONFIRM[raw]

            # 疑点编号：统一半角分号
            if r.get('疑点ID'):
                parts = [p.strip() for p in r['疑点ID'].replace('；', ';').split(';') if p.strip()]
                r['疑点ID'] = ';'.join(parts)
                for issue_id in sorted(set(parts) - known_issues):
                    errors.append('%s 引用未登记的疑点：%s' % (r['字段ID'], issue_id))
                if len(parts) > 1 and len(set(parts)) < len(parts):
                    warns.append('%s 疑点编号重复：%s' % (r['字段ID'], r['疑点ID']))
            else:
                r['疑点ID'] = ''

            # 排序键
            page = r.get('PDF物理页') or '0'
            try:
                page_i = int(page.split('-')[0])
            except ValueError:
                page_i = 999
                warns.append('%s 页码不是整数：%s' % (r['字段ID'], page))
            r['_key'] = (MODULE_ORDER.index(mod) if mod in MODULE_ORDER else 999,
                         page_i, r.get('原题号') or '', r['字段ID'])
            rows.append(r)

    counts = Counter(r['字段ID'] for r in rows)
    dup = sorted(field_id for field_id, count in counts.items() if count > 1)
    if dup:
        errors.append('字段 ID 重复：%s' % ', '.join(dup[:10]))

    if errors:
        print('合并中止，共 %d 个错误：' % len(errors))
        for e in errors[:40]:
            print('  ERROR', e)
        if len(errors) > 40:
            print('  ... 其余 %d 条省略' % (len(errors) - 40))
        return 1

    rows.sort(key=lambda r: r['_key'])

    out_header = list(header)
    out_header.insert(out_header.index('确认状态') + 1, '复核岗位')

    stream = NamedTemporaryFile(
        mode='w', encoding='utf-8-sig', newline='', dir=output.parent, delete=False,
    )
    temporary = Path(stream.name)
    try:
        with stream:
            writer = csv.DictWriter(stream, fieldnames=out_header, extrasaction='ignore', lineterminator='\n')
            writer.writeheader()
            writer.writerows(rows)
        temporary.replace(output)
    finally:
        temporary.unlink(missing_ok=True)

    label = '预汇总' if args.preview else '正式总表'
    print('已写出%s %s：%d 行 × %d 列' % (label, output, len(rows), len(out_header)))
    if warns:
        print('提示 %d 条：' % len(warns))
        for x in warns[:20]:
            print('  WARN', x)
    return 0


if __name__ == '__main__':
    sys.exit(main())
