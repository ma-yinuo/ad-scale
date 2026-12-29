# T-028 CDR 原型接口与复杂量表记录核对说明

2026-12-30 · 范围：`prototypes/week1/T-005-复杂记录与复核原型/` 下 CDR（临床痴呆评定量表）三端模板（`cdr-form-patient.html`、`cdr-form-scored.html`、`cdr-review.html` 及 `assets/cdr-*.js/css`）。依据 `docs/week1/api.md`（T-012 统一约定，§3.8 复杂临床量表 CDR）、`resources/scales/cdr-v1.json`、`docs/week1/field-dictionary-cdr-adas.csv`、`docs/week1/field-dictionary-cdr-adas-notes.md` 与后端 `ScaleRules.deriveCdr`／`Batch5RulesTest`／`tests/tools/check_t017_mysql.py` 的 CDR 场景核对。

## 一、结论

- 三端 API 模式的路由、方法、参数、请求体、响应映射、错误码与权限口径与统一接口一致。
- 字段 ID、类型、选项、遍次与规则版本与 `resources/scales/cdr-v1.json`（CDR v1 / `ad-course-cdr-v1`，35 字段：TEXT 6／CHOICE 27／CHOICES 1／DERIVED 1；`/configuration` 展开为 37 项）一致；`cdr-data.js` 的字段元数据由该配置生成，选项按键值数值升序排列（避免 JS 对象整数键提前导致 0/0.5/1 顺序错乱）。
- 配置未开放 `allowUnable`，CDR 字段 answerStates 为 `ANSWERED`／`UNANSWERED`，故原型不提供「无法完成」态；零项正确用 `ANSWERED` + `[]` 与未施测 `UNANSWERED` + `null` 区分（MAT-T011-03）。

## 二、三端分工（2026-12-30 调整后）

- **患者端（`cdr-form-patient.html`，访谈记录页）**：**知情者与受试者两类问题都在本页**，并以角色标签（「知情者」/「受试者」）、两部分标题、分区配色与独立的进度/章节链接明确区分：
  - **第一部分 知情者访谈（知情者：家属／照护者）**：原表第 1–4 页 6 段共 55 题（记忆第 1–15 题含 9/12/13/14/15 开放式；定向第 1–8 题；判断与解决问题第 1–6 题；社会活动第 1–12 题及信息是否足够；家务与爱好第 1a–5 题及信息是否足够；个人生活自理 4 项 × 0–3）逐题单选/填写，按 `composeInformantRecord` 自动汇总为对应的 6 段 TEXT 记录（`cdr.inf.*_record`，≤1000 字；可人工修改，人工修改后逐题作答不再覆盖，可用「按所选答案重新生成记录」恢复；括号内补充说明如第 4 题具体原因、第 10 题原因一并写入记录）。
  - **第二部分 受试者访谈（受试者：本人）**：记忆（2a/2b 复述、第 3 题姓名地址最多三遍即时复述、第 10 题延迟回忆）、定向 8 题、判断和解决问题 9 题——只记录受试者原始回答（原话，23 个输入位对应 20 项必填 + 第 3 题 3 遍），不显示编码与评分。原始回答为本地记录（`localStorage` 键 `cdr-t005-subject-raw-v1`，本地演示同时写入共享快照 `subjectRaw`），不属于配置字段。
  - 患者端本地进度/必填 26 项 = 6 段知情者记录 + 20 项受试者必填原始回答；经统一接口 `changes` 写入的字段为知情者 6 段 TEXT（`cdr.inf.*`，EDIT 级）；受试者原始回答不写入接口。患者端提交（本地演示）只把两类作答同步到共享记录，不改写记录状态（对齐 STT 患者端约定）。
- **评分端（`cdr-form-scored.html`，只做判定）**：
  - 一、知情者访谈记录：6 段只读展示（患者端同步），可展开原表题目对照，作为六域评分（根据知情者回答进行病情判断）的依据；
  - 二、受试者访谈判定（医生判断问题是否正确）：逐题显示「受试者回答（患者端原始记录）」＋「医生判定」编码（`cdr.subj.*`，EDIT 级，经 `changes` 写入）；2a/2b 0/0.5/1；定向 8 题、计算 3 题 1 正确／2 不正确；相似性/区别/判断按原表编码（0/1/2；自知力 1/2/3；“河流……运河”仅 0/2）；第 3 题按 `trial-1`／`trial-2`／`trial-3` 独立勾选正确成分（已施测/未施测，零项正确 `ANSWERED []`）；第 10 题延迟回忆同理；
  - 三、六域评分（0/0.5/1/2/3，附 p8 记分表各分值描述；每个域可展开对应知情者访谈记录参考；requiresAssess）；四、CDR 整体评分（附 p7 五条原则，保留人工判定，不实现自动算法，MAT-T011-02）；五、CDR-SB（六域得分算术和 0–18 步长 0.5，DERIVED 只读）；
  - 演示账号 `zhang`（READ/EDIT/ASSESS/SUBMIT）、`staff_mmse`（READ/EDIT，无 ASSESS：受试者访谈判定可填，六域与整体只读，提供「模拟绕过前端写入 cdr.global（应 403）」）、`li`（404）。
- **复核端（`cdr-review.html`）**：仿 `mmse-review.html` 复核报告；点击项目弹窗同时显示医生判定与患者端原始回答（`受试者回答（患者端原始记录）`，来自共享快照 `subjectRaw` 或本地 `cdr-t005-subject-raw-v1`；接口模式下若不同浏览器无原始回答则显示「未记录」）。

## 三、接口与载荷核对

| 项目 | 核对结果 |
|---|---|
| URL 参数 | `recordId`、`submissionId`、`patientId`、`assessedAt` 与 MES／LM 原型一致；无 `recordId` 时为本地演示 |
| 接口 | `GET /api/scale-records/{recordId}`、`GET .../configuration`、`PATCH .../answers`、`POST .../submissions`、`GET .../submissions/{submissionId}`、`POST .../submissions/{submissionId}/review`；写前 `GET /api/auth/csrf` |
| 写入分组 | 34 个非派生字段均为 TEXT／CHOICE／CHOICES（非 SCORE/RATING），统一经 `changes` 写入：患者端写 `cdr.inf.*`（6 TEXT，EDIT）；评分端写 `cdr.subj.*`（20 必填 + 第 3 题遍次，EDIT）与六域、`cdr.global`（requiresAssess，需 ASSESS）；`cdr.sb` 为 DERIVED，客户端不写，服务端生成并在 `scores` 回读 |
| TEXT（6 字段） | 去首尾空白、非空、≤1000 字符；输入框 `maxlength=1000` 并在输入时截断；逐题汇总后再截断至 1000；空白 → `UNANSWERED`／`value:null` |
| CHOICE（27 字段） | 值为配置选项编码（`0`／`0.5`／`1`／`2`／`3`、`1`／`2`、`1`／`2`／`3`）；“河流……运河”仅 `0`／`2` 两档（MAT-T011-04 疑点 2，不补造 1） |
| CHOICES（1 字段） | `cdr.subj.name_address_repeat` 按 `trial-1`／`trial-2`／`trial-3` 独立 `occurrenceKey`；值按数值升序、去重后提交为整数数组；`allowEmpty` → `ANSWERED []`；未施测遍次不提交（`UNANSWERED null`）。`cdr.subj.name_address_recall` 为 `default`，零项正确同样 `ANSWERED []` |
| 权限 | 按详情 `effectiveActions`／`editableFieldIds` 控制；六域与 `cdr.global` 需 ASSESS（无 ASSESS 的账号 `editableFieldIds` 不含这些字段；绕过前端写入返回 403 FORBIDDEN）；`APPROVE` 不带 `reason`，`RETURN` 去空白后 1–1000 字符 |
| 提交校验 | 配置必填 33 项（26 原答 + 6 域 + 整体）；本地演示必填清单（患者端 26 项 = 6 知情者记录 + 20 受试者原始回答；评分端 33 项）仅作原型提示，真实接口模式交后端并展示 422 `fieldErrors` |

## 四、复杂量表记录内容核对

- 知情者访谈 6 段（第 1–4 页）：记忆第 1–15 题、定向第 1–8 题、判断与解决问题第 1–6 题、社会活动第 1–12 题、家务与爱好第 1a–5 题、个人生活自理 4 项 × 0–3 表；患者端逐题作答界面使用与 PDF 相同的题目与选项（共 122 个单选 + 16 个自理单选 + 若干开放文本/补充输入），汇总格式如 `1.是；1a.是；2.有时；10.1953年5月12日`、`穿衣：1.有时系错扣子等；……`；记录字段为单段 TEXT。
- 受试者访谈 21 字段（第 4–6 页）：记忆（2a/2b 复述正确程度 0/0.5/1；第 3 题三遍姓名地址即时复述；第 10 题延迟回忆）、定向 8 题（1 正确／2 不正确）、判断和解决问题 9 题（相似性 0/1/2、区别 0/1/2 与河流 0/2、计算 1/2、判断 0/1/2 与自知力 1/2/3）。
- 六域评分（第 8 页记分表）：记忆（M）／定向力／判断与解决问题的能力／社会事务／家务与业余爱好／个人自理能力，各 0/0.5/1/2/3，附各分值原始描述文字；域分为评定者综合判断，不是求和（个人自理 4 项原始分为 0–3 整数，域分取值规则为 T-011 疑点 6）。
- 整体评分（第 7 页）：五条原则全文呈现（M 为主要项目、M=0.5 时整体只能 0.5 或 1、CDR=M 的五种情形、CDR≠M 的四种情形、就近联合原则）；原型只保存人工判定值，不实现自动算法（MAT-T011-02）；“CDR 补充部分”不计入总分、不建字段。
- CDR-SB：六域得分算术和（0–18，步长 0.5）；本地演示按六域实时计算且六域齐全才生成，接口模式回读服务端 `scores` 中的 `cdr.sb`；与整体评分互不换算（MAT-T011-02）。
- 演示快照（复核端）：知情者 6 段记录；第 3 题 `trial-1` 零项正确 `[]`、`trial-2` `[1,2]`、`trial-3` 未施测；延迟回忆 `[]`；六域 0.5／0／0.5／0／0.5／0 → CDR-SB 1.5；整体评分 0.5 可疑痴呆。与 `field-dictionary-cdr-adas-notes.md` 的 MAT-T011-03 示例、`Batch5RulesTest` 与 `check_t017_mysql.py` 的 CDR 场景一致。

## 五、验证

- 演示模式无头 Chrome（Node 26 WebSocket + CDP）回归 73 项全部通过、无 JS 报错：患者端角色区分（角色横幅 2 张 + 6 段知情者区块带「知情者」标签 + 3 段受试者区块带「受试者」标签）、55 道知情者题与 122 个单选/16 个自理单选/23 个受试者原始回答输入位；逐题作答自动汇总（记忆 `1.是；1a.是；2.有时…`、定向、自理的精确字符串）、人工修改不被后续选择覆盖、重新生成记录；患者端必填 26 项进度与提交（共享快照只含 6 段知情者 TEXT + `subjectRaw`，不改写状态）；评分端知情者记录只读（无 textarea）、受审判定 20 项 + 第 3 题三遍（`ANSWERED []`、`[1,2]`、未施测不写入）+ 延迟回忆 `[]`、显示患者端原始回答、CDR-SB 1.5/18、整体 0.5 可疑痴呆、staff_mmse 受审判定可编辑/六域只读/绕过 403、li 404；复核端 8 行维度表、弹窗同时显示医生判定与患者端原始回答（记忆/定向）、通过清单门控、空白退回 422、带原因退回去空白、状态 RETURNED、重置演示。
- 统一接口 mock 模式回归 51 项全部通过、无 JS 报错：患者端 API 模式 PATCH 仅提交 6 段 `cdr.inf.*`（含自动汇总文本、不含 `cdr.subj.*` 与 `cdr.sb`），受试者原始回答仅本地；评分端 API 模式只读展示服务端知情者记录与本地原始回答，PATCH 提交 `cdr.subj.*`（`trial-1 ANSWERED []`、`trial-2 [1,2]` 整数升序、`recall ANSWERED []`、不含未改动知情者与 `cdr.sb`）与六域/整体，服务端派生 `cdr.sb=1.5` 回读；提交 `expectedRevision` 与 revision 递增；复核退回（原因去首尾空白、`expectedRevision`、RETURNED）；退回后评分端重新修改（SB 回读 2 / 18）并提交 `sub-002`；复核端 sub-002 表显示 1 轻度痴呆／2 / 18；复核弹窗显示患者端原始回答与医生判定。
- `node --check`：`cdr-data.js`／`cdr-api.js`／`cdr-form.js`／`cdr-review.js` 通过。
- 已知差异（原型演示保留）：受试者原始回答（患者端原话）为本地记录（非配置字段，无对应接口字段），仅同一浏览器/共享快照可见；跨设备接口模式下评分端无法读取原始回答，仍可依据下发的 `cdr.subj.*` 判定字段工作。未连接真实 Spring Boot + MySQL 环境联调；QA 独立复验待执行。
