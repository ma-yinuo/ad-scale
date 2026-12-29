import { JSDOM } from 'jsdom'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = 'http://127.0.0.1:8765/'
const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const results = []
function check(name, cond, extra) {
  results.push({ name, ok: !!cond, extra })
  console.log((cond ? 'PASS' : 'FAIL') + ' - ' + name + (cond ? '' : ' :: ' + (extra || '')))
}
async function load(page, seed) {
  const dom = await JSDOM.fromURL(BASE + page, {
    runScripts: 'dangerously',
    resources: 'usable',
    pretendToBeVisual: true,
    beforeParse(window) {
      if (seed) for (const [k, v] of Object.entries(seed)) window.localStorage.setItem(k, v)
    }
  })
  await new Promise((resolve) => {
    if (dom.window.document.readyState === 'complete') return resolve()
    dom.window.addEventListener('load', () => resolve())
  })
  await new Promise((r) => setTimeout(r, 150))
  return dom
}
const q = (dom, sel) => dom.window.document.querySelector(sel)
const qa = (dom, sel) => Array.from(dom.window.document.querySelectorAll(sel))
function click(dom, el) {
  if (!el) throw new Error('click target missing')
  el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }))
}
function change(dom, el, value, checked) {
  if (!el) throw new Error('change target missing')
  if (value !== undefined) el.value = value
  if (checked !== undefined) el.checked = checked
  el.dispatchEvent(new dom.window.Event('change', { bubbles: true }))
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
const bodyText = (dom) => dom.window.document.body.textContent

// ---------- 0. 布局 CSS：进度栏不吸顶/吸底、不遮挡表格 ----------
const css = fs.readFileSync(DIR + '/assets/bnt-form.css', 'utf8')
check('布局: 进度侧栏与底部操作栏不吸顶/吸底，窄屏进度栏排在表单之后', /\.aside\s*\{\s*position:\s*static/.test(css) && /\.form-actions\s*\{\s*position:\s*static/.test(css) && /\.aside\s*\{\s*grid-row:\s*auto/.test(css) && /\.mmse-preview pre\s*\{\s*max-height/.test(css))

// ---------- 1. 评分端：外壳、只读患者内容、医生评分可编辑 ----------
let dom = await load('bnt-form-scored.html')
check('scored: MMSE 侧栏外壳（brand/nav/account）', bodyText(dom).includes('AD 量表工作台') && !!q(dom, '.topbar nav') && bodyText(dom).includes('退出当前用户'))
check('scored: back 链接 返回医生工作台', bodyText(dom).includes('返回医生工作台'))
check('scored: page-head 标题与状态徽标', bodyText(dom).includes('波士顿命名测验（BNT）') && !!q(dom, '.page-head .status'))
check('scored: profile-banner 含 患者/评估日期/记录编号/量表版本/修订号/填报账号', !!q(dom, '.profile-banner') && ['患者', '评估日期', '记录编号', '量表版本', '状态', '修订号', '填报账号'].every((t) => q(dom, '.profile-banner').textContent.includes(t)))
check('scored: 演示控制 mmse-demo + demo-account', !!q(dom, 'section.notice.mmse-demo') && !!q(dom, '#demo-account'))
check('scored: 30 个 mmse-item 题目', qa(dom, '.question.mmse-item').length === 30 && !!q(dom, '#item-02'))
check('scored: 分节面板 mmse-section（p16/p17 + 总分）', qa(dom, 'section.mmse-section').length === 3)
check('scored: 题卡 + aside 进度/接口预览', qa(dom, '.mmse-textcard').length === 30 && !!q(dom, 'aside.panel.aside.stack') && !!q(dom, '#score-percent') && !!q(dom, '#payload-preview'))
check('scored: 接口预览默认收起（不撑开侧栏）', !q(dom, 'details.mmse-preview').hasAttribute('open'))
check('scored: 量表总提交面板 + 保存并继续', !!q(dom, '.mmse-final-submit') && !!q(dom, '[data-action="submit"]') && qa(dom, '[data-action="save-section"]').length >= 2)
check('data: 30 题均有非空深入提示词且不同于原表提示词', dom.window.BNT.ITEMS.length === 30 && dom.window.BNT.ITEMS.every((it) => typeof it.hint2 === 'string' && it.hint2.trim().length >= 6 && it.hint2 !== it.hint))
check('scored: 患者内容只读（首次命名 / 提示 / 辨认控件禁用）', q(dom, 'input[data-role="initial"]').disabled && q(dom, 'input[data-role="cue-need"]').disabled && q(dom, 'input[data-role="recognition-need"]').disabled && qa(dom, '[data-action="add-cue"]').length === 0)
check('scored: 医生可填写人工判定与总分', !q(dom, 'input[data-role="judge"]').disabled && !q(dom, 'input[data-role="total"]').disabled)
check('scored: 患者端只读说明', !!q(dom, '#patient-readonly-note') && bodyText(dom).includes('评分端只读') && q(dom, '#item-02').textContent.includes('患者端只读'))
check('scored: 未选择时提示先做是否选择、内容区不展开', q(dom, '#item-02').textContent.includes('请选择是否需要提示') && q(dom, '#item-02').textContent.includes('请选择是否需要选择辨认') && qa(dom, 'input[data-role="cue-text"][data-item="2"]').length === 0)

// ---------- 2. 评分端：载入患者端示例 + 保存 + 提交 ----------
click(dom, q(dom, '[data-action="fill-sample"]'))
check('scored: 示例(患者端)填满 30 题首次命名', qa(dom, 'input[data-role="initial"]').filter((el) => el.value.trim()).length === 30)
const sampleWords8 = qa(dom, '#item-08 .bnt-cue-word')
const sampleAnswers8 = qa(dom, '#item-08 input[data-role="cue-answer"]')
check('scored: 示例为患者端需不需要选择、两层只读提示词与辨认', qa(dom, 'input[data-role="cue-need"]:checked').length === 30 && qa(dom, 'input[data-role="cue-need2"]:checked').length === 3 && sampleWords8.length === 2 && sampleWords8[0].textContent === '植物' && sampleWords8[1].textContent === dom.window.BNT.byNo(8).hint2 && sampleAnswers8.length === 2 && sampleAnswers8[0].disabled && qa(dom, 'input[data-role="recognition"]:checked').length >= 1)
check('scored: 示例写入患者端作答存储', !!dom.window.localStorage.getItem('bnt-t028-patient-answers-v1') && JSON.parse(dom.window.localStorage.getItem('bnt-t028-patient-answers-v1')).answers['2'].initial === '树')
const parsed = JSON.parse(q(dom, '#payload-preview').textContent.split('\n\n//')[0])
check('scored: 载荷为 {expectedRevision, changes}', typeof parsed.expectedRevision === 'number' && Array.isArray(parsed.changes) && parsed.changes.length > 60, 'changes=' + (parsed.changes && parsed.changes.length))
check('scored: judgement 为 RECORDS 对象数组', parsed.changes.some((c) => c.fieldId === 'bnt.item_02.judgement' && Array.isArray(c.value) && typeof c.value[0] === 'object'))
check('scored: total_score 为整数', parsed.changes.some((c) => c.fieldId === 'bnt.total_score' && typeof c.value === 'number'))
click(dom, q(dom, '[data-action="save-section"]'))
check('scored: 保存并继续反馈', bodyText(dom).includes('本节已保存并继续'))
click(dom, q(dom, '[data-action="save"]'))
check('scored: 暂存草稿反馈（修订号 2）', bodyText(dom).includes('草稿已保存') && bodyText(dom).includes('修订号 2'))
click(dom, q(dom, '[data-action="submit"]'))
check('scored: 提交待复核 sub-01', bodyText(dom).includes('已提交待复核') && bodyText(dom).includes('sub-01'))
check('scored: 状态徽标 pending 且字段只读', !!q(dom, '.status.pending') && q(dom, 'input[data-role="initial"]').disabled && q(dom, 'input[data-role="judge"]').disabled)
check('scored: 最近一次模拟响应显示且预览仍收起', !!q(dom, '.mmse-result pre') && bodyText(dom).includes('最近一次模拟响应') && !q(dom, 'details.mmse-preview').hasAttribute('open'))
const sharedAfterSubmit = dom.window.localStorage.getItem('bnt-t028-shared-v1')
const draftAfterSubmit = dom.window.localStorage.getItem('bnt-t028-scored-draft-v1')
check('scored: 共享 localStorage 写入 PENDING_REVIEW', !!sharedAfterSubmit && JSON.parse(sharedAfterSubmit).status === 'PENDING_REVIEW')

// ---------- 3. 复核端：报告格式 + 选择辨认答案显示 + 快照说明 + 退回 ----------
let rdom = await load('bnt-review.html', { 'bnt-t028-shared-v1': sharedAfterSubmit, 'bnt-t028-scored-draft-v1': draftAfterSubmit })
check('review: MMSE 复核外壳（返回量表复核/演示控制/记录信息）', bodyText(rdom).includes('返回量表复核') && !!q(rdom, 'section.notice.mmse-demo') && !!q(rdom, '.profile-banner'))
check('review: 七节报告 + 提交历史 + 复核结论', ['一、患者基本信息', '二、量表评分结果', '三、评分复核情况', '四、复核明细与条目分析', '五、综合复核意见', '六、后续建议', '七、复核人员签字', '提交历史与退回原因', '复核结论'].every((t) => bodyText(rdom).includes(t)))
check('review: 30 条只读明细 details.review-item', qa(rdom, 'details.review-item').length === 30)
check('review: 总分大数字与题目表', !!q(rdom, '.mmse-report-total-value') && qa(rdom, '.bnt-review-table tbody tr').length === 30)
check('review: 评分结果表显示选择辨认所选答案（第 8 题：花）', q(rdom, '#domain-item-08').textContent.includes('所选答案：花'))
check('review: 复核明细显示每次选择辨认所选答案', q(rdom, '#review-item-08').textContent.includes('所选答案：「花」') && q(rdom, '#review-item-08 summary').textContent.includes('选择辨认：花') && q(rdom, '#review-item-12').textContent.includes('所选答案：「扫把」'))
check('review: 未使用选择辨认的题显示不需要/未记录', q(rdom, '#domain-item-02').textContent.includes('不需要'))
check('review: 提交快照用途说明', bodyText(rdom).includes('提交快照') && bodyText(rdom).includes('只读答卷副本') && bodyText(rdom).includes('历史版本回读') && bodyText(rdom).includes('重新提交生成新快照'))
check('review: 接口预览默认收起', !q(rdom, 'details.mmse-preview').hasAttribute('open'))
check('review: 通过按钮初始禁用（未完成清单）', q(rdom, '[data-action="approve"]').disabled)
check('review: 退回按钮可用', !q(rdom, '[data-action="return"]').disabled)
click(rdom, q(rdom, '[data-action="return"]'))
check('review: 退回弹窗打开', !!rdom.window.document.querySelector('dialog.mmse-return-dialog[open]'))
click(rdom, q(rdom, '[data-return-action="confirm"]'))
const errEl = rdom.window.document.querySelector('#return-reason-error')
check('review: 空白退回被 422 拦截', !!errEl && !errEl.hidden && errEl.textContent.includes('422 VALIDATION_FAILED'))
check('review: 空白未改变状态', JSON.parse(rdom.window.localStorage.getItem('bnt-t028-shared-v1')).status === 'PENDING_REVIEW')
input(rdom, rdom.window.document.querySelector('#return-reason'), '  请补充第 2 题提示记录  ')
click(rdom, q(rdom, '[data-return-action="confirm"]'))
const sharedReturned = JSON.parse(rdom.window.localStorage.getItem('bnt-t028-shared-v1'))
check('review: 退回设置 RETURNED 并去空白原因', sharedReturned.status === 'RETURNED' && sharedReturned.returnReason === '请补充第 2 题提示记录')
check('review: 退回后修订 +1（3→4）', sharedReturned.revision === 4, 'rev=' + sharedReturned.revision)
check('review: 退回后按钮禁用', q(rdom, '[data-action="approve"]').disabled && q(rdom, '[data-action="return"]').disabled)
check('review: 审计与历史记录退回', sharedReturned.audit.some((a) => a.action.includes('复核退回')) && sharedReturned.history[sharedReturned.history.length - 1].review.decision === 'RETURN')
check('review: 综合复核意见显示退回原因', bodyText(rdom).includes('已退回') && bodyText(rdom).includes('请补充第 2 题提示记录'))

// ---------- 4. 评分端：退回后继续修改 + 重新提交 ----------
let sdom2 = await load('bnt-form-scored.html', { 'bnt-t028-shared-v1': JSON.stringify(sharedReturned), 'bnt-t028-scored-draft-v1': draftAfterSubmit })
check('scored:退回横幅与原因、继续修改按钮', bodyText(sdom2).includes('已退回') && bodyText(sdom2).includes('请补充第 2 题提示记录') && !!q(sdom2, '[data-action="continue-edit"]'))
check('scored:退回未点继续修改前医生判定只读', q(sdom2, 'input[data-role="judge"][data-item="2"][data-stage="initial"]').disabled)
click(sdom2, q(sdom2, '[data-action="continue-edit"]'))
check('scored:继续修改后医生判定可编辑，患者内容仍只读，按钮为重新提交', !q(sdom2, 'input[data-role="judge"][data-item="2"][data-stage="initial"]').disabled && q(sdom2, 'input[data-role="initial"]').disabled && q(sdom2, '[data-action="submit"]').textContent.includes('重新提交'))
click(sdom2, q(sdom2, '[data-action="submit"]'))
check('scored:重新提交生成 sub-02', bodyText(sdom2).includes('sub-02'))
const shared2 = JSON.parse(sdom2.window.localStorage.getItem('bnt-t028-shared-v1'))
check('scored:重新提交修订 5', shared2.revision === 5, 'rev=' + shared2.revision)
check('scored:历史含两个版本 sub-01/sub-02', shared2.history.length === 2 && shared2.history[0].submissionId === 'sub-01' && shared2.history[1].submissionId === 'sub-02')

// ---------- 5. 复核端：完成清单 → 通过 ----------
let rdom2 = await load('bnt-review.html', { 'bnt-t028-shared-v1': JSON.stringify(shared2) })
check('review2: 待复核 且通过初始禁用', bodyText(rdom2).includes('待复核') && q(rdom2, '[data-action="approve"]').disabled)
click(rdom2, q(rdom2, '[data-action="agree-all"]'))
check('review2: 全部同意 30 题', qa(rdom2, 'input[data-agree]:checked[value="yes"]').length === 30)
for (const key of ['initial', 'cue', 'recognition', 'judgement']) {
  choose(rdom2, `input[data-review-check="${key}"][value="符合要求"]`)
}
check('review2: 评分复核情况 4 项已选', qa(rdom2, 'input[data-review-check]:checked').length === 4)
input(rdom2, q(rdom2, '#review-opinion'), '复核意见：记录完整，同意提交。')
input(rdom2, q(rdom2, '#review-suggestion'), '建议：按计划随访。')
click(rdom2, q(rdom2, '[data-action="toggle-sign"]'))
check('review2: 签字后通过按钮可用', !q(rdom2, '[data-action="approve"]').disabled && bodyText(rdom2).includes('已签字'))
click(rdom2, q(rdom2, '[data-action="approve"]'))
const sharedApproved = JSON.parse(rdom2.window.localStorage.getItem('bnt-t028-shared-v1'))
check('review2: 通过设置 APPROVED 且修订 6', sharedApproved.status === 'APPROVED' && sharedApproved.revision === 6, 'rev=' + sharedApproved.revision)
check('review2: 通过不存 reason、历史含 review', !sharedApproved.returnReason && sharedApproved.history[sharedApproved.history.length - 1].review.decision === 'APPROVE')
check('review2: 通过后按钮禁用、反馈与返回链接', q(rdom2, '[data-action="approve"]').disabled && bodyText(rdom2).includes('复核通过（APPROVED）') && !!q(rdom2, '.mmse-return-link'))
check('review2: 接口预览含 expectedRevision/APPROVE', q(rdom2, '#payload-preview').textContent.includes('"decision": "APPROVE"'))

// ---------- 6. 权限演示：403 / 404 ----------
let sdom3 = await load('bnt-form-scored.html')
change(sdom3, q(sdom3, '#demo-account'), 'staff_mmse')
check('403: staff_mmse 演示摘要与只读评分字段', bodyText(sdom3).includes('缺少 ASSESS') && q(sdom3, 'input[data-role="judge"]').disabled && q(sdom3, '[data-action="save"]') === null)
check('403: staff_mmse 总提交显示不可提交', bodyText(sdom3).includes('当前账号无 ASSESS / SUBMIT 权限'))
change(sdom3, q(sdom3, '#demo-account'), 'li')
check('404: li 显示 无权访问或不存在 + 404 NOT_FOUND 且无题目', bodyText(sdom3).includes('无权访问或不存在') && bodyText(sdom3).includes('404 NOT_FOUND') && qa(sdom3, '.question.mmse-item').length === 0)
let rdom3 = await load('bnt-review.html')
change(rdom3, q(rdom3, '#demo-account'), 'staff_mmse')
check('403: 复核无 REVIEW 按钮禁用', q(rdom3, '[data-action="approve"]').disabled && q(rdom3, '[data-action="return"]').disabled)
click(rdom3, q(rdom3, '[data-action="bypass-review"]'))
check('403: 模拟直接调用复核提示 403', bodyText(rdom3).includes('403 FORBIDDEN'))
change(rdom3, q(rdom3, '#demo-account'), 'li')
check('404: 复核 li 显示 404 且无明细', bodyText(rdom3).includes('无权访问或不存在') && qa(rdom3, 'details.review-item').length === 0)

// ---------- 7. 患者端：选择需要/不需要、两层提示词、语音输入、无评分模块 ----------
let pdom = await load('bnt-form-patient.html')
check('patient: AD 量表 · 患者端 侧栏与账号', bodyText(pdom).includes('AD 量表 · 患者端') && bodyText(pdom).includes('示例患者甲') && bodyText(pdom).includes('返回我的评估'))
check('patient: 无演示控制与无人工判定/总分', !q(pdom, 'section.notice.mmse-demo') && qa(pdom, 'input[data-role="judge"]').length === 0 && !q(pdom, '#bnt-total-section'))
check('patient: 30 题与分节', qa(pdom, '.question.mmse-item').length === 30 && qa(pdom, 'section.mmse-section').length === 2)
check('patient: 无提交按钮', !q(pdom, '[data-action="submit"]'))
check('scored: 非患者端无语音输入按钮', qa(dom, '[data-action="voice"]').length === 0)

// 提示逐层推进：是否需要提示 1 → 第 1 层原表提示词 → 是否需要提示 2 → 第 2 层深入提示词
check('patient: 初始未选择时提示先选是否需要提示 1', q(pdom, '#item-02').textContent.includes('请选择是否需要提示 1') && qa(pdom, '#item-02 .bnt-cue-word').length === 0)
choose(pdom, 'input[data-role="cue-need"][data-item="2"][value="yes"]')
let pWords = qa(pdom, '#item-02 .bnt-cue-word')
check('patient: 提示 1 选「需要」显示第 1 层原表提示词「植物」与作答输入', pWords.length === 1 && pWords[0].textContent === '植物' && qa(pdom, '#item-02 input[data-role="cue-answer"]').length === 1 && q(pdom, '#item-02').textContent.includes('请选择是否需要提示 2'))
check('patient: 提示 2 的是否需要在提示 1 选「需要」后才显示', qa(pdom, 'input[data-role="cue-need2"][data-item="2"]').length === 2)
check('patient: 患者端提示词只读且不可添加/删除提示记录', qa(pdom, '#item-02 input[data-role="cue-text"]').length === 0 && !q(pdom, '#item-02 [data-action="add-cue"]') && !q(pdom, '#item-02 [data-action="remove-cue"]') && !q(pdom, '[data-action="add-cue"]'))
input(pdom, q(pdom, '#item-02 input[data-role="cue-answer"][data-cue="0"]'), '（示例误答）')
choose(pdom, 'input[data-role="cue-need2"][data-item="2"][value="yes"]')
pWords = qa(pdom, '#item-02 .bnt-cue-word')
check('patient: 提示 2 选「需要」显示第 2 层深入提示词与作答输入', pWords.length === 2 && pWords[1].textContent.length >= 6 && pWords[1].textContent === pdom.window.BNT.byNo(2).hint2 && qa(pdom, '#item-02 input[data-role="cue-answer"]').length === 2)
input(pdom, q(pdom, '#item-02 input[data-role="cue-answer"][data-cue="1"]'), '树')
const pCuePayload = JSON.parse(q(pdom, '#payload-preview').textContent.split('\n\n//')[0])
const pCueEntry = pCuePayload.changes.find((c) => c.fieldId === 'bnt.item_02.cue_attempts')
check('patient: 载荷含两层提示词与作答', !!pCueEntry && pCueEntry.value.length === 2 && pCueEntry.value[0].cueText === '植物' && pCueEntry.value[1].cueText === pdom.window.BNT.byNo(2).hint2 && pCueEntry.value[1].answer === '树')
choose(pdom, 'input[data-role="cue-need2"][data-item="2"][value="no"]')
const pCue1Off = JSON.parse(q(pdom, '#payload-preview').textContent.split('\n\n//')[0])
const pCueEntryOff = pCue1Off.changes.find((c) => c.fieldId === 'bnt.item_02.cue_attempts')
check('patient: 提示 2 选「不需要」收起第 2 层、仅提交第 1 层、旧值 NOT_APPLICABLE', qa(pdom, '#item-02 .bnt-cue-word').length === 1 && qa(pdom, '#item-02 input[data-role="cue-answer"]').length === 1 && !!pCueEntryOff && pCueEntryOff.value.length === 1 && q(pdom, '#item-02').textContent.includes('NOT_APPLICABLE'))
choose(pdom, 'input[data-role="cue-need2"][data-item="2"][value="yes"]')
check('patient: 提示 2 改回「需要」恢复第 2 层与原作答', qa(pdom, '#item-02 .bnt-cue-word').length === 2 && q(pdom, '#item-02 input[data-role="cue-answer"][data-cue="1"]').value === '树')
choose(pdom, 'input[data-role="cue-need"][data-item="2"][value="no"]')
const pClosed = JSON.parse(q(pdom, '#payload-preview').textContent.split('\n\n//')[0])
check('patient: 提示 1 选「不需要」两层都收起、NOT_APPLICABLE、旧值不提交', qa(pdom, '#item-02 .bnt-cue-word').length === 0 && qa(pdom, '#item-02 input[data-role="cue-answer"]').length === 0 && q(pdom, '#item-02').textContent.includes('NOT_APPLICABLE') && !pClosed.changes.some((c) => c.fieldId === 'bnt.item_02.cue_attempts'))
choose(pdom, 'input[data-role="cue-need"][data-item="2"][value="yes"]')
check('patient: 改回提示 1「需要」后重新询问提示 2 并保留第 1 层作答', qa(pdom, '#item-02 .bnt-cue-word').length === 1 && q(pdom, '#item-02').textContent.includes('请选择是否需要提示 2') && q(pdom, '#item-02 input[data-role="cue-answer"][data-cue="0"]').value === '（示例误答）')
choose(pdom, 'input[data-role="cue-need2"][data-item="2"][value="yes"]')
check('patient: 再次选提示 2 需要恢复两层提示词与原作答', qa(pdom, '#item-02 .bnt-cue-word').length === 2 && q(pdom, '#item-02 input[data-role="cue-answer"][data-cue="1"]').value === '树')

// 选择辨认：需要 → 三选项选择；不需要 → 收起且旧值不提交；再改回需要保留所选
choose(pdom, 'input[data-role="recognition-need"][data-item="3"][value="yes"]')
check('patient: 辨认选「需要」展开三选项（原顺序+原标）', qa(pdom, 'input[data-role="recognition"][data-item="3"]').length === 3 && q(pdom, '#item-03').textContent.includes('原标 +'))
choose(pdom, 'input[data-role="recognition"][data-item="3"][value="吸管"]')
const pRec = JSON.parse(q(pdom, '#payload-preview').textContent.split('\n\n//')[0])
check('patient: 辨认选择进入载荷', pRec.changes.some((c) => c.fieldId === 'bnt.item_03.recognition_answer' && c.value === '吸管'))
choose(pdom, 'input[data-role="recognition-need"][data-item="3"][value="no"]')
const pRecClosed = JSON.parse(q(pdom, '#payload-preview').textContent.split('\n\n//')[0])
check('patient: 辨认选「不需要」选项收起、NOT_APPLICABLE、旧值不提交', qa(pdom, 'input[data-role="recognition"][data-item="3"]').length === 0 && q(pdom, '#item-03').textContent.includes('NOT_APPLICABLE') && !pRecClosed.changes.some((c) => c.fieldId === 'bnt.item_03.recognition_answer'))
choose(pdom, 'input[data-role="recognition-need"][data-item="3"][value="yes"]')
check('patient: 辨认改回「需要」后保留所选答案', q(pdom, 'input[data-role="recognition"][data-item="3"][value="吸管"]').checked)

// 语音输入
check('patient: 填空旁有 MMSE 同款语音输入按钮（首次命名 + 两次提示作答）', !!q(pdom, '#item-02 [data-action="voice"][data-target="initial"]') && qa(pdom, '#item-02 [data-action="voice"]').length === 3 && q(pdom, '#item-02 [data-action="voice"][data-target="initial"]').textContent.includes('语音输入') && !!q(pdom, '#item-02 .mmse-wx-mic') && !!q(pdom, '#item-02 [data-action="voice"][data-target="cue:1"]'))
click(pdom, q(pdom, '#item-02 [data-action="voice"][data-target="initial"]'))
await new Promise((r) => setTimeout(r, 40))
check('patient: 语音输入后回填首次命名并显示识别区（音频 + 语音识别文本）', q(pdom, 'input[data-role="initial"][data-item="2"]').value === '树' && !!q(pdom, '#item-02 .mmse-voice-info.mmse-wx-voice') && !!q(pdom, '#item-02 .mmse-voice-info audio.mmse-wx-voice-audio') && q(pdom, '#item-02 .mmse-stt-text').textContent === '树' && pdom.window.document.body.textContent.includes('语音转文字'))
click(pdom, q(pdom, '#item-02 [data-action="voice"][data-target="cue:0"]'))
await new Promise((r) => setTimeout(r, 40))
check('patient: 提示后作答语音输入回填对应作答', q(pdom, '#item-02 input[data-role="cue-answer"][data-cue="0"]').value === '树' && qa(pdom, '#item-02 .mmse-voice-info.mmse-wx-voice').length === 2 && qa(pdom, '#item-02 .mmse-voice-info .mmse-stt-text').some((el) => el.textContent === '树'))
input(pdom, q(pdom, 'input[data-role="initial"][data-item="2"]'), '树')
click(pdom, q(pdom, '[data-action="save"]'))
check('patient: 暂存成功并计入进度', bodyText(pdom).includes('草稿已保存') && q(pdom, '#score-percent').textContent === '3%')
check('patient: 侧栏提示不生成总分', q(pdom, '#bnt-aside').textContent.includes('患者端不显示人工判定与总分'))
const patientAnswersRaw = pdom.window.localStorage.getItem('bnt-t028-patient-answers-v1')
check('patient: 患者作答写入 bnt-t028-patient-answers-v1（含两层提示选择与作答）', !!patientAnswersRaw && (() => { const a = JSON.parse(patientAnswersRaw).answers['2']; return a.cueNeed === 'yes' && a.cueNeed2 === 'yes' && a.cues.length === 2 && a.cues[1].answer === '树' && JSON.parse(patientAnswersRaw).answers['3'].recognition === '吸管' })())

// ---------- 8. 评分端直接读取患者端作答（只读） ----------
let sdom4 = await load('bnt-form-scored.html', { 'bnt-t028-patient-answers-v1': patientAnswersRaw })
check('scored读取患者端: 首次命名只读回显', q(sdom4, 'input[data-role="initial"][data-item="2"]').value === '树' && q(sdom4, 'input[data-role="initial"][data-item="2"]').disabled)
const s4words = qa(sdom4, '#item-02 .bnt-cue-word')
const s4answers = qa(sdom4, '#item-02 input[data-role="cue-answer"]')
check('scored读取患者端: 两层提示词与作答只读回显', s4words.length === 2 && s4words[0].textContent === '植物' && s4words[1].textContent === sdom4.window.BNT.byNo(2).hint2 && s4answers.length === 2 && s4answers[0].disabled && s4answers[1].value === '树' && s4answers[1].disabled && qa(sdom4, 'input[data-role="cue-need2"][data-item="2"]:checked').length === 1)
check('scored读取患者端: 选择辨认所选答案只读回显', q(sdom4, 'input[data-role="recognition"][data-item="3"][value="吸管"]').checked && q(sdom4, 'input[data-role="recognition"][data-item="3"]').disabled)
check('scored读取患者端: 医生仍可填判定与总分', !q(sdom4, 'input[data-role="judge"][data-item="2"][data-stage="initial"]').disabled && !q(sdom4, 'input[data-role="total"]').disabled && !q(sdom4, '[data-action="save"]').disabled)

const failed = results.filter((r) => !r.ok)
console.log('\n==== SUMMARY ====')
console.log('total', results.length, 'passed', results.length - failed.length, 'failed', failed.length)
if (failed.length) {
  for (const f of failed) console.log('FAILED:', f.name, f.extra || '')
  process.exitCode = 1
}
