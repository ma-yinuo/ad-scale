import { JSDOM } from 'jsdom'

// 按仓库 docs/week1/api.md 与后端 MmseService / MmseController 的契约模拟一个假后端，
// 验证 BNT 三端在真实接口模式（?recordId=…）下的请求/响应是否符合约定。
const BASE = 'http://127.0.0.1:8765/'
const results = []
function check(name, cond, extra) {
  results.push({ name, ok: !!cond, extra })
  console.log((cond ? 'PASS' : 'FAIL') + ' - ' + name + (cond ? '' : ' :: ' + (extra || '')))
}
function sameJson(a, b) { return JSON.stringify(a) === JSON.stringify(b) }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const q = (dom, sel) => dom.window.document.querySelector(sel)
const qa = (dom, sel) => Array.from(dom.window.document.querySelectorAll(sel))
const bodyText = (dom) => dom.window.document.body.textContent
function click(dom, el) {
  if (!el) throw new Error('click target missing')
  el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }))
}
function choose(dom, sel) {
  const el = q(dom, sel)
  if (!el) throw new Error('choose target missing: ' + sel)
  el.checked = true
  el.dispatchEvent(new dom.window.Event('change', { bubbles: true }))
  return el
}
function input(dom, el, value) {
  if (!el) throw new Error('input target missing')
  el.value = value
  el.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
}
function entry(fieldId, answerState, value) {
  return { fieldId, occurrenceKey: 'default', answerState, value }
}

// ---------- 假后端状态 ----------
const HINT2_8 = '枝头开放、有花瓣和香气、供人观赏的植物'
let baseAnswers = []
let server = null
let requests = []
function initAnswers() {
  baseAnswers = [
    entry('bnt.item_02.initial_answer', 'ANSWERED', '树'),
    entry('bnt.item_03.initial_answer', 'ANSWERED', '树'),
    entry('bnt.item_03.recognition_answer', 'ANSWERED', '吸管'),
    entry('bnt.item_08.initial_answer', 'ANSWERED', '（示例误答）'),
    entry('bnt.item_08.cue_attempts', 'ANSWERED', [
      { type: '语义', cueText: '植物', answer: '（示例误答）' },
      { type: '语义', cueText: HINT2_8, answer: '花' }
    ]),
    entry('bnt.item_08.recognition_answer', 'ANSWERED', '花')
  ]
}
function resetServer(patch) {
  server = Object.assign({
    status: 'DRAFT', revision: 2, actions: ['READ', 'ASSESS', 'SUBMIT'],
    editableFieldIds: ['bnt.item_02.judgement', 'bnt.total_score'],
    answers: JSON.parse(JSON.stringify(baseAnswers)),
    returnReview: null, review: null, snapshotId: '', snapshot: null,
    configFields: []
  }, patch || {})
  requests = []
}
function recordBody() {
  const r = {
    recordId: 'rec-bnt-01', scaleCode: 'BNT', scaleVersion: '1', ruleVersion: 'ad-course-bnt-v1',
    status: server.status, revision: server.revision, assessmentId: 'a-001',
    answers: server.answers, scores: [],
    effectiveActions: server.actions, editableFieldIds: server.editableFieldIds, reuseSources: {}
  }
  if (server.returnReview) r.returnReview = server.returnReview
  return r
}
function snapshotBody() {
  if (!server.snapshot) return null
  const snap = {
    recordId: 'rec-bnt-01', submissionId: 'sub-api-01',
    submittedAt: server.snapshot.submittedAt, submittedBy: server.snapshot.submittedBy,
    answers: server.snapshot.answers, scores: []
  }
  if (server.review) snap.review = server.review
  return snap
}
function fakeFetch(url, init) {
  const method = (init && init.method) || 'GET'
  const body = init && init.body ? JSON.parse(init.body) : undefined
  const headers = (init && init.headers) || {}
  requests.push({ method, url: String(url), headers, body })
  const json = (status, obj) => Promise.resolve({
    ok: status >= 200 && status < 300, status, text: () => Promise.resolve(JSON.stringify(obj))
  })
  const R = '/api/scale-records/rec-bnt-01'
  if (url === '/api/auth/csrf' && method === 'GET') return json(200, { token: 'csrf-token-1', headerName: 'X-XSRF-TOKEN' })
  if (url === R + '/configuration' && method === 'GET') {
    return json(200, { recordId: 'rec-bnt-01', scaleCode: 'BNT', scaleVersion: '1', ruleVersion: 'ad-course-bnt-v1', status: server.status, revision: server.revision, fields: server.configFields, editableFieldIds: server.editableFieldIds })
  }
  if (url === R && method === 'GET') return json(200, recordBody())
  if (url === R + '/answers' && method === 'PATCH') {
    if (!body || body.expectedRevision !== server.revision) return json(409, { code: 'REVISION_CONFLICT', message: '记录修订号已变更' })
    ;(body.changes || []).forEach((c) => {
      server.answers = server.answers.filter((e) => e.fieldId !== c.fieldId).concat([c])
      // 模拟后端 applyConditions：控制项改为 false → 条件字段降为 NOT_APPLICABLE；为 true → 恢复 UNANSWERED
      const m = /^(bnt\.item_\d+)\.(cue_needed|recognition_needed)$/.exec(c.fieldId)
      if (m) {
        const dep = m[1] + (m[2] === 'cue_needed' ? '.cue_attempts' : '.recognition_answer')
        const enabled = c.answerState === 'ANSWERED' && c.value === true
        const existing = server.answers.find((e) => e.fieldId === dep)
        if (!enabled) {
          server.answers = server.answers.filter((e) => e.fieldId !== dep).concat([entry(dep, 'NOT_APPLICABLE', null)])
        } else if (existing && existing.answerState === 'NOT_APPLICABLE') {
          server.answers = server.answers.filter((e) => e.fieldId !== dep).concat([entry(dep, 'UNANSWERED', null)])
        }
      }
    })
    server.revision += 1
    const res = recordBody()
    delete res.returnReview
    res.answers = server.answers; res.scores = []
    return json(200, res)
  }
  if (url === R + '/submissions' && method === 'POST') {
    if (!body || body.expectedRevision !== server.revision) return json(409, { code: 'REVISION_CONFLICT', message: '记录修订号已变更' })
    server.status = 'PENDING_REVIEW'; server.actions = ['READ']; server.editableFieldIds = []
    server.snapshotId = 'sub-api-01'
    server.revision += 1
    server.snapshot = { submittedAt: '2026-12-29T10:20:00+08:00', submittedBy: '录入员 01', answers: JSON.parse(JSON.stringify(server.answers)) }
    return json(201, { recordId: 'rec-bnt-01', submissionId: 'sub-api-01', status: 'PENDING_REVIEW', revision: server.revision })
  }
  if (url === R + '/submissions/sub-api-01' && method === 'GET') {
    const snap = snapshotBody()
    return snap ? json(200, snap) : json(404, { code: 'NOT_FOUND', message: '记录不存在或不可见' })
  }
  if (url === R + '/submissions/sub-api-01/review' && method === 'POST') {
    if (!body || body.expectedRevision !== server.revision) return json(409, { code: 'REVISION_CONFLICT', message: '记录修订号已变更' })
    if (server.status !== 'PENDING_REVIEW' || server.review) return json(409, { code: 'STATE_CONFLICT', message: '记录状态或提交对象不符' })
    const decision = body.decision
    const reason = body.reason == null ? '' : String(body.reason).trim()
    if (decision !== 'APPROVE' && decision !== 'RETURN') {
      return json(422, { code: 'VALIDATION_FAILED', message: '提交的数据未通过校验', fieldErrors: [{ fieldId: null, occurrenceKey: null, path: 'decision', message: '请选择通过或退回' }] })
    }
    if (decision === 'APPROVE' && reason) {
      return json(422, { code: 'VALIDATION_FAILED', message: '提交的数据未通过校验', fieldErrors: [{ fieldId: null, occurrenceKey: null, path: 'reason', message: '仅退回时填写原因，长度为 1 至 1000 字符' }] })
    }
    if (decision === 'RETURN' && (!reason || reason.length > 1000)) {
      return json(422, { code: 'VALIDATION_FAILED', message: '提交的数据未通过校验', fieldErrors: [{ fieldId: null, occurrenceKey: null, path: 'reason', message: '仅退回时填写原因，长度为 1 至 1000 字符' }] })
    }
    server.review = { reviewId: 'rev-api-01', decision: decision, reason: decision === 'RETURN' ? reason : null, reviewedBy: '录入员 01', reviewedAt: '2026-12-29T10:30:00+08:00' }
    server.status = decision === 'APPROVE' ? 'APPROVED' : 'RETURNED'
    server.actions = ['READ']; server.editableFieldIds = []
    if (decision === 'RETURN') server.returnReview = { reason: reason, reviewedBy: '录入员 01' }
    server.revision += 1
    return json(201, { recordId: 'rec-bnt-01', submissionId: 'sub-api-01', reviewId: 'rev-api-01', status: server.status, revision: server.revision })
  }
  if (String(url).indexOf('/api/patients/P-001/assessments') === 0 && method === 'GET') {
    return json(200, {
      items: [{
        assessmentId: 'a-001', assessedAt: '2026-12-29T10:20:00+08:00',
        records: [{ recordId: 'rec-bnt-01', scaleCode: 'BNT', status: server.status, origin: 'LOCAL', scaleVersion: '1', ruleVersion: 'ad-course-bnt-v1', revision: server.revision, latestSubmissionId: server.snapshotId || null }],
        statusCounts: { [server.status]: 1 }
      }], total: 1, page: 1, size: 100
    })
  }
  return json(404, { code: 'NOT_FOUND', message: '未匹配 ' + method + ' ' + url })
}
async function load(page) {
  const dom = await JSDOM.fromURL(BASE + page, {
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true,
    beforeParse(window) { window.fetch = (url, init) => fakeFetch(String(url), init) }
  })
  await new Promise((resolve) => {
    if (dom.window.document.readyState === 'complete') return resolve()
    dom.window.addEventListener('load', () => resolve())
  })
  await wait(220)
  return dom
}

// ========== 1. 评分端 真实接口模式：DRAFT 读取 → 保存 → 提交 ==========
initAnswers()
resetServer()
let dom = await load('bnt-form-scored.html?recordId=rec-bnt-01&patientId=P-001&assessedAt=2026-12-29')
check('API scored: 读取 /configuration 与 GET 记录详情', requests.some((r) => r.method === 'GET' && r.url === '/api/scale-records/rec-bnt-01/configuration') && requests.some((r) => r.method === 'GET' && r.url === '/api/scale-records/rec-bnt-01'))
check('API scored: 患者首命名只读回显（answers→字段）', q(dom, 'input[data-role="initial"][data-item="2"]').value === '树' && q(dom, 'input[data-role="initial"][data-item="2"]').disabled)
check('API scored: 患者辨认所选答案只读回显', q(dom, 'input[data-role="recognition"][data-item="3"][value="吸管"]').checked && q(dom, 'input[data-role="recognition"][data-item="3"]').disabled)
const words8 = qa(dom, '#item-08 .bnt-cue-word')
const ans8 = qa(dom, '#item-08 input[data-role="cue-answer"]')
check('API scored: 患者两层提示词与作答只读回显', words8.length === 2 && words8[0].textContent === '植物' && words8[1].textContent === HINT2_8 && ans8.length === 2 && ans8[0].disabled && ans8[1].value === '花')
check('API scored: 按 editableFieldIds 开放医生评分字段', !q(dom, 'input[data-role="judge"][data-item="2"][data-stage="initial"]').disabled && !q(dom, 'input[data-role="total"]').disabled && q(dom, 'input[data-role="judge"][data-item="3"][data-stage="initial"]').disabled)
check('API scored: 无添加提示记录按钮（患者内容只读）', qa(dom, '[data-action="add-cue"]').length === 0)

choose(dom, 'input[data-role="judge"][data-item="2"][data-stage="initial"][value="正确"]')
input(dom, q(dom, 'input[data-role="total"]'), '27')
click(dom, q(dom, '[data-action="save"]'))
await wait(160)
const patchReq = requests.find((r) => r.method === 'PATCH' && r.url === '/api/scale-records/rec-bnt-01/answers')
check('API: PATCH /answers 请求体符合约定（expectedRevision + changes + occurrenceKey/answerState）', !!patchReq && patchReq.body.expectedRevision === 2 && Array.isArray(patchReq.body.changes) && patchReq.body.changes.length === 2 && patchReq.body.changes.every((c) => /\.judgement$/.test(c.fieldId) || c.fieldId === 'bnt.total_score') && patchReq.body.changes.every((c) => c.occurrenceKey === 'default' && ['ANSWERED', 'UNABLE_TO_COMPLETE'].includes(c.answerState)) && patchReq.body.changes.some((c) => c.fieldId === 'bnt.item_02.judgement' && Array.isArray(c.value) && c.value[0].stage === '首次命名' && c.value[0].result === '正确') && patchReq.body.changes.some((c) => c.fieldId === 'bnt.total_score' && c.value === 27), JSON.stringify(patchReq && patchReq.body))
check('API: 写请求按 POST /submissions 约定携带 CSRF 头（X-XSRF-TOKEN）', !!patchReq && patchReq.headers['X-XSRF-TOKEN'] === 'csrf-token-1')
check('API: PATCH 后重新读取详情并刷新修订号（rev 3）', server.revision === 3 && bodyText(dom).includes('修订号 3') && requests.filter((r) => r.method === 'GET' && r.url === '/api/scale-records/rec-bnt-01').length >= 2)
click(dom, q(dom, '[data-action="submit"]'))
await wait(160)
const subReq = requests.find((r) => r.method === 'POST' && r.url === '/api/scale-records/rec-bnt-01/submissions')
check('API: POST /submissions 请求体仅 expectedRevision 且带 CSRF', !!subReq && sameJson(subReq.body, { expectedRevision: 3 }) && subReq.headers['X-XSRF-TOKEN'] === 'csrf-token-1', JSON.stringify(subReq && subReq.body))
check('API: 提交成功使用响应 submissionId/status/revision（201 → PENDING_REVIEW）', server.status === 'PENDING_REVIEW' && bodyText(dom).includes('sub-api-01') && !!q(dom, '.status.pending') && q(dom, 'input[data-role="judge"]').disabled)

// ========== 2. 评分端 真实接口模式：RETURNED 读取 returnReview ==========
resetServer({
  status: 'RETURNED', revision: 4, actions: ['READ', 'ASSESS', 'SUBMIT'],
  editableFieldIds: ['bnt.item_02.judgement', 'bnt.total_score'],
  returnReview: { reason: '请核对第 2 题判定', reviewedBy: '录入员 01' }
})
let domR = await load('bnt-form-scored.html?recordId=rec-bnt-01&patientId=P-001')
check('API scored: RETURNED 详情映射 returnReview {reason, reviewedBy}', bodyText(domR).includes('已退回') && bodyText(domR).includes('请核对第 2 题判定') && bodyText(domR).includes('录入员 01'))
check('API scored: RETURNED 下医生可继续填写判定与总分', !q(domR, 'input[data-role="judge"][data-item="2"][data-stage="initial"]').disabled && !q(domR, 'input[data-role="total"]').disabled)

// ========== 3. 复核端 真实接口模式：无 submissionId 时经评估历史定位快照 → 退回 ==========
resetServer({
  status: 'PENDING_REVIEW', revision: 4, actions: ['READ', 'REVIEW'], editableFieldIds: [],
  snapshotId: 'sub-api-01',
  snapshot: { submittedAt: '2026-12-29T10:20:00+08:00', submittedBy: '录入员 01', answers: baseAnswers.concat([entry('bnt.item_02.judgement', 'ANSWERED', [{ stage: '首次命名', result: '正确' }]), entry('bnt.total_score', 'ANSWERED', 27)]) }
})
let rdom = await load('bnt-review.html?recordId=rec-bnt-01&patientId=P-001')
check('API review: 未带 submissionId → GET /patients/{id}/assessments 取 latestSubmissionId 再取快照', requests.some((r) => r.method === 'GET' && r.url.indexOf('/api/patients/P-001/assessments') === 0) && requests.some((r) => r.method === 'GET' && r.url === '/api/scale-records/rec-bnt-01/submissions/sub-api-01'))
check('API review: 快照渲染 30 条明细与总分 27', qa(rdom, 'details.review-item').length === 30 && q(rdom, '.mmse-report-total-value').textContent.includes('27'))
check('API review: 有 REVIEW 权限可退回，通过需完成清单', !q(rdom, '[data-action="return"]').disabled && q(rdom, '[data-action="approve"]').disabled)
const beforeReturnReqs = requests.length
click(rdom, q(rdom, '[data-action="return"]'))
click(rdom, q(rdom, '[data-return-action="confirm"]'))
const errEl = rdom.window.document.querySelector('#return-reason-error')
check('API review: 空白退回按约定拦截（422 path "reason"）且未发请求', !!errEl && !errEl.hidden && errEl.textContent.includes('422 VALIDATION_FAILED') && errEl.textContent.includes('path: "reason"') && errEl.textContent.includes('仅退回时填写原因，长度为 1 至 1000 字符') && requests.length === beforeReturnReqs)
input(rdom, rdom.window.document.querySelector('#return-reason'), '  请核对判定  ')
click(rdom, q(rdom, '[data-return-action="confirm"]'))
await wait(180)
const revReq = requests.find((r) => r.method === 'POST' && r.url === '/api/scale-records/rec-bnt-01/submissions/sub-api-01/review')
check('API review: POST review 请求体 {expectedRevision, decision:"RETURN", reason(去空白)} 无多余字段', !!revReq && sameJson(revReq.body, { expectedRevision: 4, decision: 'RETURN', reason: '请核对判定' }) && revReq.headers['X-XSRF-TOKEN'] === 'csrf-token-1', JSON.stringify(revReq && revReq.body))
check('API review: 退回成功（201 → RETURNED, revision 5, 显示 reviewId）', server.status === 'RETURNED' && server.revision === 5 && bodyText(rdom).includes('已退回修改（真实接口）') && bodyText(rdom).includes('rev-api-01'))

// ========== 4. 复核端 真实接口模式：URL 带 submissionId → 通过（不带 reason） ==========
resetServer({
  status: 'PENDING_REVIEW', revision: 4, actions: ['READ', 'REVIEW'], editableFieldIds: [],
  snapshotId: 'sub-api-01',
  snapshot: { submittedAt: '2026-12-29T10:20:00+08:00', submittedBy: '录入员 01', answers: baseAnswers.concat([entry('bnt.item_02.judgement', 'ANSWERED', [{ stage: '首次命名', result: '正确' }]), entry('bnt.total_score', 'ANSWERED', 27)]) }
})
let rdom2 = await load('bnt-review.html?recordId=rec-bnt-01&patientId=P-001&submissionId=sub-api-01')
check('API review: URL 带 submissionId 时直接读取快照（不查评估历史）', requests.some((r) => r.method === 'GET' && r.url === '/api/scale-records/rec-bnt-01/submissions/sub-api-01') && !requests.some((r) => r.url.indexOf('/api/patients/P-001/assessments') === 0))
click(rdom2, q(rdom2, '[data-action="agree-all"]'))
for (const key of ['initial', 'cue', 'recognition', 'judgement']) choose(rdom2, `input[data-review-check="${key}"][value="符合要求"]`)
input(rdom2, q(rdom2, '#review-opinion'), '复核意见：同意。')
click(rdom2, q(rdom2, '[data-action="toggle-sign"]'))
click(rdom2, q(rdom2, '[data-action="approve"]'))
await wait(180)
const apprReq = requests.find((r) => r.method === 'POST' && r.url === '/api/scale-records/rec-bnt-01/submissions/sub-api-01/review')
check('API review: APPROVE 请求体仅 {expectedRevision, decision}，不带 reason/selectedOccurrenceKey', !!apprReq && sameJson(Object.keys(apprReq.body).sort(), ['decision', 'expectedRevision']) && apprReq.body.decision === 'APPROVE' && apprReq.body.expectedRevision === 4, JSON.stringify(apprReq && apprReq.body))
check('API review: 通过成功（APPROVED, revision 5）', server.status === 'APPROVED' && server.revision === 5 && bodyText(rdom2).includes('复核通过（真实接口）'))

// ========== 5. 患者端 真实接口模式：T-028 when 显示条件控制项（displayCondition 复用与 NOT_APPLICABLE 旧值退出） ==========
const CONFIG_FIELDS = [
  { fieldId: 'bnt.item_02.cue_needed', type: 'BOOLEAN', occurrenceKey: 'default', label: '树·是否实际给予提示', applicable: true, requiredOnSubmit: false },
  { fieldId: 'bnt.item_02.cue_attempts', type: 'RECORDS', occurrenceKey: 'default', label: '树·提示和提示后作答', applicable: false, requiredOnSubmit: false, displayCondition: { fieldId: 'bnt.item_02.cue_needed', occurrenceKey: 'default', operator: 'EQUALS', value: true } },
  { fieldId: 'bnt.item_02.initial_answer', type: 'TEXT', occurrenceKey: 'default', label: '树·首次命名', applicable: true, requiredOnSubmit: false },
  { fieldId: 'bnt.item_03.recognition_needed', type: 'BOOLEAN', occurrenceKey: 'default', label: '笔·是否实际施测选择辨认', applicable: true, requiredOnSubmit: false },
  { fieldId: 'bnt.item_03.recognition_answer', type: 'CHOICE', occurrenceKey: 'default', label: '笔·选择辨认', applicable: false, requiredOnSubmit: false, displayCondition: { fieldId: 'bnt.item_03.recognition_needed', occurrenceKey: 'default', operator: 'EQUALS', value: true }, options: { '吸管': '吸管', '原珠笔': '原珠笔', '笔': '笔' } }
]
resetServer({
  status: 'DRAFT', revision: 2, actions: ['READ', 'ASSESS', 'SUBMIT'],
  editableFieldIds: ['bnt.item_02.initial_answer', 'bnt.item_02.cue_needed', 'bnt.item_03.recognition_needed'],
  configFields: CONFIG_FIELDS,
  answers: [
    entry('bnt.item_02.initial_answer', 'ANSWERED', '树'),
    entry('bnt.item_02.cue_needed', 'ANSWERED', false),
    entry('bnt.item_02.cue_attempts', 'NOT_APPLICABLE', null)
  ]
})
let pdom = await load('bnt-form-patient.html?recordId=rec-bnt-01&patientId=P-001&assessedAt=2026-12-29')
check('API patient: 控制项 cue_needed=false → 显示「不需要」且不展示提示作答', q(pdom, 'input[data-role="cue-need"][data-item="2"][value="no"]').checked && qa(pdom, '#item-02 input[data-role="cue-answer"]').length === 0)
check('API patient: 控制项按 editableFieldIds 可编辑（患者端），未授权字段禁用', !q(pdom, 'input[data-role="cue-need"][data-item="2"][value="yes"]').disabled && q(pdom, 'input[data-role="recognition-need"][data-item="2"][value="yes"]').disabled)
check('API patient: NOT_APPLICABLE 旧值不回显为内容、不显示留痕提示', !bodyText(pdom).includes('旧值仅留痕'))
choose(pdom, 'input[data-role="cue-need"][data-item="2"][value="yes"]')
click(pdom, q(pdom, '[data-action="save"]'))
await wait(180)
const condPatch = requests.find((r) => r.method === 'PATCH' && r.url === '/api/scale-records/rec-bnt-01/answers')
const condChanges = (condPatch && condPatch.body.changes) || []
check('API patient: PATCH 携带控制项 cue_needed=true（布尔 ANSWERED，occurrenceKey=default）且不发送未满足条件的 cue_attempts',
  condChanges.some((c) => c.fieldId === 'bnt.item_02.cue_needed' && c.answerState === 'ANSWERED' && c.value === true && c.occurrenceKey === 'default' && c.fieldId === 'bnt.item_02.cue_needed')
  && !condChanges.some((c) => c.fieldId === 'bnt.item_02.cue_attempts'), JSON.stringify(condChanges))
check('API patient: 控制项改为 true 后重读，显示第 1 层原表提示词（when 条件满足）', q(pdom, 'input[data-role="cue-need"][data-item="2"][value="yes"]').checked && !!q(pdom, '#item-02 .bnt-cue-word'))
resetServer({
  status: 'PENDING_REVIEW', revision: 4, actions: ['READ', 'REVIEW'], editableFieldIds: [], snapshotId: 'sub-api-01',
  snapshot: {
    submittedAt: '2026-12-29T10:20:00+08:00', submittedBy: '录入员 01',
    answers: [
      entry('bnt.item_02.initial_answer', 'ANSWERED', '树'),
      entry('bnt.item_02.cue_needed', 'ANSWERED', false),
      entry('bnt.item_02.cue_attempts', 'NOT_APPLICABLE', null),
      entry('bnt.item_02.judgement', 'ANSWERED', [{ stage: '首次命名', result: '正确' }]),
      entry('bnt.total_score', 'ANSWERED', 1)
    ]
  }
})
let cdom = await load('bnt-review.html?recordId=rec-bnt-01&patientId=P-001&submissionId=sub-api-01')
const cueCell = cdom.window.document.querySelector('#domain-item-02 td:nth-child(3)')
check('API review: 快照控制项 false + NOT_APPLICABLE → 提示列为「不需要」而非已施测', !!cueCell && cueCell.textContent.trim() === '不需要' && !bodyText(cdom).includes('旧值仅留痕'))

const failed = results.filter((r) => !r.ok)
console.log('\n==== SUMMARY ====')
console.log('total', results.length, 'passed', results.length - failed.length, 'failed', failed.length)
if (failed.length) {
  for (const f of failed) console.log('FAILED:', f.name, f.extra || '')
  process.exitCode = 1
}
