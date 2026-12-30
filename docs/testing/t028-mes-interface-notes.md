# T-028 MES 原型接口对齐说明

2026-12-30 · 范围：`prototypes/week1/T-005-复杂记录与复核原型/` 下 MES（H8 记忆与执行功能量表）三端模板（`mes-form-patient.html`、`mes-form-scored.html`、`mes-review.html` 及 `assets/mes-data.js`、`mes-api.js`、`mes-form.js`、`mes-review.js`、`mes-form.css`）。依据 `docs/week1/api.md`（T-012 统一约定）、`resources/scales/mes-v1.json`（148 字段）、`docs/week1/field-dictionary-t010.csv`（MES 148 行）、`1_AD临床前期SCD筛查量表-基线期-加上情景选择题.pdf` p23–24 H8、`4.最新量表操作说明修订版.pdf` p5–6 H8，并与后端 `MmseController`／`MmseService`／`MmseFields`／`ScaleCatalog`／`MmseStore`、前端 `ScalePage.vue`／`formRules.ts`／`api/assessment.ts`、回归脚本 `tests/tools/check_t017_mysql.py` 与 `backend/src/test/.../Batch5RulesTest.java` 核对。

## 一、结论

- 三端 API 模式的路由、方法、参数、请求体、响应映射、错误码与权限口径**与仓库前后端统一接口一致**（对照 `docs/week1/api.md` 与 `MmseController`／`MmseService`）。
- 字段与 `resources/scales/mes-v1.json` **148/148 逐项一致**：字段 ID、类型（INTEGER 102／TEXT 5／TEXTS 1／CHOICE 30／RECORDS 10）、`min`／`max`、`options`（正确／错误）、`allowEmpty`（11 个：`mes.fluency.words` + 10 个 `*.attempts`）、`allowUnable`（148）、`requiresAssess`（148）逐字段比对无差异；配置中无 `required`、`when`、`occurrences`、`maxLength`、`maxItems`、`points`、`publicCode`。
- **写入分组**：后端 `MmseService.validateChanges` 按 `MmseFields.Field.score()` 判定（`SCORE`／`RATING`／`DERIVED` 或带 `points` 的配置字段走 `scoreChanges`）。MES 全部字段为 `INTEGER`／`TEXT`／`TEXTS`／`CHOICE`／`RECORDS`（无 `SCORE`／`RATING`／`DERIVED`、无 `points`），因此 **148 字段全部经 `changes` 写入**，不使用 `scoreChanges`；所有字段 `requiresAssess=true`，写入要求 `ASSESS`（与 `MmseService.canWrite`、`Batch5RulesTest.requiresAssessMatchesFieldDictionaryAndCdrRequiredOriginalFields()` 及 `check_t017_mysql.py` 中 `staff → mes.total_score 403`、`doctor → MES changes → approve` 用例一致）；官方前端同样只把 `type === 'RATING'` 归入 `scoreChanges`。
- 总分 `mes.total_score` 为人工 `INTEGER`（0–100），不是派生分（`ScaleCatalog` 仅把 `DERIVED` 字段列为派生总分）；`mes.recall_*.score`、`mes.fluency.score`、`mes.conflict.score`、`mes.go_no_go.score`、`mes.motor.score` 同为人工记录。参考值填入按钮仅为界面辅助、人工可改、缺项留空，前端不自动写入或重算。
- 公共发布：MES 字段无 `publicCode`，`MmseStore.addPublicFields` 按 `field.publicCode() != null` 过滤，不写入 `scale_result` 公共表（由后端决定，界面不涉及）。

## 二、与统一接口的对照

### 1. URL 参数与模式

与 MMSE／AVLT／MoCA-B 一致：URL 带 `recordId` 进入真实接口模式；复核页另带 `submissionId`；可选 `patientId`、`assessedAt`。未带 `recordId` 为浏览器本地演示（`localStorage`），不发起接口请求。

### 2. 接口调用

| 动作 | 方法与路径 | 前端位置 | 后端 DTO／响应 |
|---|---|---|---|
| 身份 | `GET /api/auth/me` | `mes-form.js` `loadApiRecord()`／`mes-review.js` `loadApiReview()` | — |
| 患者 | `GET /api/patients/{patientId}`（失败忽略） | 同上 | — |
| 详情 | `GET /api/scale-records/{recordId}` | 同上 | 返回 `answers`／`scores`（MES 全部落 `answers`）、`effectiveActions`、`editableFieldIds`、`status`、`revision`、`scaleVersion`、`ruleVersion`、`returnReview` |
| 字段配置 | `GET /api/scale-records/{recordId}/configuration` | `loadApiRecord()` | MES `/configuration` 展开 148 项（`occurrenceKey=default`） |
| 暂存/保存 | `PATCH /api/scale-records/{recordId}/answers`，`{ expectedRevision, changes }` | `apiSave()`／`apiSubmit()` | `SaveRequest(expectedRevision, changes, scoreChanges)` |
| 提交 | `POST /api/scale-records/{recordId}/submissions`，`{ expectedRevision }` | `apiSubmit()`（有变更先 PATCH 再 POST；无变更直接 POST） | `SubmitRequest(expectedRevision)` → `{ recordId, submissionId, status: PENDING_REVIEW, revision }` |
| 提交快照 | `GET /api/scale-records/{recordId}/submissions/{submissionId}` | `loadApiReview()` | `{ recordId, submissionId, submittedAt, submittedBy, answers, scores, review? }`；`review { reviewId, decision, reason, reviewedBy, reviewedAt }` |
| 复核 | `POST /api/scale-records/{recordId}/submissions/{submissionId}/review`，`{ expectedRevision, decision, reason? }` | `mes-review.js` `review()` | `ReviewRequest(expectedRevision, decision, reason, selectedOccurrenceKey)` → `{ recordId, submissionId, reviewId, status, revision }` |
| CSRF | 写请求前 `GET /api/auth/csrf`，带 `headerName: token` | `mes-api.js` `write()` | 与 AVLT／MoCA 相同 |

- `expectedRevision` 每次取当前已知修订号，并随 PATCH／提交／复核响应回写；409（`REVISION_CONFLICT`／`STATE_CONFLICT`）、403、404、422（含 `fieldErrors`）按 `code`／`message`／`fieldErrors` 展示（`mes-api.js` `errorText`）。
- 权限按 `effectiveActions`（`ASSESS`／`SUBMIT`／`REVIEW`）与 `editableFieldIds` 逐字段控制：所有输入控件（数字、文本、文本域、观察记录、0/1、判定与 2/1/0 单选、无法完成勾选）均经 `canEditField(id)` 判断；无法完成按组（回忆回合 12 字段、流畅性 2 字段、拍指 32 字段）或按侧（手指结构 attempts+score）写入时只对 `apiEditable` 内字段生效；参考值按钮对目标字段再校验 `canEditField`。
- 复核：`APPROVE` 不携带 `reason`（`MmseService.review` 对 APPROVE 携带非空 reason 或 `selectedOccurrenceKey` 会拒绝）；MES 非双评定量表，`selectedOccurrenceKey` 不传；`RETURN` 的 `reason` 去首尾空白后 1–1000 字符（客户端预校验文案与服务端 `仅退回时填写原因，长度为 1 至 1000 字符` 对应）。

### 3. 字段类型与载荷（148 字段）

| 配置类型 | 字段数 | 界面控件 | 写入 `changes[].value` | 后端校验（`MmseFields.Field.accepts`） |
|---|---:|---|---|---|
| `INTEGER` | 102 | 数字输入（`min` 0；`max` 按配置：要点 1／回合 10／敲击与耗时 1000／手指评分 2／手指结构 20／总分 100），输入时超上限钳制；要点为 `0/1` 单选（值 `1`/`0`） | 整数 JSON number | 整数且在 `spec.min`–`spec.max` 内 |
| `TEXT` | 5 | 实际复述文本域（`mes.recall_1–5.spoken`） | 去首尾空白、非空、≤2000 字符字符串 | `validText`：非空白 ≤2000 |
| `TEXTS` | 1 | `mes.fluency.words` 文本域（顿号／逗号／换行解析为有序字符串数组）+「确认无作答词（空列表 []）」勾选 | 字符串数组（每项去空白、≤2000、非空）；勾选空列表为 `[]`（`ANSWERED`） | 数组；`allowEmpty=true` 允许 `[]`；`maxItems` 无；每项 `validText` |
| `CHOICE` | 30 | 拍指「是否错误」正确／错误单选 | 选项文字 `"正确"`／`"错误"` | `options` 键包含该值 |
| `RECORDS` | 10 | 手指结构 `attempts`：第 1／2 次观察文本输入，组合为有序对象数组 | `[{ "attempt": 1, "observation": "…" }]`（第 2 次实际实施时追加 `attempt: 2`；每项 observation 去空白 ≤2000） | `allowEmpty=true`；数组 ≤50 项；元素为对象或非空白文本 |
| 全部 | 148 | 「无法完成」勾选（回合／流畅性／拍指按组；手指结构按左右手；`mes.motor.score` 与 `mes.total_score` 单字段） | `{ answerState: "UNABLE_TO_COMPLETE", value: null }`；清除字段发送 `{ answerState: "UNANSWERED", value: null }` | 非 `ANSWERED` 状态值必须为 `null`；`allowUnable=true` 允许 `UNABLE_TO_COMPLETE` |

- `occurrenceKey`：MES 配置全部为 `default`，`changes` 统一使用 `default`。
- 示例（评分端保存 N1 要点 1、回合得分与总分）：

```json
{
  "expectedRevision": 4,
  "changes": [
    { "fieldId": "mes.recall_1.unit_01.score", "occurrenceKey": "default", "answerState": "ANSWERED", "value": 1 },
    { "fieldId": "mes.recall_1.score", "occurrenceKey": "default", "answerState": "ANSWERED", "value": 7 },
    { "fieldId": "mes.fluency.words", "occurrenceKey": "default", "answerState": "ANSWERED", "value": ["锅", "碗", "勺子"] },
    { "fieldId": "mes.conflict.tap_07.error", "occurrenceKey": "default", "answerState": "ANSWERED", "value": "错误" },
    { "fieldId": "mes.motor.action_01.right.attempts", "occurrenceKey": "default", "answerState": "ANSWERED", "value": [{"attempt": 1, "observation": "第 1 次动作次序与手势正确"}] },
    { "fieldId": "mes.motor.action_02.left.score", "occurrenceKey": "default", "answerState": "UNABLE_TO_COMPLETE", "value": null },
    { "fieldId": "mes.total_score", "occurrenceKey": "default", "answerState": "ANSWERED", "value": 77 }
  ]
}
```

- 提交校验：`mes-v1.json` 各字段无 `required`（`requiredOnSubmit=false`），后端 `requireComplete` 仅检查 `required` 字段，MES 不强制任何字段；界面简化后提交哪些 PATCH 就落哪些，未改动字段保留原值。本地演示模式用 `SCORED_REQUIRED_FIELDS`（10 个核心得分：N1–N5 回合得分、流畅性、拍指两项、手指结构、MES 总分）做提交前提示；患者端用 `PATIENT_FIELDS`（5 轮实际复述 + 厨房物品词语）做完整度提示；真实接口模式不以此拦截，交由后端校验并展示 422 `fieldErrors`。

## 三、本轮检查发现并修正的不一致（已改）

1. **`assets/mes-api.js` 导出名错误**：由 VFT 桥接改写时保留了 `window.VFT_API`，导致带 `recordId` 时仍落入本地演示；已改为 `window.MES_API` 并验证 API 模式进入加载／报错分支。
2. **流畅性 TEXTS 缺少空列表录用入口**：`mes-v1.json` 为 `mes.fluency.words` 配置 `allowEmpty=true`，字段字典合法值为“施测后无作答词可记为空列表”；原评分端只支持填写词语或留空（`UNANSWERED`）。已补「确认无作答词（空列表 []）」勾选，写入 `ANSWERED`／`[]`，与未填区分。
3. **TEXTS 单项长度**：`changes` 写入前对每个词语截断至 2000 字符（`validText` 上限），避免超长导致必然 422；TEXT／RECORDS 同样去空白并 ≤2000。
4. **界值表述**：原表仅记载“节点：界值：所有教育程度 75 分”，未说明方向；原界面“低于界值为异常”改为中性表述（“按原表记录，仅参考提示，异常判定由复核者核定”／“总分低于界值 75（参考）／总分不低于界值 75”），不代行判定。

其余统一接口要素（URL 参数、CSRF、`expectedRevision`、仅 `changes`、`APPROVE` 不带 `reason`／`RETURN` 必填 reason、错误码展示、快照与复核响应字段）核对一致。

## 四、保留的原型扩展（不改变真实接口载荷或字段契约）

1. **患者端语音录音 + 语音转文字（STT 接口预留）**：患者端用 `MediaRecorder` 录制五轮实际复述与厨房物品词语（无麦克风/权限时降级为模拟录音），`MES.SPEECH.stt` 预留后续 faster-whisper（当前返回示例转写）；音频与转写存于本机 `mes-t005-patient-voice-v1`（按字段 ID 为键），评分端按字段显示「患者原录音」与转写。MES 配置无音频/附件字段，音频本体不上传后端（与 AVLT／MoCA-B／VFT 患者语音一致）。
2. **朗读句子（TTS 接口预留）**：患者端 N1–N3 提供「朗读句子」按钮（浏览器 `speechSynthesis` 预留），不显示句面；评分端显示方括号要点句面并可朗读。
3. **流畅性 30 秒计时器**：本地 UI（点击「语音输入」开始录音并自动计时，停止录音暂停，重新录音重置为 00:30，到点自动停止录音）；不写任何字段。
4. **参考值按钮**：按要点填入回合得分（10 个要点齐全才填入，缺项留空）、按词数填入流畅性参考分（封顶 10）、按受试者应答与应答参考填入拍指参考判定、按错误数填入参考分（10 − 错误数，最低 0）、按 10 项左右手评分填入手指结构参考分（缺项或单侧无法完成时暂缓）、按 9 部分得分填入参考总分（含手部缺项时暂缓，MAT-018）。全部仅界面辅助，写入可编辑的对应字段，人工可修改。
5. **复核报告扩展**：评分复核情况、认知能力分析（4 项）、综合复核意见、后续建议、复核人员签字（手写板）、提交历史与审计轨迹为原型展示，不进入后端请求；复核 POST 仍只发送 `expectedRevision`、`decision`、退回时 `reason`。
6. **本地演示存储**：草稿 `mes-patient-final-record-v1`／`mes-t005-scored-record-v1`；共享快照与退回原因 `mes-t005-shared-record-v1`；患者录音 `mes-t005-patient-voice-v1`。演示账号 `zhang`（READ／ASSESS／SUBMIT）、`staff_mmse`（READ，无 ASSESS 只读）、`li`（未获授权 404）；复核演示账号 `zhang`（有 REVIEW）、`staff_mmse`（无 REVIEW）、`li`（404）。
7. **前端路由接入**：`frontend/src/api/assessment.ts` 中 MES 表单仅声明 `mes.total_score` 结果栏；MES 三端页面接受与 MMSE／AVLT／MoCA-B／VFT 相同的查询参数（`recordId`／`patientId`／`assessedAt`／`submissionId`），后续可沿用相同重定向方式接入。本轮未修改前后端业务代码。

## 五、验证

- `node --check` 校验 `assets/mes-data.js`、`mes-api.js`、`mes-form.js`、`mes-review.js` 均通过。
- 字段比对：`assets/mes-data.js` 的 148 个字段定义与 `resources/scales/mes-v1.json` 按 ID 逐项比较（type／min／max／options／allowEmpty／allowUnable／requiresAssess）**0 差异**；配置中无未处理键（required／when／occurrences／maxLength／maxItems／points／publicCode 均为 0）。
- 无头 Chrome 演示模式交互回归 73 项全部通过、无 JS 报错。覆盖：患者端无评分输入、N1 语音示例转写填入、30 秒计时到点暂停、空提交 6 项拦截、提交共享 6 字段不写评分；评分端 42 个数字输入 / 50 个要点 0/1 单选 / 30 拍指判定 / 10 左右手评分、按要点（缺项不合计）／词数／应答／错误数／左右手评分／各部分得分填入参考值（7／3／9／16／77）、空列表 `ANSWERED []`、单侧无法完成仅该侧且保留另一侧、载荷类型（INTEGER 数字／TEXTS 数组／CHOICE 选项文字／RECORDS 对象数组／`occurrenceKey=default`／仅 `changes` 无 `scoreChanges`）、暂存/提交、staff_mmse 只读、li 404、患者原录音同步；复核端 8 维度小计与总分（26/30…82/100）、四个维度弹窗、退回空白 422、`RETURN` 请求与 201 响应字段、无 REVIEW 403、li 404、通过流程图签字与完成清单；API 模式无后端时评分端／复核端优雅报错。
- 未连接真实 Spring Boot + MySQL 环境执行联调；QA 独立复验与真实后端联调待执行。

## MES 视频采集与回看

应用附件迁移 `019_attachment_video.sql`（在 `018_attachment_audio.sql` 后）。拍指的矛盾刺激、敲-不敲及手指结构分别使用 `mes.conflict.video`、`mes.go_no_go.video`、`mes.motor.video`。三个字段均为可选视频附件，不计分，也不进入公共结果。

- 患者页面通过 `POST /api/attachments` 上传 WebM 或 MP4（每段最多 20 MiB，每份记录最多 12 个视频附件）。随后通过草稿接口，以最新修订号把附件 ID 写入对应视频字段。换片或清除后，只尝试清理未被草稿或历史快照引用的文件。
- 医务人员沿用原有附件授权。家属需要指定患者的 `FAMILY` 授权，范围为 `MES`，`READ+EDIT` 才能在草稿或退回状态操作该患者的 MES 视频。授权仅覆盖这三个字段。
- 评分端从当前记录读取附件 ID，复核端从所选提交快照读取。两端均通过授权的附件内容地址播放，支持 HTTP Range。正式记录模式不使用浏览器本地存储回读视频。
- 跨设备验收时，用独立患者和医生会话。患者上传或录制后，医生先在评分端播放，再提交并在复核端播放。另查不同评估间不能引用同一附件、无关患者的家属无法读取视频。
