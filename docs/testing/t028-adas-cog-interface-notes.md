# T-028 ADAS-Cog 原型接口与前后端对齐说明

2026-12-30 · 范围：`prototypes/week1/T-005-复杂记录与复核原型/` 下 ADAS-Cog（阿尔茨海默病评价量表－认知分表，第 1 套）三端模板（`adas-form-patient.html`、`adas-form-scored.html`、`adas-review.html` 及 `assets/adas-data.js`、`adas-api.js`、`adas-form.js`、`adas-review.js`、`adas-form.css`）。依据 `docs/week1/api.md`（T-012 统一约定，§3.8 复杂临床量表 ADAS-Cog）、`resources/scales/adas-cog-v1.json`（ADAS-Cog v1 / `ad-course-adascog12-v1`，20 个定义字段，按 occurrence 展开 88 项）、`docs/week1/field-dictionary-cdr-adas-notes.md`（MAT-T011-01、MAT-020）、`6.ADAS-cog.pdf` 第 1–5 页（原量表第 13–17 页，共 76 页），并与后端 `MmseController`／`MmseService`／`MmseFields`／`ScaleCatalog`／`ScaleRules.deriveAdas`、回归脚本 `tests/tools/check_t017_mysql.py` 的 ADAS-Cog 场景及前端 `frontend/README.md`、`frontend/vite.config.ts` 核对。

## 一、结论

- 三端 API 模式的路由、方法、参数、请求体、响应映射、错误码与权限口径与仓库前后端统一接口一致。
- `assets/adas-data.js` 与 `resources/scales/adas-cog-v1.json` 逐项比对 **0 差异**：20 个定义字段，按 `occurrences` 展开为 **88 项**（30 个回忆逐词 + 3 个回忆轮次错误数 + 36 个辨认目标词 + 3 个辨认轮次错误数 + 16 个无 occurrence 字段）；类型为 `NUMBER` 2（`adas.word_recall` 0–10、`adas.word_recognition` 0–12）、`INTEGER` 10 项人工评分 + 2 个 `trial_errors`、`CHOICE` 2（选项 `1`=是／`0`=否）、`DERIVED` 4（两个 `reference_mean`、`adas.total`、`adas.reference_total`）。
- 配置 **未开放 `allowUnable`**，后端 `MmseFields.Field.answerStates()` 对 ADAS 字段仅返回 `ANSWERED`／`UNANSWERED`；故原型 **不提供「无法完成」态**，不发送 `UNABLE_TO_COMPLETE`（此前版本的分组勾选与载荷已移除）。
- 12 项人工评分（含第 12 项 `adas.attention`）为 `required: true`、`requiresAssess: true`；后端提交校验要求 12 项齐全。本地演示评分端必填清单同为此 12 项；患者端 66 项逐词作答仅为本地演示提示，真实接口模式交后端校验并展示 422 `fieldErrors`。
- 12 项人工评分与逐词／轮次字段全部经 `changes` 写入（`NUMBER`／`INTEGER`／`CHOICE` 均非 `SCORE`／`RATING`／`DERIVED`，后端 `validateChanges` 按 `field.score()` 归组）；4 个 `DERIVED` 字段由后端 `ScaleRules.deriveAdas` 生成并随 `scores` 回读，客户端不写入。
- 页面可从仓库前端端口要求访问：Vite `:5173` 将 `prototypes/week1/T-005-复杂记录与复核原型/` 挂载为 `/mmse-prototype/`，`/api` 代理到 `http://127.0.0.1:8080`（`AD_SCALE_API_TARGET` 可改）；三端页面位于 `/mmse-prototype/adas-form-patient.html`、`adas-form-scored.html`、`adas-review.html`，URL 参数 `recordId`、`submissionId`、`patientId`、`assessedAt` 与 MMSE／MES／STT 等一致。接口使用同源相对地址 `/api/...`，写请求前经 `/api/auth/csrf` 取得 `X-XSRF-TOKEN`。本轮与其余 T-028 模板一致，未修改前后端业务代码（`ScalePage.vue` 当前仅重定向 MMSE；后续可按相同重定向方式接入 `/mmse-prototype/adas-*.html`）。

## 二、接口调用与载荷

| 动作 | 方法与路径 | 前端位置 |
|---|---|---|
| 身份／患者 | `GET /api/auth/me`、`GET /api/patients/{patientId}` | `adas-form.js` `loadApiRecord()` / `adas-review.js` `loadApiReview()` |
| 详情 | `GET /api/scale-records/{recordId}` | 同上；`answers` 含 12 项分项得分与逐词／轮次作答，`scores` 含 4 个 DERIVED |
| 字段配置 | `GET /api/scale-records/{recordId}/configuration` | `loadApiRecord()` → `applyApiConfiguration()` 读取 88 个 `fields[]`（`fieldId`、`occurrenceKey`、`readOnly`、`applicable`、`answerStates`） |
| 暂存 | `PATCH /api/scale-records/{recordId}/answers`，`{ expectedRevision, changes }` | `apiSave()` |
| 提交 | `POST /api/scale-records/{recordId}/submissions`，`{ expectedRevision }`（有变更先 PATCH 再 POST） | `apiSubmit()` |
| 快照 | `GET /api/scale-records/{recordId}/submissions/{submissionId}` | `adas-review.js` `loadApiReview()` |
| 复核 | `POST /api/scale-records/{recordId}/submissions/{submissionId}/review`，`{ expectedRevision, decision, reason? }` | `adas-review.js` `review()`（`APPROVE` 不带 `reason`；`RETURN` 去空白后 1–1000 字符） |
| CSRF | 写请求前 `GET /api/auth/csrf`，带返回的 `headerName: token` | `adas-api.js` `write()` |

- **occurrence 键**：回忆逐词 `adas.word_recall.word_response` 用 `trial-1-item-01`…`trial-3-item-10`（30 项）；回忆轮次 `adas.word_recall.trial_errors` 用 `trial-1/2/3`；辨认目标词 `adas.word_recognition.word_response` 用 `trial-1-item-01`…`trial-3-item-12`（每试 12 个目标词，按本试源表自上而下出现顺序编号，共 36 项）；辨认轮次 `adas.word_recognition.trial_errors` 用 `trial-1/2/3`。逐词／轮次为非必填参考辅助，可留空（`UNANSWERED`／`null`）。
- **权限**：`effectiveActions` 的 `ASSESS`／`SUBMIT`／`REVIEW` 与 `editableFieldIds` 驱动只读；`editableFieldIds` 返回基字段 ID，`isApiEditable()` 按基字段展开并叠加 `/configuration` 的 occurrence 级 `readOnly`／`applicable` 判定。无 ASSESS 的 `staff_mmse` 不能写人工分（演示 403）；家属 `li` 统一 404。
- **错误定位**：422 `fieldErrors[]` 的 `fieldId + occurrenceKey` 在提示中显示为 `fieldId#occurrenceKey`（如 `adas.word_recall.word_response#trial-2-item-05`），并回显到对应输入框 `aria-invalid`。
- **数值与派生**：第 1、7 项为 `NUMBER`（后端接收任意 JSON number，范围 0–10／0–12），输入框 `step="any"`、最多 6 位小数（如 4/3 填入 `4.333333`）；参考值按钮“按三轮错误数填入参考分”写入 6 位小数，展示与总分按 HALF_UP 两位小数（`D.round2`／`D.format2`）。`adas.word_recall.reference_mean`／`adas.word_recognition.reference_mean` 仅三轮错误数齐全时生成；`adas.total` 需 12 项人工分齐全；`adas.reference_total` 需其余 10 项齐全且两组三轮错误数齐全（均与 `ScaleRules.deriveAdas` 一致，如 1.333333×2 + 其余 0 → 2.67）。
- **配置无 allowUnable**：不渲染「无法完成」勾选；`entryFor()` 不产生 `UNABLE_TO_COMPLETE`；清空字段提交 `UNANSWERED`／`null`。

## 三、原表 PDF 校正与保留说明

- 量表名称按 PDF 第 1 页：**阿尔茨海默病评价量表－认知分表（ADAS-Cog）（第 1 套）**（保留别名“阿尔茨海默病评估量表认知分量表”）。
- 第 1 页表头（研究方案编号 `IC4-05023-096-CHN`、访视 `W000（入选）`、研究中心编号示例 `011`、患者编号）、指导语“1-7 项请研究者向患者提问，8-12 项请研究者根据对患者之前的表现作评定”与第 17 页页脚（量表 第 13–17 页 共 76 页）均在评分端显示；页末新增“研究者签名与评估日期”区块。
- 第 1 页项目表“评测内容”按原表：1 回忆常用的单词、2 给提交的 12 个物体和一只手上的手指命名、12 患者测查过程中注意力等；项目表第 9 项称“口语能力”，正文第 9 项标题为“口头语言表达能力”，页面同时标注。
- 第 2 项指导语按原表“我给您看些物品及利用您的手指，请您说出它的名称。这叫什么？”；评分标准按原表 0–2／3–5／6–8／9–11／12–14／15–17 件物品不正确逐档列出。
- 第 4 项 4 幅结构图（圆、十字框、菱形、立方体）以 SVG 还原，附各自给分注意；第 5 分条目原文“未作图，或在图上描，或只有以部分图形，或用文字代替图形”照录（疑点 #5）。
- 第 6 项按 PDF 第 3 页补齐 8 问（姓名、月份、日期 ±1 天、年份、星期、季节、地点、时间误差 1 小时内）与“记录错误项目总数”评分口径（疑点 #1）。
- 第 7 项目标单词横幅（寂静 女儿 前额 老虎 黎明 乞丐 回声 村庄 角落 勇气 容器 物体）与目标词阴影底色按第 4 页呈现；每试 24 词（12 目标词 + 12 干扰词）全量呈现，干扰词仅本地演示记录、不计入错误数（统一接口配置仅含每试 12 个目标词 occurrence）。
- 第 8–12 项 0–5 选项原文照录（第 9、12 项措辞疑点 #2–#4 保留原话）；第 12 项指导语按第 17 页原文更新。
- 第 2–6 项逐项对/错、第 7 项干扰词与第 4 项“未作图等”为原表中间记录，标记为 `localOnly`：本地演示与共享快照保存，不进入统一接口（`/configuration` 仅 20 字段／88 项）。

## 四、验证

- 字段比对：`adas-data.js` 的 88 个官方展开项与 `resources/scales/adas-cog-v1.json` 按 `fieldId`／`occurrenceKey` 比较 type／min／max／options／required／requiresAssess 共 0 差异。
- `node --check`：`adas-data.js`／`adas-api.js`／`adas-form.js`／`adas-review.js` 通过。
- 无头 Chrome 本地演示 + 统一接口 mock 回归 **54 项全部通过**、无 JS 报错：无无法完成控件；NUMBER `step=any`、6 位小数输入与 13/3→`4.333333`、总分 17.67／对照总分 17.67；目标词 12 项横幅与 36 行阴影；页末签名/日期；`/configuration` 88 项应用（模拟 `adas.naming` 实例 `readOnly` 时禁用输入）；occurrence 回读与 `changes`；422 提示带 `#occurrenceKey`；复核端 12 行、默认 17.66／17.67、维度弹窗、空白退回 422；患者端 66 项提交与三端联动。
- 端口与代理验证（Python 静态前端 `127.0.0.1:5173` + mock 后端 `127.0.0.1:8080`）**19 项全部通过**：`http://127.0.0.1:5173/mmse-prototype/adas-form-scored.html?recordId=…` 加载 88 项配置与详情、样式/返回链接解析；修改 `adas.commands` 后 PATCH 经 `/api` 代理到 8080 携带 `X-XSRF-TOKEN` 与 `expectedRevision=2`，revision→3；提交 `POST /submissions` 携带 `expectedRevision=3`；复核页经 `submissionId=sub-port-1` 读取快照（13.67/75、12 行、REVIEW 可用）。
- 未连接真实 Spring Boot + MySQL 环境执行联调；QA 独立复验待执行。
