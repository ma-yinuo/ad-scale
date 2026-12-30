import { JSDOM } from 'jsdom'

// T-028：MoCA-B 33、STT 10、LOGICAL-MEMORY 2 条 when 显示条件在真实接口模式（?recordId=…）下的自测。
// 按 docs/week1/api.md 与后端 MmseService.applyConditions 的语义模拟假后端：
// - 控制项（administered / presented / prompted）为 BOOLEAN 字段，ANSWERED true/false；
// - 控制项未满足时，条件字段回读为 NOT_APPLICABLE，写入未满足条件的字段返回 422「当前显示条件未满足」；
// - 控制项改为 false 时，旧的条件字段值自动降为 NOT_APPLICABLE。
const BASE = 'http://127.0.0.1:8765/'
const results = []
function check(name, cond, extra) {
  results.push({ name, ok: !!cond, extra })
  console.log((cond ? 'PASS' : 'FAIL') + ' - ' + name + (cond ? '' : ' :: ' + (extra || '')))
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const q = (dom, sel) => dom.window.document.querySelector(sel)
const qa = (dom, sel) => Array.from(dom.window.document.querySelectorAll(sel))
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

// ---------- 条件定义（与 resources/scales/*.json / BE1 PR #59 的 when 一致） ----------
const WHEN = {
  'moca_b.recall.immediate_1.spoken': { fieldId: 'moca_b.recall.immediate_1.administered', value: true },
  'moca_b.recall.immediate_1.word_01.mark': { fieldId: 'moca_b.recall.immediate_1.administered', value: true },
  'moca_b.recall.free.spoken': { fieldId: 'moca_b.recall.free.administered', value: true },
  'moca_b.recall.free.word_01.mark': { fieldId: 'moca_b.recall.free.administered', value: true },
  'moca_b.recall.category.spoken': { fieldId: 'moca_b.recall.category.administered', value: true },
  'moca_b.recall.category.word_01.mark': { fieldId: 'moca_b.recall.category.administered', value: true },
  'moca_b.recall.choice.spoken': { fieldId: 'moca_b.recall.choice.administered', value: true },
  'moca_b.recall.choice.word_01.mark': { fieldId: 'moca_b.recall.choice.administered', value: true },
  'moca_b.attention.white.read_digits': { fieldId: 'moca_b.attention.white.administered', value: true },
  'moca_b.attention.black.row_1.read_digits': { fieldId: 'moca_b.attention.black.row_1.administered', value: true },
  'moca_b.attention.black.row_2.read_digits': { fieldId: 'moca_b.attention.black.row_2.administered', value: true },
  'stt.a.practice.elapsed_seconds': { fieldId: 'stt.a.practice.administered', value: true },
  'stt.a.practice.observation': { fieldId: 'stt.a.practice.administered', value: true },
  'stt.a.test.elapsed_seconds': { fieldId: 'stt.a.test.administered', value: true },
  'stt.a.test.observation': { fieldId: 'stt.a.test.administered', value: true },
  'logical_memory.immediate.spoken': { fieldId: 'logical_memory.immediate.administered', value: true },
  'logical_memory.delayed.spoken': { fieldId: 'logical_memory.delayed.administered', value: true }
}

let server = null
let requests = []
function resetServer(scaleCode, patch) {
  server = Object.assign({
    scaleCode, status: 'DRAFT', revision: 1,
    actions: ['READ', 'ASSESS', 'SUBMIT'],
    editableFieldIds: [], answers: []
  }, patch || {})
  requests = []
}
function valuesMap(list) {
  const m = {}
  for (const e of list) m[e.fieldId] = e
  return m
}
function applicable(id, values, seen) {
  const w = WHEN[id]
  if (!w) return true
  seen = seen || new Set()
  if (seen.has(id)) return false
  seen.add(id)
  if (!applicable(w.fieldId, values, seen)) return false
  const c = values[w.fieldId]
  if (!c || c.answerState !== 'ANSWERED' || c.value == null) return false
  return String(c.value) === String(w.value)
}
function applyConditions(values) {
  for (const id of Object.keys(WHEN)) {
    if (!applicable(id, values)) {
      if (values[id]) values[id] = entry(id, 'NOT_APPLICABLE', null)
    } else if (values[id] && values[id].answerState === 'NOT_APPLICABLE') {
      values[id] = entry(id, 'UNANSWERED', null)
    }
  }
}
function normalizeAnswers(list) {
  const values = valuesMap(list)
  applyConditions(values)
  return Object.values(values)
}
function recordBody() {
  return {
    recordId: 'rec-cond-01', scaleCode: server.scaleCode, scaleVersion: '1', ruleVersion: 'test',
    status: server.status, revision: server.revision, assessmentId: 'a-001',
    answers: normalizeAnswers(server.answers), scores: [],
    effectiveActions: server.actions, editableFieldIds: server.editableFieldIds, reuseSources: {}
  }
}
function fakeFetch(url, init) {
  const method = (init && init.method) || 'GET'
  const rawBody = init && init.body
  const isForm = rawBody && typeof rawBody === 'object' && typeof rawBody.get === 'function'
  const body = rawBody && !isForm && typeof rawBody === 'string' ? JSON.parse(rawBody) : undefined
  requests.push({ method, url: String(url), body, headers: (init && init.headers) || {}, form: isForm ? rawBody : null })
  const json = (status, obj) => Promise.resolve({
    ok: status >= 200 && status < 300, status, text: () => Promise.resolve(JSON.stringify(obj))
  })
  if (url === '/api/auth/csrf' && method === 'GET') return json(200, { token: 'csrf-1', headerName: 'X-XSRF-TOKEN' })
  if (url === '/api/auth/me' && method === 'GET') return json(200, { displayName: '测试医生' })
  if (String(url).indexOf('/api/patients/') === 0 && method === 'GET') return json(200, { name: '示例患者甲', localNo: 'P-001' })
  if (url === '/api/attachments' && method === 'POST') {
    // T-024 统一附件接口：multipart 含 recordId + file，写请求携带 CSRF 头
    const last = requests[requests.length - 1]
    server.attachments = (server.attachments || []).concat([{ recordId: last.form && last.form.get('recordId'), file: last.form && last.form.get('file'), csrf: last.headers['X-XSRF-TOKEN'] }])
    return json(server.attachmentStatus || 201, server.attachmentBody || { attachmentId: 'att-001', recordId: 'rec-cond-01', mediaType: 'audio/webm', byteCount: 3 })
  }
  if (url === '/api/scale-records/rec-cond-01/configuration' && method === 'GET') {
    return json(200, { recordId: 'rec-cond-01', scaleCode: server.scaleCode, scaleVersion: '1', status: server.status, revision: server.revision, fields: [], editableFieldIds: server.editableFieldIds })
  }
  if (url === '/api/scale-records/rec-cond-01' && method === 'GET') return json(200, recordBody())
  if (url === '/api/scale-records/rec-cond-01/answers' && method === 'PATCH') {
    if (!body || body.expectedRevision !== server.revision) return json(409, { code: 'REVISION_CONFLICT', message: '记录修订号已变更' })
    const values = valuesMap(server.answers)
    for (const c of body.changes || []) {
      values[c.fieldId] = c
      if (!applicable(c.fieldId, values)) {
        return json(422, { code: 'VALIDATION_FAILED', message: '提交的数据未通过校验', fieldErrors: [{ fieldId: c.fieldId, occurrenceKey: 'default', path: null, message: '当前显示条件未满足' }] })
      }
    }
    server.answers = Object.values(values)
    applyConditions(values)
    server.answers = Object.values(values)
    server.revision += 1
    const res = recordBody()
    return json(200, res)
  }
  return json(404, { code: 'NOT_FOUND', message: '未匹配 ' + method + ' ' + url })
}
async function load(page) {
  const errors = []
  const dom = await JSDOM.fromURL(BASE + page, {
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true,
    beforeParse(window) {
      window.fetch = (url, init) => fakeFetch(String(url), init)
      window.addEventListener('error', (e) => errors.push(String(e.message || e.error)))
    }
  })
  await new Promise((resolve) => {
    if (dom.window.document.readyState === 'complete') return resolve()
    dom.window.addEventListener('load', () => resolve())
  })
  await wait(260)
  dom.errors = errors
  return dom
}

// ========== 1. MoCA-B 评分端：阶段控制项（BE1 PR #59 方案）与 NOT_APPLICABLE 旧值 ==========
resetServer('MOCA-B', {
  editableFieldIds: [
    'moca_b.recall.immediate_1.administered', 'moca_b.recall.immediate_1.spoken',
    'moca_b.recall.immediate_1.word_01.mark', 'moca_b.recall.free.administered',
    'moca_b.recall.free.word_01.mark', 'moca_b.recall.category.administered',
    'moca_b.recall.category.word_01.mark', 'moca_b.recall.choice.administered'
  ],
  answers: [
    entry('moca_b.recall.immediate_1.administered', 'ANSWERED', true),
    entry('moca_b.recall.immediate_1.spoken', 'ANSWERED', ['桃花']),
    entry('moca_b.recall.free.administered', 'ANSWERED', false),
    entry('moca_b.recall.free.word_01.mark', 'NOT_APPLICABLE', null)
  ]
})
let dom = await load('moca-form-scored.html?recordId=rec-cond-01&patientId=P-001&assessedAt=2026-12-30')
check('MoCA-B API: 控制项 admin=true 显示本轮词标记与实际回答', !!q(dom, '[data-word-row="moca_b.recall.immediate_1.word_01.mark"]') && !!q(dom, 'textarea[data-spoken="moca_b.recall.immediate_1.spoken"]'))
check('MoCA-B API: 控制项 admin=false 隐藏自由回忆词标记与回答（NOT_APPLICABLE 旧值退出界面）', !q(dom, '[data-word-row="moca_b.recall.free.word_01.mark"]') && !q(dom, 'textarea[data-spoken="moca_b.recall.free.spoken"]'))
check('MoCA-B API: 阶段控制项渲染为已施测/未施测单选', !!q(dom, '[data-control-row="moca_b.recall.free.administered"]') && q(dom, 'input[data-control-field="moca_b.recall.free.administered"][value="false"]').checked === true)
choose(dom, 'input[data-control-field="moca_b.recall.free.administered"][value="true"]')
await wait(40)
check('MoCA-B API: 改选已施测后显示自由回忆词标记（when 满足）', !!q(dom, '[data-word-row="moca_b.recall.free.word_01.mark"]'))
check('MoCA-B API: 分类提示阶段未施测时不显示其词标记', !q(dom, '[data-word-row="moca_b.recall.category.word_01.mark"]') && !!q(dom, '[data-control-row="moca_b.recall.category.administered"]'))
choose(dom, 'input[data-control-field="moca_b.recall.category.administered"][value="true"]')
await wait(40)
check('MoCA-B API: 分类提示标为已施测后显示分类提示词标记', !!q(dom, '[data-word-row="moca_b.recall.category.word_01.mark"]'))
choose(dom, 'input[name="mark-moca-b-recall-free-word-01-mark"][value="错误"]')
await wait(40)
q(dom, '#moca-form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }))
await wait(260)
const mocaPatch = requests.find((r) => r.method === 'PATCH')
const mocaChanges = (mocaPatch && mocaPatch.body.changes) || []
check('MoCA-B API: PATCH 携带控制项与标记载荷（布尔 ANSWERED / 选项文字）',
  mocaChanges.some((c) => c.fieldId === 'moca_b.recall.free.administered' && c.answerState === 'ANSWERED' && c.value === true) &&
  mocaChanges.some((c) => c.fieldId === 'moca_b.recall.free.word_01.mark' && c.value === '错误') &&
  mocaChanges.some((c) => c.fieldId === 'moca_b.recall.category.administered' && c.value === true),
  JSON.stringify(mocaChanges))
check('MoCA-B API: 不发送未满足条件的字段（category.word_01.mark 未勾选、choice 未施测）',
  !mocaChanges.some((c) => c.fieldId === 'moca_b.recall.category.word_01.mark' || c.fieldId === 'moca_b.recall.choice.spoken' || c.fieldId === 'moca_b.recall.choice.word_01.mark'), JSON.stringify(mocaChanges))
check('MoCA-B API: 保存后重新读取详情（修订号 2）', server.revision === 2 && requests.filter((r) => r.method === 'GET' && r.url === '/api/scale-records/rec-cond-01').length >= 2)
check('MoCA-B API: 无 JS 报错', dom.errors.length === 0, JSON.stringify(dom.errors))

// ========== 2. STT 评分端：阶段施测控制项 ==========
resetServer('STT', {
  editableFieldIds: ['stt.a.practice.administered', 'stt.a.test.administered', 'stt.b.practice.administered', 'stt.b.test.administered',
    'stt.a.practice.elapsed_seconds', 'stt.a.practice.observation', 'stt.a.test.elapsed_seconds', 'stt.a.test.observation'],
  answers: [
    entry('stt.a.practice.administered', 'ANSWERED', true),
    entry('stt.a.practice.elapsed_seconds', 'ANSWERED', 24)
  ]
})
let sdom = await load('stt-form-scored.html?recordId=rec-cond-01&patientId=P-001&assessedAt=2026-12-30')
check('STT API: 已施测阶段显示耗时输入', !!q(sdom, 'input[data-stt-seconds="a_practice"]'))
check('STT API: 未施测阶段不显示耗时/观察字段', !q(sdom, 'input[data-stt-seconds="a_test"]') && !q(sdom, 'textarea[data-stt-observation="a_test"]'))
check('STT API: 四阶段控制项渲染（10 项字段 + 4 控制项）', qa(sdom, '[data-control-row]').length === 4)
choose(sdom, 'input[data-control-field="stt.a.test.administered"][value="true"]')
await wait(40)
check('STT API: 改选已施测后显示该阶段耗时与观察', !!q(sdom, 'input[data-stt-seconds="a_test"]') && !!q(sdom, 'textarea[data-stt-observation="a_test"]'))
input(sdom, q(sdom, 'input[data-stt-seconds="a_test"]'), '45')
q(sdom, '#stt-form').dispatchEvent(new sdom.window.Event('submit', { bubbles: true, cancelable: true }))
await wait(220)
const sttPatch = requests.find((r) => r.method === 'PATCH')
const sttChanges = (sttPatch && sttPatch.body.changes) || []
check('STT API: PATCH 仅携带控制项与已施测阶段字段',
  sttChanges.some((c) => c.fieldId === 'stt.a.test.administered' && c.value === true) &&
  sttChanges.some((c) => c.fieldId === 'stt.a.test.elapsed_seconds' && c.value === 45) &&
  !sttChanges.some((c) => c.fieldId === 'stt.b.practice.elapsed_seconds' || c.fieldId === 'stt.b.test.administered'),
  JSON.stringify(sttChanges))
check('STT API: 无 JS 报错', sdom.errors.length === 0, JSON.stringify(sdom.errors))

// ========== 3. LOGICAL-MEMORY 评分端：即时/延时实际复述控制项 ==========
resetServer('LOGICAL-MEMORY', {
  editableFieldIds: ['logical_memory.immediate.administered', 'logical_memory.delayed.administered',
    'logical_memory.immediate.spoken', 'logical_memory.delayed.spoken'],
  answers: [
    entry('logical_memory.immediate.administered', 'ANSWERED', true),
    entry('logical_memory.immediate.spoken', 'ANSWERED', '星期一晚上六点……')
  ]
})
let ldom = await load('lm-form-scored.html?recordId=rec-cond-01&patientId=P-001&assessedAt=2026-12-30')
check('LM API: 已施测即时回忆显示实际复述', !!q(ldom, 'textarea[data-spoken="logical_memory.immediate.spoken"]'))
check('LM API: 未施测延时回忆不显示实际复述', !q(ldom, 'textarea[data-spoken="logical_memory.delayed.spoken"]'))
check('LM API: 两阶段控制项渲染', qa(ldom, '[data-control-row]').length === 2)
choose(ldom, 'input[data-control-field="logical_memory.delayed.administered"][value="true"]')
await wait(40)
check('LM API: 改选已施测后显示延时回忆实际复述', !!q(ldom, 'textarea[data-spoken="logical_memory.delayed.spoken"]'))
input(ldom, q(ldom, 'textarea[data-spoken="logical_memory.delayed.spoken"]'), '延时复述内容')
q(ldom, '#lm-form').dispatchEvent(new ldom.window.Event('submit', { bubbles: true, cancelable: true }))
await wait(220)
const lmPatch = requests.find((r) => r.method === 'PATCH')
const lmChanges = (lmPatch && lmPatch.body.changes) || []
check('LM API: PATCH 携带 delayed.administered=true 与实际复述',
  lmChanges.some((c) => c.fieldId === 'logical_memory.delayed.administered' && c.value === true) &&
  lmChanges.some((c) => c.fieldId === 'logical_memory.delayed.spoken' && c.value === '延时复述内容'),
  JSON.stringify(lmChanges))
check('LM API: 无 JS 报错', ldom.errors.length === 0, JSON.stringify(ldom.errors))

// ========== 4. T-024 统一附件接口：患者录音上传与失败提示（complex-attachment.js） ==========
resetServer('BNT', {
  editableFieldIds: [], answers: [],
  attachmentStatus: 422,
  attachmentBody: { code: 'VALIDATION_FAILED', message: '请上传有效的 PNG 或 JPEG，大小不超过 1 MiB', fieldErrors: [{ fieldId: null, path: 'file', message: '仅支持 PNG 或 JPEG' }] }
})
let adom = await load('bnt-form-patient.html?recordId=rec-cond-01&patientId=P-001')
const CA = adom.window.COMPLEX_ATTACHMENT
const voiceFile = () => new adom.window.File([new Uint8Array([1, 2, 3])], 'voice.webm', { type: 'audio/webm' })
check('T-024 附件: complex-attachment.js 随患者端加载并按 recordId 启用', !!CA && CA.enabled && CA.recordId === 'rec-cond-01')
let attachErr = null
try { await CA.upload(voiceFile(), 'voice.webm') } catch (e) { attachErr = e }
const attachReq = requests.find((r) => r.method === 'POST' && r.url === '/api/attachments')
check('T-024 附件: POST /api/attachments 以 multipart 传 recordId + file 并携带 CSRF 头',
  !!attachReq && !!attachReq.form && attachReq.form.get('recordId') === 'rec-cond-01' && attachReq.form.get('file') && attachReq.headers['X-XSRF-TOKEN'] === 'csrf-1' &&
  requests.some((r) => r.url === '/api/auth/csrf'))
check('T-024 附件: 422 格式不符映射为可读失败提示', !!attachErr && attachErr.status === 422 && CA.failureText(attachErr).includes('VALIDATION_FAILED') && CA.failureText(attachErr).includes('格式不符'))
check('T-024 附件: 413/403/404/409/503 失败语义覆盖',
  CA.failureText({ status: 413, code: 'UPLOAD_TOO_LARGE', message: '上传文件过大' }).includes('超过大小上限') &&
  CA.failureText({ status: 403, code: 'FORBIDDEN', message: '无权限' }).includes('无附件权限') &&
  CA.failureText({ status: 404, code: 'NOT_FOUND', message: '不存在' }).includes('不可见') &&
  CA.failureText({ status: 409, code: 'STATE_CONFLICT', message: '状态冲突' }).includes('冲突') &&
  CA.failureText({ status: 503, code: 'ATTACHMENT_UNAVAILABLE', message: '不可用' }).includes('存储暂不可用') &&
  CA.failureText({ status: 0, message: 'NetworkError' }).includes('网络中断'))
let voiceFeedback = null
CA.attachVoice(voiceFile(), 'voice.webm', (fb) => { voiceFeedback = fb }, null)
await wait(160)
check('T-024 附件: 录音上传失败回写提示并保留已填作答与本地录音', !!voiceFeedback && voiceFeedback.type === 'error' && voiceFeedback.text.includes('语音附件上传失败') && voiceFeedback.text.includes('保留'))
server.attachmentStatus = 201
server.attachmentBody = { attachmentId: 'att-001', recordId: 'rec-cond-01', mediaType: 'audio/webm', byteCount: 3 }
let uploadMeta = null
try { uploadMeta = await CA.upload(voiceFile(), 'voice.webm') } catch (e) { uploadMeta = null }
check('T-024 附件: 201 返回 attachmentId 供关联/回放', !!uploadMeta && uploadMeta.attachmentId === 'att-001')

const failed = results.filter((r) => !r.ok)
console.log('\n==== SUMMARY ====')
console.log('total', results.length, 'passed', results.length - failed.length, 'failed', failed.length)
if (failed.length) {
  for (const f of failed) console.log('FAILED:', f.name, f.extra || '')
  process.exitCode = 1
}
