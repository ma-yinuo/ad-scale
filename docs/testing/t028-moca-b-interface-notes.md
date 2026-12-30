# T-028 MoCA-B 原型接口对齐说明

2026-12-30 · 范围：`prototypes/week1/T-005-复杂记录与复核原型/` 下 MoCA-B 三端模板（`moca-form-patient.html`、`moca-form-scored.html`、`moca-review.html` 及 `assets/moca-*.js/css/png`）。依据 `docs/week1/api.md`（T-012 统一约定）、`resources/scales/moca-b-v1.json`、`docs/week1/field-dictionary-t010.csv` 与后端 `MmseController`／`MmseService`／`MmseFields` 核对。

## 一、结论

- 三端 API 模式的路由、方法、参数、请求体、响应映射、错误码与权限口径**与仓库前后端统一接口一致**（对照 `docs/week1/api.md` 与 `MmseController`／`MmseService`）。
- 字段 ID、类型、选项、取值范围与 `resources/scales/moca-b-v1.json`（97 字段）一致；写入分组按后端 `MmseFields.Field.score()` 判定，MoCA-B 无 `SCORE`／`RATING`／`DERIVED` 类型，**全部走 `changes`**，不走 `scoreChanges`，也不自行计算派生总分（`moca_b.total_score` 为人工 `INTEGER` 字段）。
- 本轮修正了若干发送值归一化与字段级权限细节（见第三节）；其余为原型交互扩展（见第四节），后端暂无对应字段，按要求保留并在本文说明。

## 二、与统一接口的对照

### 1. URL 参数与模式

与 MMSE 原型（`frontend/src/router/mmsePrototype.ts`）一致：URL 带 `recordId` 进入真实接口模式；复核页另带 `submissionId`；可选 `patientId`、`assessedAt`。未带 `recordId` 时为浏览器本地演示（localStorage），不发起接口请求。

### 2. 接口调用

| 动作 | 方法与路径 | 前端位置 |
|---|---|---|
| 身份 | `GET /api/auth/me` | `moca-form.js`／`moca-review.js` `loadApiRecord`／`loadApiReview` |
| 患者 | `GET /api/patients/{patientId}`（失败忽略） | 同上 |
| 详情 | `GET /api/scale-records/{recordId}` | 同上 |
| 字段配置 | `GET /api/scale-records/{recordId}/configuration` | `loadApiRecord`（读取 `fields[].occurrenceKey`） |
| 暂存/保存 | `PATCH /api/scale-records/{recordId}/answers`，`{ expectedRevision, changes }` | `apiSave`／`apiSubmit` |
| 提交 | `POST /api/scale-records/{recordId}/submissions`，`{ expectedRevision }` | `apiSubmit`（有变更时先 PATCH 再 POST） |
| 提交快照 | `GET /api/scale-records/{recordId}/submissions/{submissionId}` | `loadApiReview` |
| 复核 | `POST /api/scale-records/{recordId}/submissions/{submissionId}/review`，`{ expectedRevision, decision, reason? }` | `moca-review.js` `review()` |
| CSRF | 写请求前 `GET /api/auth/csrf`，带 `headerName: token` | `moca-api.js` `write()` |

- `expectedRevision` 每次取当前已知修订号，并随 PATCH／提交／复核响应回写；409（`REVISION_CONFLICT`／`STATE_CONFLICT`）、403、404、422（含 `fieldErrors`）按 `code`／`message`／`fieldErrors` 展示。
- 提交与保存响应按 `{ status, revision, submissionId? }` 回写；复核响应按 `{ reviewId, status, revision }` 回写；快照按 `answers`／`scores` 回填，`review` 展示既有复核结论。
- 权限按详情返回的 `effectiveActions`（`ASSESS`／`SUBMIT`／`REVIEW`）与 `editableFieldIds` 逐字段控制；不在前端按角色名硬编码真实模式的权限（演示模式才用演示账号）。审核页 `REVIEW` 仅在 `effectiveActions` 含 `REVIEW` 时允许复核；`APPROVE` 不携带 `reason`，`RETURN` 携带去除首尾空白的 1–1000 字符 `reason`（与 `MmseService.review` 校验一致）。

### 3. 字段类型与载荷（97 字段）

| 配置类型 | 字段数 | 界面控件 | 写入 `changes[].value` |
|---|---|---|---|
| `INTEGER` | 16 | 数字输入（按配置 `min`／`max` 限制） | 整数 JSON number；超范围/非整数按未填（`UNANSWERED`）处理 |
| `CHOICE` | 48 | 正确／错误分段按钮（选项取自配置 `options`） | 选项键字符串（`正确`／`错误`） |
| `CHOICES` | 1（计算 ①②③④） | 多选按钮 | 选项键字符串数组（如 `["①","③"]`） |
| `TEXT` | 11 | 文本框（`maxlength=2000`） | 去除首尾空白、非空、≤2000 字符的字符串 |
| `TEXTS` | 19 | 文本域／患者语音转写（`maxlength=2000`） | 单元素字符串数组 `["…"]`（去首尾空白、≤2000、非空；配置 `allowEmpty=true`，空值以 `UNANSWERED` 提交） |
| `TIME` | 2（开始／结束时间） | `input[type=time]` | `HH:MM`（符合后端 `validTime` 正则；读取时若为 `HH:MM:SS` 截取为 `HH:MM`） |

- `occurrenceKey`：从 `GET /configuration` 的 `fields[].occurrenceKey` 读取（当前 MoCA-B 全部字段为 `default`），不再硬编码。
- 缺失态：未填 → `{ answerState: "UNANSWERED", value: null }`；无法完成（所有字段 `allowUnable=true`）→ `{ answerState: "UNABLE_TO_COMPLETE", value: null }`；与后端 `MmseFields.Field.accepts` 一致。
- 后端 `validText` 要求文本非空白且 ≤2000 字符；前端已对 TEXT/TEXTS 去空白、限长并将空白视为未填，避免客户端送出必然 422 的值。
- 无派生总会自动计算：`moca_b.total_score` 为人工评分字段（0–30），`moca_b.executive.score`、各项目 `*.score`、`fluency.count`、`perception.count` 等均为 `INTEGER` 人工录入字段；参考值填入按钮（如按标记填入得分、按录音转写填入 N）只是界面辅助，仍落在同一 `INTEGER` 字段并可人工修改。

## 三、本轮修正的不一致（已改）

1. **发送值归一化**（`assets/moca-form.js`）：原 `apiEntryFor`／`displayToApi` 仅做简单字符串转换；现按后端规则处理 TEXT/TEXTS 空白与 2000 字符上限、整数范围校验、`TIME` 规范为 `HH:MM`、`CHOICE` 必须是配置 `options` 键、`CHOICES` 为键数组。
2. **使用 configuration 的 `occurrenceKey`**：原先一律写 `default`；现从 `GET /configuration` 收集字段实例键并在 `changes` 中使用（当前配置均返回 `default`）。
3. **控件长度与范围**：文本输入/文本域增加 `maxlength="2000"`；数字输入在输入时同时钳制 `min`／`max`。
4. **字段级权限**：患者端延迟回忆五道选择题写入 `recall.choice.word_0X.mark` 时，禁用判断由 `canEdit()` 改为 `canEditField(markId)`，避免在真实接口下绕过 `editableFieldIds`。

其余统一接口要素（URL 参数、CSRF、`expectedRevision`、仅 `changes`、`APPROVE` 不带 `reason`／`RETURN` 必填 reason、错误码展示）核对一致，无需改动。

## 四、保留的原型扩展（后端暂无对应字段，先留着）

以下均为原型交互/演示增强，**不改变真实接口载荷或字段契约**：

1. **执行功能连线交互**：患者端可点击/拖动方框四边连接点连线；边数据存 `localStorage` 键 `moca-t005-trail-edges-v1`，评分端与复核端按该本机数据重绘已连好的图。连接边不是配置字段；执行功能仍只通过配置字段 `moca_b.executive.trace`（观察文本）与 `moca_b.executive.score`（0/1 人工评分）落库。跨设备时需将连线图作为附件或新字段另行约定。
2. **患者语音录音 + 语音转文字**：患者端录制音频（MediaRecorder）存于本机 `moca-t005-patient-voice-v1`，评分端/复核端显示「患者原录音」并回放；STT 为接口预留（当前返回示例转写），转写结果写入对应 `TEXTS` 字段（`immediate_*.spoken`、`abstraction.*.answer`、`fluency` 分节录音、`attention.*.read_digits` 等）。MoCA-B 配置没有音频/附件字段，音频本体不上传后端。
3. **命名／定向／流畅性分节录音**：键 `moca-section-naming`／`moca-section-orientation`／`moca-section-fluency` 仅存本机语音存储，不是配置字段；对应问题仍分别写 `naming.*.answer`、`orientation.*.answer`、`fluency.count`/`score`。
4. **即刻回忆医生录音**：两遍播放状态与顺序锁定存 `moca-t005-trial-played-v1`（仅本机）；医生录音文本来自 `DEMO`／TTS 预留。患者回答写 `recall.immediate_1/2.spoken`（TEXTS）与词标记字段。
5. **词语流畅性 1 分钟计时器**：计时器为本地 UI；开始录音自动计时、重新录音重置计时。评分端与复核端只展示一段患者录音及转写（`period_1..4.words` 仍在配置中存在，但当前界面隐藏，未写入；`fluency.count`／`fluency.score` 正常写入）。如后续要求保留原表四时段记录，可恢复这四个字段的录入。
6. **延迟回忆多选提示**：患者端选择结果存本机 `moca-t005-choice-selections-v1`，并同步写入配置字段 `recall.choice.word_0X.mark`（`正确`／`错误`）；评分端/复核端将五道患者选择题静态显示（选中项高亮）后跟逐题判断正误（即该 `CHOICE` 字段）。跨设备时只有 `word_0X.mark` 随快照回传，静态选项会显示「患者未作答」。
7. **复核报告扩展**：评分复核情况、认知能力分析、综合复核意见、后续建议、复核人员签字（手写板）、提交历史与审计轨迹为原型报告展示，不进入后端请求；复核 POST 仍只发送 `expectedRevision`、`decision`、退回时 `reason`。
8. **本地演示字段完整度检查**：演示模式用 `PATIENT_REQUIRED_FIELDS`（27 项）／`SCORED_REQUIRED_FIELDS`（53 项）做提交前提示；真实接口模式不以此拦截，交由后端校验并展示 422 `fieldErrors`。**T-028 显示条件已落地（BE1 PR #59 并入 main，FE2 补齐 `required`）**：`moca-b-v1.json` 追加 8 个控制项（`recall.{immediate_1,immediate_2,free,category,choice}.administered`、`attention.white.administered`、`attention.black.row_1/row_2.administered`）与 33 条源字段 `when`，并按模板必填集合补齐 80 个源字段 `required`（配置共 105 字段）；`assets/moca-data.js` 的 `FIELDS` 已同步为 105 字段（含 `when`／`required`），真实接口模式按 `when` 显隐（`fieldApplicable`），保存时只发送满足条件的字段并携带布尔控制项，保存后重读详情同步 `NOT_APPLICABLE` 旧值；演示模式保持全量展示不回归。自测见 `tests/test-conditions.mjs`（MoCA-B 9 项）与后端 `MocaBRequiredTest`（2 项）。
9. **图卡资源**：`moca-animal-1..4.png`、`moca-overlap.png`、`moca-attention-white.png`、`moca-attention-black-1/2.png` 从 `3.量表MoCA模板.pdf` 第 1 页裁剪；连线图按 `1_AD临床前期SCD筛查量表-基线期-加上情景选择题.pdf` p30 H15 正立方向以 SVG 还原。均为静态原型素材，无后端字段。
10. **前端路由接入**：`frontend/src/pages/forms/ScalePage.vue` 与 `frontend/src/router/mmsePrototype.ts` 的 `scalePrototypeUrl` 已按量表前缀把 MMSE 与 T-028 九张复杂表（AVLT、BNT、MoCA-B、VFT、LOGICAL-MEMORY、STT、MES、CDR、ADAS-Cog）重定向到对应三端原型页（患者端／评分端／复核端按状态与权限选择），`frontend/vite.config.ts` 同步服务/复制全部复杂表原型页并注入平台外壳（仅 MMSE 页保留模拟患者问卷预填）。

## 五、验证

- `node --check` 校验 `assets/moca-data.js`、`moca-api.js`、`moca-form.js`、`moca-review.js` 均通过。
- 无头 Chrome 演示模式交互回归 74 项全部通过、无 JS 报错。
- 按 `docs/week1/api.md` 实现的本地 mock 统一接口回归 16 项全部通过、无 JS 报错（含 409 `REVISION_CONFLICT`、类型化 `changes`、APPROVE 无 `reason`、RETURN 空白 422）。
- 未连接真实 Spring Boot + MySQL 环境执行联调；QA 独立复验与真实后端联调待执行。
