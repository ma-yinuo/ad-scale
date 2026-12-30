# T-028 LOGICAL-MEMORY 原型接口与复杂量表记录核对说明

2026-12-30 · 范围：`prototypes/week1/T-005-复杂记录与复核原型/` 下 LOGICAL-MEMORY 三端模板（`lm-form-patient.html`、`lm-form-scored.html`、`lm-review.html` 及 `assets/lm-*.js/css`）。依据 `docs/week1/api.md`（T-012 统一约定）、`resources/scales/logical-memory-v1.json`、`docs/week1/field-dictionary-t010.csv` 与后端 `MmseController`／`MmseService`／`MmseFields` 核对。

## 一、结论

- 三端 API 模式的路由、方法、参数、请求体、响应映射、错误码与权限口径与统一接口一致。
- 字段 ID、类型、范围与规则版本与 `resources/scales/logical-memory-v1.json`（73 字段：TEXT 18、INTEGER 55，全部 `requiresAssess=true`／`allowUnable=true`）一致；`lm-data.js` 的 FIELDS 元数据直接由该配置生成，脚本校验全部字段 ID、故事单元 ID、主题单元 ID 与 TOTALS/FIELDS 对应无缺失。
- 复杂量表记录内容与配置一致：即时/延时各 25 个故事单元（`story_01..25.score`，INTEGER 0–1）＋故事小计（`story_total`，0–25）＋8 个主题单元（`theme_01..08.mark`，TEXT）＋主题小计（`theme_total`，0–25），另即时/延时实际复述（`spoken`，TEXT）与正式得分（`reported_score`，INTEGER 0–25）；全部字段通过 `changes` 写入（无 `SCORE/RATING/DERIVED` 类型，不走 `scoreChanges`），`occurrenceKey` 取 `GET /configuration`。

## 二、接口与载荷核对

| 项目 | 核对结果 |
|---|---|
| URL 参数 | `recordId`、`submissionId`、`patientId`、`assessedAt` 与 MMSE 原型一致；无 `recordId` 时为本地演示 |
| 接口 | `GET /api/scale-records/{recordId}`、`GET .../configuration`、`PATCH .../answers`、`POST .../submissions`、`GET .../submissions/{submissionId}`、`POST .../submissions/{submissionId}/review`；写前 `GET /api/auth/csrf` |
| TEXT（18 字段） | 去首尾空白、非空、≤2000 字符字符串；输入框 `maxlength=2000`；空白 → `UNANSWERED`／`value:null` |
| INTEGER（55 字段） | 配置范围内整数（故事单元 0–1，小计/正式得分 0–25）；数字输入钳制 `min/max`；非法值不提交 |
| 缺失态 | 所有字段 `allowUnable=true`；未填 `UNANSWERED`、无法完成 `UNABLE_TO_COMPLETE` 均 `value:null` |
| 权限 | 按详情 `effectiveActions`／`editableFieldIds` 控制（`requiresAssess` 字段需 ASSESS）；`APPROVE` 不带 `reason`，`RETURN` 去空白后 1–1000 字符 |
| 提交校验 | 配置无 `requiredOnSubmit`；**T-028 显示条件已落地**：追加 `logical_memory.{immediate,delayed}.administered` 两个控制项，`logical_memory.{immediate,delayed}.spoken` 各配 `when: {fieldId: <控制项>, value: true}`（配置共 73 + 2 = 75 字段）。演示模式的必填清单（患者 2 项、评分端 55 项）仅作原型提示，真实接口模式交后端并展示 422 `fieldErrors`；真实接口模式按控制项显隐实际复述并随 `changes` 发送布尔控制项（`tests/test-conditions.mjs` LOGICAL-MEMORY 6 项通过） |

## 三、复杂量表记录内容核对

- 故事正文与 SRC-01 p21 一致；25 个故事单元关键词及评分原则逐项与 p21/p22 表格对应；8 个主题单元标签、主题记录与字段字典一致。
- 正式得分只取延时故事单元（25 分）；即时与主题单元分开记录（主题单元不计入正式得分，主题小计折算口径待确认，按字段字典保留人工值）。
- 受教育年限节点取自 SRC-01 p22 页脚：≥16 年 ≤8 分、8–15 年 ≤4 分、≤7 年 ≤2 分（示例患者 12 年 → 异常 ≤4 分）。
- 争议项保留：故事正文结尾「看电视」与计分表/主题单元「看老电影」冲突，界面提示保留原话与人工分、暂缓自动判定（D13–D14）。

## 四、本轮界面调整

- **评分端主题单元**：每个主题单元只保留「医生评价」标签与「医生填空」输入框（使用配置字段 `logical_memory.<phase>.theme_XX.mark`，TEXT）；移除主题单元行的评分原则提示与「无法完成」勾选控件；主题单元得分（`theme_total`）字段保留以维持复杂量表记录/接口一致，仍可人工填写或留空。

## 五、验证

- 演示模式无头 Chrome 回归 36 项全部通过、无 JS 报错；统一接口 mock 回归 14 项全部通过、无 JS 报错。
- `node --check`：`lm-data.js`／`lm-api.js`／`lm-form.js`／`lm-review.js` 通过。
- 未连接真实 Spring Boot + MySQL 环境联调；QA 独立复验待执行。
