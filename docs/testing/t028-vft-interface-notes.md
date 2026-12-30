# T-028 VFT 原型接口对齐说明

2026-12-30 · 范围：`prototypes/week1/T-005-复杂记录与复核原型/` 下 VFT（H4 词语流畅性测试）三端模板（`vft-form-patient.html`、`vft-form-scored.html`、`vft-review.html` 及 `assets/vft-data.js`、`vft-api.js`、`vft-form.js`、`vft-review.js`、`vft-form.css`）。依据 `docs/week1/api.md`（T-012 统一约定）、`resources/scales/vft-v1.json`、`docs/week1/field-dictionary.csv`（`field-dictionary-t010.csv`）、`1_AD临床前期SCD筛查量表-基线期-加上情景选择题.pdf` p16 H4、`4.最新量表操作说明修订版.pdf` p3 H4，并与后端 `MmseController`／`MmseService`／`MmseFields`／`ScaleCatalog`、前端 `ScalePage.vue`／`formRules.ts` 及回归脚本 `tests/tools/check_t017_mysql.py` 核对。

## 一、结论

- 三端 API 模式的路由、方法、参数、请求体、响应映射、错误码与权限口径**与仓库前后端统一接口一致**（对照 `docs/week1/api.md` 与 `MmseController`／`MmseService`）。
- 字段 ID、类型、取值范围与 `resources/scales/vft-v1.json`（VFT v1 / `ad-course-vft-v1`，5 字段）一致：`vft.period_1–4.words` 为 `TEXTS`（`allowEmpty=true`、`allowUnable=true`、`requiresAssess=true`、publicCode `animals[seconds_xx_xx].words`）；`vft.total_score` 为 `INTEGER`（0–500、`allowUnable=true`、`requiresAssess=true`、publicCode `correct_count`、publicPurpose `rating`）。
- **写入分组按后端 `MmseFields.Field.score()` 判定**（`SCORE`／`RATING`／`DERIVED` 或带 `points` 的配置字段走 `scoreChanges`）：`vft.total_score` 在 `vft-v1.json` 中 `type` 为 `INTEGER`（不是 `RATING` 且无 `points`），因此与 BNT 的 `bnt.total_score` 同理**走 `changes`**，不走 `scoreChanges`，也不自行计算派生总分。官方前端 `ScalePage.vue` 仅把 `manualRating = type === 'RATING'` 的字段放 `scoreChanges`；回归脚本 `tests/tools/check_t017_mysql.py` 的 VFT 用例同样把 `vft.total_score` 放 `changes`、并从记录详情的 `answers` 回读。若后续配置把 `vft.total_score` 改为 `RATING` 或增加 `points`，只需把 `vft-form.js` 的 `buildApiChanges()` 按字段分组拆出 `scoreChanges`。
- 界面按 MoCA-B「六、词语流畅性」的格式简化（不填空、不分时段）：患者端只保留 1 分钟计时器与语音录入；评分端只保留患者原录音、整段录音转文字与人工总分 `vft.total_score`；复核端只显示患者一整段录音、整段录音转文字与人工总分（维度仅「词语流畅性（动物）· 人工总分」一项）。四时段词表字段仍在配置与页面字段容器中保留：当前界面不写入，统一接口回读时原值不丢、未改动字段不进入 `changes`（见第四节）。

## 二、与统一接口的对照

### 1. URL 参数与模式

与 MMSE／AVLT／MoCA-B 原型一致：URL 带 `recordId` 进入真实接口模式；复核页另带 `submissionId`；可选 `patientId`、`assessedAt`。未带 `recordId` 时为浏览器本地演示（`localStorage`），不发起接口请求。

### 2. 接口调用

| 动作 | 方法与路径 | 前端位置 |
|---|---|---|
| 身份 | `GET /api/auth/me` | `vft-form.js` `loadApiRecord()`／`vft-review.js` `loadApiReview()` |
| 患者 | `GET /api/patients/{patientId}`（失败忽略） | 同上 |
| 详情 | `GET /api/scale-records/{recordId}` | `loadApiRecord()`／`loadApiReview()` |
| 字段配置 | `GET /api/scale-records/{recordId}/configuration` | `loadApiRecord()` |
| 暂存/保存 | `PATCH /api/scale-records/{recordId}/answers`，`{ expectedRevision, changes }` | `apiSave()`／`apiSubmit()` |
| 提交 | `POST /api/scale-records/{recordId}/submissions`，`{ expectedRevision }` | `apiSubmit()`（有变更时先 PATCH 再 POST；无变更直接 POST） |
| 提交快照 | `GET /api/scale-records/{recordId}/submissions/{submissionId}` | `loadApiReview()` |
| 复核 | `POST /api/scale-records/{recordId}/submissions/{submissionId}/review`，`{ expectedRevision, decision, reason? }` | `vft-review.js` `review()` |
| CSRF | 写请求前 `GET /api/auth/csrf`，带 `headerName: token` | `vft-api.js` `write()` |

- `expectedRevision` 每次取当前已知修订号，并随 PATCH／提交／复核响应回写；409（`REVISION_CONFLICT`／`STATE_CONFLICT`）、403、404、422（含 `fieldErrors`）按 `code`／`message`／`fieldErrors` 展示（`vft-api.js` `errorText`）。
- 保存响应按 `{ status, revision, editableFieldIds? }` 回写；提交响应按 `{ submissionId, status, revision }` 回写；复核响应按 `{ reviewId, submissionId, status, revision }` 回写；快照按 `answers`／`scores` 合并回填（`applyApiDetail`／`applyApiAnswers` 同时兼容两个数组，VFT 字段按后端 `groups()` 落在 `answers`），`review` 展示既有复核结论，`RETURNED` 读取详情 `returnReview { reason, reviewedBy }`。
- 权限按详情返回的 `effectiveActions`（`ASSESS`／`SUBMIT`／`REVIEW`）与 `editableFieldIds` 逐字段控制；演示模式才用演示账号（`zhang`／`staff_mmse`／`li`）。`vft.total_score` 的 `requiresAssess=true`，后端 `canWrite` 要求 `ASSESS`，`staff_mmse`（无 ASSESS）只读；复核页 `REVIEW` 仅在 `effectiveActions` 含 `REVIEW` 时允许复核；`APPROVE` 不携带 `reason`，`RETURN` 携带去除首尾空白的 1–1000 字符 `reason`（与 `MmseService.review` 校验一致）。

### 3. 字段类型与载荷（VFT v1，5 字段）

| 配置类型 | 字段 | 界面控件 | 写入 `changes[].value` |
|---|---|---|---|
| `TEXTS` | `vft.period_1–4.words` | 当前按 MoCA 格式不渲染（不填空、不分时段）；统一接口读取到原值时保留在字段容器中，不主动改写 | 若写入：有序字符串数组（`ANSWERED`／`[]` 空列表、`UNABLE_TO_COMPLETE`／`null`、未填 `UNANSWERED`／`null`） |
| `INTEGER` | `vft.total_score`（0–500） | 评分端数字输入（`min=0`／`max=500`，输入时超范围钳制；`无法完成` 复选框） | 整数 JSON number（如 `24`）；无法完成 `{ answerState: "UNABLE_TO_COMPLETE", value: null }`；未填 `{ answerState: "UNANSWERED", value: null }` |

- `occurrenceKey`：VFT 全部字段当前配置均为 `default`，`changes` 使用 `default`。
- 缺失态：与后端 `MmseFields.Field.accepts` 一致（`TEXTS` 支持 `ANSWERED`／`UNANSWERED`／`UNABLE_TO_COMPLETE`，`INTEGER` 按 `allowUnable` 支持 `ANSWERED`／`UNANSWERED`／`UNABLE_TO_COMPLETE`）。
- 示例（评分端保存人工总分）：

```json
{
  "expectedRevision": 4,
  "changes": [
    { "fieldId": "vft.total_score", "occurrenceKey": "default", "answerState": "ANSWERED", "value": 24 }
  ]
}
```

- 提交校验：`vft-v1.json` 各字段未标 `required`（配置下发 `requiredOnSubmit=false`），后端不强制四时段词表字段；界面简化后仅提交 `vft.total_score` 不缺项。本地演示模式保留「人工总分必填／患者端须完成语音录入」的提交前提示；真实接口模式不以此拦截，交由后端校验并展示 422 `fieldErrors`。

## 三、字段与界面约定的对应说明（简化处理，非接口不一致）

1. **四时段词表字段**：`vft.period_1–4.words` 为 `TEXTS` 有序文本列表，`docs/week1/api.md §3.8` 说明「VFT 4 时段词表与 `correct_count` 写入公共 `vft`」属后端发布口径。当前 VFT 界面按要求只保留 1 分钟计时器、语音录入、患者原录音与人工总分，不填空、不分时段；四字段读取时原样保留、未改动不提交。如后续要求恢复原表四时段录入，可基于已在 `assets/vft-data.js` 中保留的 `PERIODS`／`PERIOD_FIELDS` 与 `vft-data.js`／`vft-form.js` 字段容器重新渲染输入框，无需改接口层。
2. **患者端与评分端、复核端的语音传递**：VFT 配置没有音频/附件字段，患者语音与整段录音转文字存于本机 `localStorage`（键 `vft-t005-patient-voice-v1`，记录键 `full`），评分端与复核端读取显示；患者端本地演示提交后写入共享快照 `vft-t005-shared-record-v1`（状态 `PENDING_REVIEW`），等待医生评分与复核。真实接口模式下音频本体不上传后端（与 AVLT／MoCA-B 患者语音一致）。
3. **人工总分不自动合计**：`vft.total_score` 为评定者人工评分，界面只给出录音转写参考词数（如 26 词、去重 25 词）与教育分层参考节点（初中 12／高中 13／大学 14，-1.0SD，异常值 ≤ 节点），重复词与类别边缘项的计数口径待确认，由评定者核定（MAT-T010-02），不自动回填或校验总分。

## 四、保留的原型扩展（不改变真实接口载荷或字段契约）

1. **患者端 1 分钟计时器**：本地 UI（对齐 MoCA-B 六、词语流畅性）——点击「语音输入」开始录音并自动计时 1 分钟；停止录音则计时暂停（重新录音重置为 01:00）；时间到自动停止录音。计时器不写任何字段。
2. **患者语音录音 + 语音转文字（STT 接口预留）**：患者端用 `MediaRecorder` 录音（无麦克风/权限时降级为模拟录音），经 `VFT.SPEECH.stt`（预留后续 faster-whisper，当前返回示例转写，26 个动物词）写入同一语音记录；`VFT.SPEECH.tts` 用浏览器 `speechSynthesis` 预留朗读；`VFT.SPEECH.simplify` 预留 Agents 文字简化接口。录音转写只作为评分端／复核端的参考，不自动写入任何配置字段。
3. **患者端提交前校验（本地演示）**：需先完成语音录入；评分端「无法完成」勾选时提交 `UNABLE_TO_COMPLETE`／`null`，数字输入超 500 截断，非数字输入不接收。
4. **复核报告扩展**：评分复核情况、认知能力分析（4 项：动物类别词语流畅性／语音录音与整段录音转文字／重复词与类别边缘项／人工总分与教育分层参考节点）、综合复核意见、后续建议、复核人员签字（手写板）、提交历史与审计轨迹为原型报告展示，不进入后端请求；复核 POST 仍只发送 `expectedRevision`、`decision`、退回时 `reason`。
5. **本地演示存储**：草稿 `vft-patient-final-record-v1`（患者端）／`vft-t005-scored-record-v1`（评分端）；共享快照与退回原因 `vft-t005-shared-record-v1`；患者录音与转写 `vft-t005-patient-voice-v1`。演示账号 `zhang`（READ／ASSESS／SUBMIT）、`staff_mmse`（READ，无 ASSESS 只读）、`li`（未获授权 404）；复核演示账号 `zhang`（有 REVIEW）、`staff_mmse`（无 REVIEW）、`li`（404）。
6. **前端路由接入**：`frontend/src/api/assessment.ts` 中 VFT 表单仅声明 `vft.total_score` 结果栏；VFT 三端页面接受与 MMSE／AVLT／MoCA-B 相同的查询参数（`recordId`／`patientId`／`assessedAt`／`submissionId`），后续可沿用相同重定向方式接入。本轮未修改前后端业务代码。

## 五、验证

- `node --check` 校验 `assets/vft-data.js`、`vft-api.js`、`vft-form.js`、`vft-review.js` 均通过。
- 无头 Chrome 演示模式交互回归：表单（患者端＋评分端）49 项全部通过；复核端 24 项全部通过；无 JS 报错。覆盖：患者端无填空/无时段、初始 `01:00` 与 MoCA 状态文案、点「语音输入」自动计时、示例转写与录音写入本机存储、60 秒到点暂停、重新录音重置、未录音提交拦截、提交后 `PENDING_REVIEW`；评分端载荷仅 `vft.total_score`（ANSWERED 24／UNABLE_TO_COMPLETE null）、超 500 截断、非数字不接收、暂存/提交、`staff_mmse` 只读、`li` 404；复核端维度仅 1 行「词语流畅性（动物）· 人工总分」、弹窗只显示整段录音与整段录音转文字（不按词拆分）、空白退回 422、`RETURN` 请求与 201 响应字段（`reviewId`／`submissionId`／`status`／`revision`）、退回写入共享记录、无 REVIEW 403。
- 未连接真实 Spring Boot + MySQL 环境执行联调；QA 独立复验与真实后端联调待执行。
