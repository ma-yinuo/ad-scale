# T-028 BNT 三端模板与统一接口核对

2026-12-30，FE2 在 PR #58 分支 `codex/t028-avlt-templates`（基线提交 `6e8e526`）上补充 BNT（波士顿命名测验）患者端、评分端与复核端模板，并按 `docs/week1/api.md` 与后端 `MmseController`／`MmseService`／`MmseFields` 核对统一接口。对应 REQ-005、REQ-007、REQ-008、REQ-009（复核与权限部分涉及 REQ-002、REQ-009）。所有演示数据均为虚构。

## 文件与来源

- 页面：`prototypes/week1/T-005-复杂记录与复核原型/bnt-form-patient.html`、`bnt-form-scored.html`、`bnt-review.html`（与 MMSE／AVLT 三端同外壳同格式，共用 `assets/mmse-form.css`）。
- 脚本／样式：`assets/bnt-data.js`、`assets/bnt-api.js`、`assets/bnt-form.js`、`assets/bnt-review.js`、`assets/bnt-form.css`。
- 命名图卡：`assets/cards/bnt.card_02.jpg` … `bnt.card_60.jpg`（30 张，与 `resource-index-t010.csv` 的 `bnt.card_02`–`bnt.card_60` 对应），取自 `软件工程表单/2.量表模板.pdf`（SRC-02）第 1–30 页，经 OpenCV 取线稿外接框裁剪并去外侧页码／页内编号条；54、57 仍为索引标注「暂绑定、待 QA 复核」，页面显示「题图待 QA 复核」。
- 字段与选项：`docs/week1/field-dictionary-t010.csv`（BNT 121 字段 = 30 题 × `initial_answer`／`cue_attempts`／`recognition_answer`／`judgement` + `bnt.total_score`）、`docs/week1/resource-index-t010.csv`、`resources/scales/bnt-v1.json`（BNT v1，`ad-course-bnt-v1`）。
- 提示词两层逐层推进：第 1 层为 PDF 原表提示词（`hint`，如 02「植物」）；第 2 层为 AI 生成的深入提示词（`hint2`，如 02「有粗枝干、能在夏天遮阴的多年生高大植物」），仅原型演示用、待 QA／临床复核定稿。
- 自测脚本：`prototypes/week1/T-005-复杂记录与复核原型/tests/`（`test-bnt2.mjs`、`test-cards.mjs`、`test-api.mjs`、`README.md`）。

## 交互与只读分工

- **患者端**：30 题命名图卡（不显示目标名称、alt 仅「命名图卡」）；首次命名；提示逐层推进——先选「是否需要提示 1（原表提示词）」，选「需要」才显示第 1 层原表提示词与作答；随后才出现「是否需要提示 2（深入提示词）」，选「需要」才显示第 2 层 AI 深入提示词与作答；患者端不可添加／删除提示记录（固定两层只读提示词）；第 1 层选不需要则两层都收起（旧值 `NOT_APPLICABLE`、退出载荷），第 2 层选不需要仅保留第 1 层记录；选择辨认先选是否需要再展开原顺序三选项（含原标，仅溯源）；填空旁有与 MMSE 患者版同款的「语音输入」按钮与识别区（无麦克风／拒绝授权时降级模拟录音，STT 接口预留，示例转写回填）；不含人工判定与总分、无提交按钮。
- **评分端**：从患者端读取首次命名／提示作答／选择辨认（只读，评分端不可再次填写：本地演示读 `bnt-t028-patient-answers-v1`，API 模式读记录 `answers` 且 `changes` 只提交本人可写字段）；医生仅填写按阶段人工判定（√ 答对 / X 答错，阶段随实际施测的首次命名、各层提示后作答、选择辨认生成；不补记未施测阶段）与 BNT 人工总分（人工录入、不自动求和；有效范围与纳入阶段待 D06–D09 定稿）。
- **复核端**：按 `mmse-review.html` 七节复核报告——一、患者基本信息（含提交快照用途说明）；二、量表评分结果（30 行表 + 「是否同意／问题是什么」；**选择辨认有使用时显示「所选答案：…」**）；三、评分复核情况 4 项；四、复核明细与条目分析（30 条只读明细：题图缩略图、首次命名、两层提示词与作答、选择辨认所选答案含原标、按阶段人工判定）；五、综合复核意见；六、后续建议；七、复核人员签字（点击签字）；提交历史与退回原因；复核结论（通过前需完成清单：30 题同意 + 4 项复核情况 + 综合复核意见 + 签字；退回弹窗去首尾空白后必填，空白按 422 `path:"reason"` 拦截；通过不带 reason；重复复核／非待复核 409；无 REVIEW 403；未授权家属 404）。
- **提交快照**：提交／重新提交时冻结的整份只读答卷副本（原答、提示记录、选择辨认、人工判定与总分），用于复核只读核对、退回原因与历次修改留痕、历史版本回读、审计与有效数据口径固定；重新提交生成新快照，旧快照保留（页面「提交历史与退回原因」可展开各版本答卷）。

## 统一接口对齐（对照 `docs/week1/api.md` 与后端实现）

- 端点与请求体：`GET /api/scale-records/{recordId}/configuration`、`GET /api/scale-records/{recordId}`、`PATCH /api/scale-records/{recordId}/answers`（`{expectedRevision, changes[]}`，条目 `{fieldId, occurrenceKey:"default", answerState, value}`）、`POST /api/scale-records/{recordId}/submissions`（仅 `{expectedRevision}`）、`GET /api/scale-records/{recordId}/submissions/{submissionId}`、`POST /api/scale-records/{recordId}/submissions/{submissionId}/review`（`{expectedRevision, decision, reason?}`）、`GET /api/auth/csrf`（`{token, headerName}` → 写请求携带 `X-XSRF-TOKEN`）。
- 字段与校验：`initial_answer` TEXT 字符串、`cue_attempts`／`judgement` RECORDS 对象数组（≤50，`validRecords` 接受对象）、`recognition_answer` CHOICE 选项文字、`bnt.total_score` INTEGER 0–1000、无法完成 `UNABLE_TO_COMPLETE + value:null`；当前 BNT 配置下 `judgement`（RECORDS）与 `total_score`（INTEGER）均非 SCORE／RATING／DERIVED 型，按后端 `Field.score()` 规则统一走 `changes`（误传 `scoreChanges` 返回 422）。
- 权限与可写字段：按 `effectiveActions`／`editableFieldIds` 驱动按钮与输入；评分端 UI 对患者三类字段只读（即使服务端可写亦按业务分工不提交）；`changes` 在 API 模式只发送本人可写字段；保存／提交／复核后重新读取详情刷新状态、修订号与权限。
- 错误结构：`{code, message, fieldErrors?}`；字段错误按 `fieldId`／`path` + `message` 展示；提交与复核的 201／200（幂等重放）均按成功处理。
- **本轮核对修正的不符点**：
  1. 记录详情并无 `submissionId`／`latestSubmissionId` 字段 → 提交后取 `POST /submissions` 响应中的 `submissionId`；复核端优先取 URL 的 `submissionId`，缺省时按 `GET /api/patients/{patientId}/assessments` 返回的 `items[].records[].latestSubmissionId` 定位当前快照；
  2. `RETURNED` 详情的 `returnReview {reason, reviewedBy}` 原先未映射 → 已在评分端退回横幅回显退回原因与复核人；
  3. 复核端真实接口模式首帧 `state.source` 为空导致渲染报错 → 增加加载态守卫；
  4. 退回原因预校验文案与服务端 `FieldError(path=reason)` 文案对齐：`422 VALIDATION_FAILED · path: "reason"：仅退回时填写原因，长度为 1 至 1000 字符`；
  5. 真实接口模式提交前的原型全量预检与服务端职责不符 → API 模式跳过预检，由服务端 `422 VALIDATION_FAILED` 定位缺项；本地演示保留预检；
  6. 评分端底部提示语仍写「医生先记录首次命名…」与只读读取不符 → 已改为患者内容只读读取、医生仅判定与总分。

## 开发自测结果

环境：Windows 11、Node.js 26、Chrome（headless）、本地静态服务 `python -m http.server 8765`；jsdom 31（仅本地安装，不入库）。

| 检查 | 命令／方式 | 实际结果 |
|---|---|---|
| 语法 | `node --check assets/bnt-data.js assets/bnt-api.js assets/bnt-form.js assets/bnt-review.js`（逐个执行） | 全部通过 |
| 页面渲染 | Headless Chrome 打开三页，检查 DOM | 评分端／患者端各 30 个 `.question.mmse-item`、复核端 30 条 `details.review-item` 与七节报告；无 `undefined`/`NaN` |
| 交互链路 | `node tests/test-bnt2.mjs`（jsdom + 本地 HTTP） | 97 项全部通过：外壳格式、需要/不需要选择、两层提示逐层推进与旧值 `NOT_APPLICABLE`、选择辨认所选答案、语音输入回填、评分端只读与患者端作答存储、退回→继续修改→重新提交→清单+签字→通过、403/404 |
| 图卡 | `node tests/test-cards.mjs` | 16 项全部通过：30 张 JPEG 有效且 >20KB、三端 `src` 为 `assets/cards/bnt.card_NN.jpg`、患者端不泄露目标名称、复核端 30 条明细含缩略图 |
| 真实接口契约 | `node tests/test-api.mjs`（按 `api.md` 响应结构的假后端） | 28 项全部通过：DRAFT 读取→PATCH（仅 judgement/total、`occurrenceKey/answerState`、`X-XSRF-TOKEN`）→POST 提交（响应取 `submissionId`）；`RETURNED` 的 `returnReview`；复核端经评估历史解析 `latestSubmissionId`→快照→RETURN（空白 422 `path:"reason"`、请求体去空白 reason 无多余字段）；URL 带 `submissionId` 直接读快照→APPROVE（请求体仅 `expectedRevision`、`decision`）；T-028 显示条件新 6 项：`/configuration` 的 `displayCondition` 复用、控制项 `cue_given=false` 显示「不需要」且不展示提示作答、控制项按 `editableFieldIds` 可编辑、`NOT_APPLICABLE` 旧值不回显、PATCH 仅携带 `cue_given=true` 控制项（不发送未满足条件的 `cue_attempts`）、复核端控制项与 `NOT_APPLICABLE` 映射为「不需要」 |
| 布局 | 检查 `bnt-form.css` 与页面 `details.mmse-preview` | `.aside`／`.form-actions` 非吸顶吸底、窄屏进度栏排在表单之后、接口预览默认收起 |

## T-028 显示条件与附件接入（2026-12-30 补充）

- `resources/scales/bnt-v1.json`（BE1 PR #59 已并入 main）追加 60 个显示条件控制项（每题 `bnt.item_NN.cue_needed`、`bnt.item_NN.recognition_needed`，BOOLEAN，无 `publicCode`，非字典源字段），60 条 `when` 落在 `cue_attempts` / `recognition_answer`（配置字段数 121 + 60 = 181）。
- 患者端/评分端/复核端在真实接口模式下从 `/configuration` 的 `displayCondition.fieldId` 解析控制项（缺配置时回退 `bnt.item_NN.cue_needed` / `recognition_needed`）；患者端提交 `changes` 时携带布尔控制项（`ANSWERED true/false`），控制项为 `false` 时不再发送条件字段（后端 `applyConditions` 把旧值降为 `NOT_APPLICABLE`），复核端将控制项与 `NOT_APPLICABLE` 映射为「不需要」。患者端语音录音在 `recordId` 模式下经 `assets/complex-attachment.js` 调 T-024 `POST /api/attachments`（multipart + CSRF），失败提示覆盖 413/422/403/404/409/503 并保留已填作答与本地录音。

## 尚未验证／待对齐

- 尚未连接真实 Spring Boot + MySQL 环境做端到端联调（本轮接口回归基于按 `docs/week1/api.md` 与后端响应结构实现的本地假后端）；QA 独立复验待执行。
- T-024 附件上传目前只接受 PNG/JPEG 且要求量表配置含 ATTACHMENT 字段（当前仅 MMSE v2）；复杂表患者录音上传会收到服务端 422/404 失败提示并保留本地录音，待 T-024/T-023 明确音频附件与关联字段后再完成成功路径联调。
- 第 2 层 AI 深入提示词（`hint2`）待 QA／临床复核措辞与施测口径；`judgement`／`total_score` 当前按非 SCORE 型走 `changes`（若改 RATING/SCORE 再迁 `scoreChanges`）；RECORDS 对象结构与总分口径（D06–D09）待定稿。
- 54、57 题图按索引「暂绑定、待 QA 复核」；语音转写仍为 STT 接口预留的示例转写。
