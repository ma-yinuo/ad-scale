# T-028 显示条件（105 条 when）与附件接口接入验证

2026-12-30，FE2 在 PR #58 分支 `codex/t028-avlt-templates` 上按 QA 复验意见补齐两项：① 接入 BE1 已并入 main 的 105 条 `when` 控制字段（PR #59，`76255cf`）并补齐前端联动与复杂表路由；② 患者录音接 T-024 统一附件接口与失败提示。对应 REQ-005、REQ-007、REQ-008、REQ-009。所有演示数据均为虚构。

## 一、控制字段方案（以 BE1 PR #59 并入 main 的配置为准）

- 控制项为配置追加的 `BOOLEAN` 本地字段（`required: false`，无 `publicCode`、不进入公共结果、不登记字段总表）：`when` 语义沿用后端 `MmseFields.Field.applicable` / `MmseService.applyConditions`；控制项未填或 `false` → 条件字段回读 `NOT_APPLICABLE`、不进入有效数据与统计；写入未满足显示条件的字段返回 `422 VALIDATION_FAILED`（「当前显示条件未满足」）；控制项改 `false` 时旧值自动降为 `NOT_APPLICABLE`，重新为 `true` 后按未填显示。`GET /configuration` 输出 `displayCondition` 与 `applicable`；旧草稿中已作答的条件字段会在 `draftValues` 自动补控制项为 `true`。

| 量表 | 源字段 | when 条数 | 控制项（编号） | 配置字段数 |
|---|---|---|---|---|
| BNT | 121 | 60 | 30 题 × `bnt.item_NN.cue_needed`（→`cue_attempts`）、`bnt.item_NN.recognition_needed`（→`recognition_answer`），共 60 | 181 |
| MOCA-B | 97 | 33 | `moca_b.recall.{immediate_1,immediate_2,free,category,choice}.administered`（5，各控制 6 个字段）、`moca_b.attention.white.administered`（→`attention.white.read_digits`）、`moca_b.attention.black.row_1/row_2.administered`（→对应行朗读记录），共 8 | 105 |
| STT | 10 | 10 | `stt.{a.practice,a.test,b.practice,b.test}.administered`（4，控制各阶段耗时/提示次数/观察） | 14 |
| LOGICAL-MEMORY | 73 | 2 | `logical_memory.{immediate,delayed}.administered`（2，控制实际复述） | 75 |

- 合计源字段显示条件 60 + 33 + 10 + 2 = **105**（`backend/.../Batch5RulesTest.t028Conditional105FieldsConfiguredWithBooleanControls` 断言）。
- **`moca-b-v1.json` 补齐 80 个 `required` 源字段**：取模板 `PATIENT_REQUIRED_FIELDS`（27）∪ `SCORED_REQUIRED_FIELDS`（53）；8 个控制项不设 `required`；`{recall.category.word_0X.mark, recall.choice.spoken, started_at, ended_at, elapsed_seconds, total_score, abstraction.practice, fluency.period_1..4.words, calculation.correct_slots, calculation.incorrect_responses}` 17 项保持选填。条件字段仅在其 `when` 适用时参与 `requireComplete` 提交校验（`MocaBRequiredTest` 断言）；`tests/tools/check_t017_mysql.py` 的 MOCA-B 用例改为按 `/configuration` 逐轮补填当前适用的必填字段与阶段控制项后再提交。

## 二、模板与前端接入

| 位置 | 改动 |
|---|---|
| `assets/bnt-data.js`、`bnt-form.js`、`bnt-review.js` | 每题字段追加 `cueNeeded`/`recognitionNeeded`（`bnt.item_NN.cue_needed`/`recognition_needed`）；患者端 `cueNeed`/`recognitionNeed` 写为控制项（`ANSWERED true/false`），评分端只读；从 `/configuration` 的 `displayCondition.fieldId` 解析控制项（缺配置回退静态 ID）；控制项 `false` 时不再发送条件字段；复核端控制项与 `NOT_APPLICABLE` 映射为「不需要」；`cueNeed2` 保持第 2 层提示界面细分 |
| `assets/moca-data.js`、`moca-form.js`（+ `moca-form-patient.html`） | `FIELDS` 由 97 同步为 105（含 `when`），新增 `whenOf`/`controlledBy`；真实接口模式按 `when` 显隐（`fieldApplicable`），渲染阶段控制项（已施测/未施测，含注意力白底/黑底两行）；`buildApiChanges` 只发送满足条件的字段；保存后重读详情同步 `NOT_APPLICABLE` 与 `editableFieldIds`；演示模式全量展示不回归 |
| `assets/stt-data.js`、`stt-form.js` | 4 个阶段控制项（`CONTROLS`、`whenOf`、`controlledBy`）；评分端阶段控制项显隐耗时/提示次数/观察；`entryFor` 布尔控制项、保存后重读 |
| `assets/lm-data.js`、`lm-form.js` | 2 个阶段控制项与 `spoken` 的 `when`；患者端/评分端阶段控制项显隐实际复述；保存后重读 |
| `assets/complex-attachment.js`（新）+ 6 张患者端页壳 | T-024 统一附件客户端：`POST /api/attachments`（multipart `recordId`+`file`，写请求带 `X-XSRF-TOKEN`）、`GET /api/attachments/{id}(/content)`、`GET .../attachments/unreferenced`、`DELETE .../attachments/{id}`；`failureText` 覆盖 413/422/403/404/409/503 与网络中断；患者录音结束（BNT、MoCA-B、AVLT、VFT、LOGICAL-MEMORY、MES）在 `recordId` 模式下上传，失败回写提示并保留已填作答与本地录音可重试 |
| `frontend/src/router/mmsePrototype.ts` | 新增 `prototypePrefixes`（MMSE + 9 张复杂表 → `mmse/avlt/bnt/moca/vft/lm/stt/mes/cdr/adas`）、`hasScalePrototype`、`scalePrototypeUrl`（`mmsePrototypeUrl` 保留为别名） |
| `frontend/src/pages/forms/ScalePage.vue` | 复杂表记录加载后按状态/权限重定向到对应三端原型页（原仅 MMSE），复核端继续经评估历史取 `latestSubmissionId` |
| `frontend/src/components/RecordResultsTable.vue`、`pages/patients/PatientPage.vue` | 复杂表「打开记录」直链原型页（`hasScalePrototype`） |
| `frontend/vite.config.ts` | `isMmsePage` 扩展为 MMSE + 9 张复杂表三端原型页（服务/复制时注入平台外壳），复制时跳过 `node_modules` |
| `frontend/prototype-chrome/platform-chrome.js` | 模拟患者问卷一键填入仅限 `/mmse-prototype/mmse-*` 页，避免在复杂表页误显示 |

## 三、冲突处理（PR #58 与 main）

- main 在 PR #59（`76255cf`）合入 BE1 的 105 条控制字段方案，与 PR #58 早前的同文件改动冲突。已将 `origin/main` 合并进 `codex/t028-avlt-templates`：
  - `resources/scales/{bnt,moca-b,stt,logical-memory}-v1.json`、`backend/.../Batch5RulesTest.java`、`tests/tools/check_t017_mysql.py` 以 main 为准（保留 BE1 的控制项 ID、字段数与回归用例；不保留本分支先前的重复自测 `ComplexScaleConditionsTest`）。
  - `docs/week1/api.md` 保留 BE1 的「105 个条件字段控制方案」条目，并追加 FE2 模板接入说明。
  - 模板/前端/测试改用 BE1 控制项 ID（BNT `cue_needed`/`recognition_needed`；MoCA-B 8 个 `administered`，移除先前的 `*.prompted`/`*.presented` 命名）。

## 四、自测结果

环境：Windows 11、Node.js 26、JDK 27（`D:/jdk`）、Maven Wrapper 3.9.11、jsdom 31（原型目录本地 `npm i --no-save jsdom`，不入库）、本地静态服务 `python -m http.server 8765`。

| 检查 | 命令／方式 | 实际结果 |
|---|---|---|
| JS 语法 | `node --check assets/*.js`（逐文件） | 全部通过 |
| 后端单元测试 | `backend/mvnw -B -ntp test`（JAVA_HOME=D:/jdk） | 51 项通过、2 项 MySQL 专项按条件跳过（含 BE1 `Batch5RulesTest` 105 条件断言与新增 `MocaBRequiredTest` 2 项：80 个必填源字段、条件必填仅适用时校验） |
| 原型测试 | `node tests/test-bnt2.mjs` / `test-cards.mjs` / `test-api.mjs` / `test-conditions.mjs` | 97 / 16 / 28 / 28 项全部通过（`test-api.mjs` 条件 6 项用 `cue_needed`；`test-conditions.mjs` 28 项：MoCA-B 9、STT 7、LOGICAL-MEMORY 6、T-024 附件 6） |
| 演示模式回归 | jsdom 打开 MoCA-B／STT／LOGICAL-MEMORY 三端页（无 `recordId`） | 0 JS 报错、无 `NaN`/`undefined`、控制项不渲染（演示保持全量展示） |
| 前端类型检查／构建 | `npm ci`、`npm run typecheck`、`npm run build` | 通过；`dist/mmse-prototype/` 含 MMSE 与 9 张复杂表三端页及 `complex-attachment.js` |
| 前端路由 | `scalePrototypeUrl` 映射核对 | `MMSE/AVLT/BNT/MOCA-B/VFT/LOGICAL-MEMORY/STT/MES/CDR/ADAS-Cog` → 对应 `<prefix>-form-patient/-form-scored/-review.html` |
| MySQL 端到端回归 | `tests/tools/check_t017_mysql.py` | **未执行**：本机 MySQL 为 8.0.46，后端 `DatabaseCheck` 要求 MySQL 8.4（启动即报 `Expected MySQL 8.4 and utf8mb4_0900_ai_ci schema`）；脚本已更新 MOCA-B 片段为逐轮补填必填字段与控制项（`python -m py_compile` 通过），待 8.4 环境执行 |

## 五、尚未验证／待对齐

- **真实环境端到端**：本轮未连真实 MySQL 8.4 + Spring Boot 跑通 `check_t017_mysql.py`，待联调环境补齐后由 QA 独立复验。
- **T-024 音频附件**：后端 `EvidenceImage` 目前只接受 PNG/JPEG（≤1 MiB）且要求量表配置含 `ATTACHMENT` 字段（当前仅 MMSE v2）；复杂表患者录音上传会按实际响应显示 422/404 等失败提示并保留本地录音，音频上传与附件字段关联的成功路径需 T-024/T-023 扩展后再联调。
- **STT 示例转写**：语音转文字仍为 STT 接口预留的示例值；TTS 与真实 STT 未接入。
