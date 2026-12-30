# T-028 STT 原型接口对齐说明

2026-12-30 · 范围：`prototypes/week1/T-005-复杂记录与复核原型/` 下 STT（H6 形状连线测试，shape trailing test）三端模板（`stt-form-patient.html`、`stt-form-scored.html`、`stt-review.html` 及 `assets/stt-data.js`、`stt-api.js`、`stt-form.js`、`stt-review.js`、`stt-form.css`）。依据 `docs/week1/api.md`（T-012 统一约定，§3.8 VFT & STT）、`resources/scales/stt-v1.json`（`ad-course-stt-v1`，10 字段）、`docs/week1/field-dictionary-t010.csv`（STT 10 行）、`1_AD临床前期SCD筛查量表-基线期-加上情景选择题.pdf` p17–20 H6、`4.最新量表操作说明修订版.pdf` p4–5 H6，并与后端 `MmseController`／`MmseService`／`MmseFields`／`ScaleCatalog`／`ScaleRules`、后端回归脚本 `tests/tools/check_t017_mysql.py` 的 `exercise_batch5` STT 用例、`Batch5RulesTest`（`assertEquals(10, CATALOG.find("STT","1").fields().size())`）及前端 `frontend/vite.config.ts`（`/mmse-prototype/` 挂载）、`frontend/src/api/client.ts`（CSRF）核对。

## 一、结论

- 三端 API 模式的路由、方法、参数、请求体、响应映射、错误码与权限口径**与仓库前后端统一接口一致**（对照 `docs/week1/api.md` 与 `MmseController`／`MmseService`）。
- 字段 ID、类型、取值范围、`allowUnable`、`requiresAssess`、`publicCode` 与 `resources/scales/stt-v1.json`（STT v1，10 字段）逐项一致（脚本比对 0 差异）：
  - `stt.a.practice.elapsed_seconds`、`stt.a.test.elapsed_seconds`、`stt.b.practice.elapsed_seconds`、`stt.b.test.elapsed_seconds`：`INTEGER` 0–86400（`publicCode` `a_practice_elapsed`／`a_test_elapsed`／`b_practice_elapsed`／`b_test_elapsed`，`publicValueType: duration`，`requiresAssess=true`、`allowUnable=true`）；
  - `stt.b.practice.prompt_count`、`stt.b.test.prompt_count`：`INTEGER` 0–999（`requiresAssess=true`、`allowUnable=true`）；
  - `stt.a.practice.observation`、`stt.a.test.observation`、`stt.b.practice.observation`、`stt.b.test.observation`：`TEXT`（`requiresAssess=true`、`allowUnable=true`）。
  - 全部 10 字段无 `required`、无 `occurrences`（实例键均为 `default`）、无 `maxLength`、无 `points`；`ScaleRules.derive` 对 STT 不产生派生字段，STT **不计分**。
  - **T-028 显示条件（已落地）**：STT 配置追加 4 个阶段控制项 `stt.{a,b}.{practice,test}.administered`（BOOLEAN，无 `publicCode`、非字典源字段），10 个源字段各配 `when: {fieldId: <阶段控制项>, value: true}`（配置共 10 + 4 = 14 字段）；评分端在真实接口模式渲染「已施测/未施测」控制项，未施测阶段的耗时/提示次数/观察字段隐藏且不发送，改选已施测后显示并写入 `changes`（`tests/test-conditions.mjs` STT 7 项通过）。
- **写入分组按后端 `MmseFields.Field.score()` 判定**（仅 `SCORE`／`RATING`／`DERIVED` 走 `scoreChanges`）：STT 的 10 个字段都不是评分类型，**全部经 `changes` 写入**，不走 `scoreChanges`（若把 STT 字段放进 `scoreChanges`，后端 `validateChanges` 返回 422「字段不可在该分组写入」）。这与 `check_t017_mysql.py` 的 STT 用例一致（`patch(doctor, "STT", 0, [entry("stt.a.practice.elapsed_seconds", 12), …])`，经 `changes` 写入并由记录详情 `answers` 回读）。
- 权限：10 个字段 `requiresAssess=true` → 后端 `canWrite` 要求 `ASSESS` 与字段授权；写失败返回 `403 FORBIDDEN`；`effectiveActions` 含 `ASSESS`／`SUBMIT`／`REVIEW` 按状态与授权下发；`editableFieldIds` 逐字段控制输入框与按钮。
- 本轮按复杂量表「空值」口径逐项核对并修正了 `TEXT`（施测观察）空白与长度归一化、`occurrenceKey` 取配置、以及 `0` 值与 `UNANSWERED`／`UNABLE_TO_COMPLETE` 的区分（见第三节）。

## 二、与统一接口的对照

### 1. URL 参数与模式

与 MMSE／AVLT／MoCA-B／VFT 原型一致：URL 带 `recordId` 进入真实接口模式；复核页另带 `submissionId`；可选 `patientId`、`assessedAt`。未带 `recordId` 时为浏览器本地演示（`localStorage`），不发起接口请求。患者端不接接口（STT 10 个字段全部为评定者字段，患者端只在本地记录施测过程，见第四节）。

### 2. 接口调用（评分端 `stt-form.js`、复核端 `stt-review.js`）

| 动作 | 方法与路径 | 前端位置 |
|---|---|---|
| 身份 | `GET /api/auth/me` | `loadApiRecord()`／`loadApiReview()` |
| 患者 | `GET /api/patients/{patientId}`（失败忽略） | 同上 |
| 详情 | `GET /api/scale-records/{recordId}` | 同上 |
| 字段配置 | `GET /api/scale-records/{recordId}/configuration` | `loadApiRecord()`（读取 `fields[].occurrenceKey`） |
| 暂存/保存 | `PATCH /api/scale-records/{recordId}/answers`，`{ expectedRevision, changes }` | `apiSave()`／`apiSubmit()` |
| 提交 | `POST /api/scale-records/{recordId}/submissions`，`{ expectedRevision }` | `apiSubmit()`（有未保存变更时先 PATCH 再 POST；无变更直接 POST） |
| 提交快照 | `GET /api/scale-records/{recordId}/submissions/{submissionId}` | `loadApiReview()` |
| 复核 | `POST /api/scale-records/{recordId}/submissions/{submissionId}/review`，`{ expectedRevision, decision, reason? }` | `stt-review.js` `review()` |
| CSRF | 写请求前 `GET /api/auth/csrf`，带 `headerName: token`（`X-XSRF-TOKEN`） | `stt-api.js` `write()`（与 `frontend/src/api/client.ts` 同约定） |

- `expectedRevision` 每次取当前已知修订号并随 PATCH／提交／复核响应回写；409（`REVISION_CONFLICT`／`STATE_CONFLICT`）、403、404、422（含 `fieldErrors`）按 `code`／`message`／`fieldErrors` 展示（`stt-api.js` `errorText`）。
- 保存响应按 `{ status, revision, editableFieldIds? }` 回写；提交响应按 `{ submissionId, status, revision }` 回写；复核响应按 `{ reviewId, submissionId, status, revision }` 回写；详情／快照按 `answers`／`scores` 合并回填（`applyApiDetail`／`applyApiAnswers` 同时兼容两个数组；STT 字段按后端 `groups()` 落在 `answers`）；`RETURNED` 读取详情 `returnReview { reason, reviewedBy }`；快照 `review` 展示既有复核结论。
- 权限与复核：`REVIEW` 仅在详情 `effectiveActions` 含 `REVIEW` 且状态 `PENDING_REVIEW` 时允许复核；`APPROVE` 不携带 `reason`，`RETURN` 携带去除首尾空白的 1–1000 字符 `reason`（与 `MmseService.review` 校验一致）；STT 非双评定量表，不发送 `selectedOccurrenceKey`（`recordScope`／`multiRater` 校验不适用）。
- 提交与复核的幂等重放（同 `expectedRevision`、同操作人返回原结果 200）与原型回写 `revision` 不冲突；原型按响应回写，无需额外处理。

### 3. 字段类型与载荷（STT v1，10 字段）

| 配置类型 | 字段 | 界面控件 | 写入 `changes[].value` |
|---|---|---|---|
| `INTEGER`（0–86400，秒） | `stt.a/b.practice/test.elapsed_seconds` ×4 | 评分端数字输入 `min=0`／`max=86400`（输入时只收数字、超上限钳制为 86400；`无法完成` 复选框） | 整数 JSON number（如 `92`、`0`）；`无法完成` → `{ answerState: "UNABLE_TO_COMPLETE", value: null }`；未填 → `{ answerState: "UNANSWERED", value: null }` |
| `INTEGER`（0–999，次） | `stt.b.practice/test.prompt_count` ×2 | 数字输入 `min=0`／`max=999`（超上限钳制；`无法完成` 复选框） | 同上（`0` 为「无提示」，是有效已答，与未填分开） |
| `TEXT` | `stt.a/b.practice/test.observation` ×4 | 文本域 `maxlength=2000`（`无法完成` 复选框）；提示「空白视为未填」 | 去除首尾空白后非空且 ≤2000 字符的字符串（如 `"观察A"`）；空白或纯空白 → `UNANSWERED`／`value: null`；`UNABLE_TO_COMPLETE`／`value: null` |

- 示例（评分端暂存）：

```json
{
  "expectedRevision": 0,
  "changes": [
    { "fieldId": "stt.a.test.elapsed_seconds", "occurrenceKey": "default", "answerState": "ANSWERED", "value": 92 },
    { "fieldId": "stt.b.test.prompt_count", "occurrenceKey": "default", "answerState": "ANSWERED", "value": 0 },
    { "fieldId": "stt.b.test.observation", "occurrenceKey": "default", "answerState": "ANSWERED", "value": "13 与 21 处各指点 1 次（提示）" },
    { "fieldId": "stt.a.practice.observation", "occurrenceKey": "default", "answerState": "UNANSWERED", "value": null }
  ]
}
```

- `occurrenceKey`：从 `GET /configuration` 的 `fields[].occurrenceKey` 收集并写入 `changes`（STT 全部字段当前均为 `default`，缺省回落 `default`）。
- 提交校验：`stt-v1.json` 各字段未标 `required`（`/configuration` 下发 `requiredOnSubmit=false`），后端 `requireComplete` 不强制 STT 的 10 个字段（`check_t017_mysql.py` 的 STT 用例也只写入 6 个字段即提交并通过）；界面**真实接口模式不以本地完整度拦截**，交由后端校验并在失败时展示 422 `fieldErrors`；本地演示模式保留「10 个字段必填」的提交前提示（与 VFT／MoCA-B 原型一致）。

### 4. 复杂量表空值口径核对（本轮按后端 `accepts`／`validText` 逐项检查）

| 场景 | 后端规则（`MmseFields.Field.accepts`） | 原型行为（本轮核对／修正后） |
|---|---|---|
| 字段合法缺失态 | `answerStates`：`ANSWERED`／`UNANSWERED`／`UNABLE_TO_COMPLETE`（`allowUnable=true`，无 `NOT_APPLICABLE`、无 `NOT_CHECKED`） | 只发送这三种状态；未填与无法完成可区分 |
| `UNANSWERED` | `value` 必须为 `null` | `{ answerState: "UNANSWERED", value: null }` |
| `UNABLE_TO_COMPLETE` | `value` 必须为 `null` | `{ answerState: "UNABLE_TO_COMPLETE", value: null }` |
| `INTEGER` 已答 | `isIntegralNumber` 且 `min ≤ v ≤ max`（JSON number，不接受字符串） | `Number(value)` 发送整数；只收数字输入、上限钳制（86400／999）；仍可人工修改 |
| `INTEGER` 的 `0` | `0` 在范围内 → `ANSWERED`／`0`（有效已答） | `0` 秒／`0` 次计为已填并作为 number `0` 发送，不当作未填、不自动记 0 分以外的语义 |
| `TEXT` 已答 | `isTextual()`、非空白（`!isBlank()`）、长度 ≤2000 | 去首尾空白后发送；`maxlength=2000` + 输入时截断；≤2000 且非空才为 `ANSWERED` |
| `TEXT` 空白（"" 或纯空格） | `validText` 拒绝空白文本（422） | **本轮修正**：视为未填（不计入进度、不进入 `changes`；直接提交时发 `UNANSWERED`／`null`），不发 `ANSWERED` 空白文本 |
| `TEXT` 超 2000 字符 | 拒绝（422） | **本轮修正**：输入框 `maxlength=2000`、输入时截断、`entryFor` 发送前再截断至 2000 |
| 记录提交完整性 | STT 字段 `required=false`，后端不强制齐全 | 真实接口模式不拦截；演示模式保持本地提示 |
| 重复字段 / 未知字段 / 派生字段 | `addValidated` 拒绝重复；`validateChanges` 拒绝未知与派生字段 | 只发送 10 个配置字段各一次（`occurrenceKey=default`），无派生字段 |

## 三、本轮修正的不一致（已改）

1. **`TEXT`（施测观察）空白与长度归一化**（`assets/stt-form.js`、`assets/stt-review.js`）：原实现把纯空白文本当作已答并可能以 `ANSWERED` 空白字符串发送（后端 `validText` 会 422）。现按后端口径处理：`fieldHasValue()`／`hasFieldValue()` 对 `TEXT` 以 `trim()` 后非空为准（进度、必填校验、共享快照、复核端「未填」判定与统计一致）；`entryFor()` 发送前 `trim()`、空白→`UNANSWERED`／`null`、截断 2000；文本域加 `maxlength="2000"` 并在输入时截断；复核端观察列与维度弹窗显示去空白后的文本，空白显示「未填」。
2. **`occurrenceKey` 取 `GET /configuration`**：原实现硬编码 `'default'`；现从 `loadApiRecord()` 的 `configuration.fields[].occurrenceKey` 收集（`occurrenceFor()`），`changes` 使用配置下发的实例键（STT 当前均为 `default`）。
3. **`0` 值与未填的区分**：核对 `INPUT` 数字处理与载荷——`0` 秒／`0` 次为 `ANSWERED` 且 `value` 为 number `0`（`check_t017_mysql.py` 中 `stt.b.test.prompt_count: 0` 同口径）；`value: ""`、`value: null` 不发送给 INTEGER 字段。
4. 其余统一接口要素（URL 参数、CSRF、仅 `changes`、`expectedRevision` 校验与回写、`APPROVE` 不带 `reason`／`RETURN` 必填 reason、403／404／409／422 展示）核对一致，无需改动。

## 四、保留的原型扩展（不改变真实接口载荷或字段契约）

1. **题图与交互连线**：四张题图（STT-A 练习 8 题、STT-A 正式 25 题、STT-B 练习 15 图形含 7 个干扰图形、STT-B 正式 49 图形含 24 个干扰图形）按 SRC-01 p17–20 H6 原图位置还原为 SVG 图板（`assets/stt-data.js` `BOARDS`）。患者端仿 `moca-form-patient.html` 执行连线——不设「开始」按钮，直接在图板上按规则点击数字连线（STT-A 按数字顺序；STT-B 按数字顺序且正方形／圆形交替），**首次点击（开始连接）即自动开始计时**，点错即时提示并计「错误提示」次数，可勾选「我无法完成本阶段」。连线路径、错误提示次数与用时属施测过程记录，存于本机 `localStorage` 键 `stt-t005-patient-trace-v1`，**不是配置字段、不写入后端**；STT 的 10 个配置字段全部由评定者在评分端记录。
2. **患者端提交语义**：STT 10 个字段均为 `requiresAssess` 的评定者字段，患者端「提交给医生」只在本地草稿置 `traceSubmitted` 并写共享记录标记 `patientTraceSubmitted`（`stt-t005-shared-record-v1`），**不改写记录状态**（共享记录状态由评分端提交复核、复核端通过／退回驱动）；已退回记录在患者端重新施测后保持 `RETURNED`，由医生继续修改／重新提交。患者端不接统一接口（无 `recordId` 模式），与 MMSE 未评分版类似。
3. **评分端「患者端施测结果」直接显示**：每个阶段直接显示患者端计时（大号 `xx.x 秒` + 约整数秒提示）、错误提示次数、已连接数，并在题图上叠加患者端连线后的图片；耗时、提示次数、施测观察字段**留给医生对照评定记录**，不自动填入（无「按患者端填入」按钮）。该展示来自本机 `stt-t005-patient-trace-v1`，跨设备时该过程记录不随接口回传，仅 10 个配置字段落入后端。
4. **年龄分层节点参考**：STT-A 50–59 岁 70 秒／60–69 岁 80 秒／70–79 岁 100 秒；STT-B 180／200／240 秒（SRC-04 p4–5 H6，中学及以上；**异常值是指大于等于节点**）。仅界面参考提示（示例患者 72 岁 → 100／240 秒），不参与自动判定、校验或计分；按 MAT-017 只比较相应 A／B 正式耗时，练习耗时仅留痕。
5. **指导语朗读**：`STT.SPEECH.tts` 用浏览器 `speechSynthesis` 预留（后续可替换服务端 TTS），不影响接口。
6. **复核报告扩展**：评分复核情况（量表完整性／施测与计时规则核对／耗时与节点核对／异常作答与提示记录）、认知能力分析（4 项）、综合复核意见、后续建议、复核人员签字（手写板）、提交历史与审计轨迹为原型报告展示，不进入后端请求；复核 POST 仍只发送 `expectedRevision`、`decision`、退回时 `reason`。维度弹窗展示对应阶段题图（含患者端连线）与提交快照字段。
7. **本地演示存储**：草稿 `stt-patient-final-record-v1`（患者端，含四阶段施测过程）／`stt-t005-scored-record-v1`（评分端）；患者端施测过程 `stt-t005-patient-trace-v1`（评分端／复核端读取）；共享快照与退回原因 `stt-t005-shared-record-v1`。演示账号 `zhang`（READ／ASSESS／SUBMIT）、`staff_mmse`（READ，无 ASSESS 只读）、`li`（未获授权 404）；复核演示账号 `zhang`（有 REVIEW）、`staff_mmse`（无 REVIEW）、`li`（404）。
8. **前端路由接入**：`frontend/vite.config.ts` 将 `prototypes/week1/T-005-复杂记录与复核原型/` 挂载为 `/mmse-prototype/`，STT 三端页面可从 `/mmse-prototype/stt-form-patient.html`、`stt-form-scored.html`、`stt-review.html` 访问并接受与 MMSE／AVLT／MoCA-B／VFT 相同的查询参数（`recordId`／`submissionId`／`patientId`／`assessedAt`）；本轮未修改前后端业务代码（`MmseController`／`ScaleCatalog` 已由 T-023 通用实现覆盖 STT，无需后端改动）。

## 五、验证

- 字段一致性脚本：`assets/stt-data.js` 与 `resources/scales/stt-v1.json` 逐字段比对（ID、类型、标签、min/max、allowUnable、requiresAssess、publicCode、顺序）**0 差异**（10 字段）。
- `node --check` 校验 `assets/stt-data.js`、`stt-api.js`、`stt-form.js`、`stt-review.js` 均通过。
- 无头 Chrome 演示模式交互回归：三端全流程 64 项全部通过；自动计时（首次点击数字即开始计时）与评分端「患者端施测结果 + 连线后的题图」显示 22 项全部通过；`TEXT` 空白／0 值回归 8 项全部通过；无 JS 报错。
- 按 `docs/week1/api.md` 实现的本地 mock 统一接口回归 **41 项全部通过**、无 JS 报错（含 CSRF 校验）：API 模式加载详情与配置（`editableFieldIds` 驱动输入）、`PATCH` 载荷（`expectedRevision`、仅 `changes`、`0` 为 number `ANSWERED`、空白观察不发送、观察文本去空白、`occurrenceKey=default`、无 `scoreChanges`）、暂存回写修订号、提交（无变更直接 POST，`expectedRevision` 递增）、复核端加载快照（`0 秒`、空白观察「未填」、去空白文本）、空白退回原因 422 拦截、`RETURN`（`expectedRevision`、`reason` 去空白、无 `selectedOccurrenceKey`）、退回后评分端 `returnReview` 提示与继续修改（保存保持 `RETURNED`、重新提交 `sub-02`）、`APPROVE`（不带 `reason` 键）→ `APPROVED`、`staff` 无 `ASSESS` 时字段只读且绕过前端 `PATCH` 返回 `403 FORBIDDEN`、家属不可见返回 `404 NOT_FOUND`。
- 未连接真实 Spring Boot + MySQL 环境执行联调；QA 独立复验与真实后端联调待执行。
