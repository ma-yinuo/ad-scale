# T-002 · 核心数据与状态设计草案

**状态：T-012 BE1 已定稿，待 FE1 验收。** 本文覆盖 [REQ-003、REQ-004、REQ-006、REQ-007、REQ-009](requirements.md)。示例使用虚构标识和演示字段，实际题号、选项编码、条件和评分规则以核对后的字段字典为准。通用接口与权限口径见 [T-012 统一 API](api.md)，具体材料规则见[疑点台账](material-issues.md)。[任务与验收条件](next-steps.md#第-1-周--对齐材料流程和验证方式)

## 1. 数据关系

沿用 Vue 前端、Spring Boot 单体服务和 MySQL。普通表单和复杂量表组件从同一份版本化配置获取字段与规则，后端按记录绑定的版本校验。BE1 的 `assessments` 管理评估和复核，`scales` 提供配置，`records` 处理答案、评分、保存和回读。账号、患者及附件元信息由 BE2 的模块提供。[技术栈与环境约定](../技术栈与环境约定.md) · [后端模块分工](../../backend/README.md)

```mermaid
erDiagram
    HOSPITAL ||--o{ PATIENT : registers
    ACCOUNT ||--o{ ACCESS_GRANT : receives
    HOSPITAL ||--o{ ACCESS_GRANT : scopes
    PATIENT o|--o{ ACCESS_GRANT : optionally_scopes
    PATIENT ||--o{ ASSESSMENT : has
    HOSPITAL ||--o{ ASSESSMENT : owns
    ASSESSMENT ||--|{ SCALE_RECORD : contains
    SCALE ||--o{ SCALE_VERSION : has
    SCALE_VERSION ||--o{ SCALE_RECORD : defines
    SCALE_RECORD ||--o{ ANSWER : contains
    SCALE_RECORD ||--o{ SCORE : contains
    SCALE_RECORD ||--o{ SUBMISSION : has
    SUBMISSION ||--o| REVIEW : receives
    SCALE_RECORD ||--o{ CHANGE_LOG : has
    SCALE_RECORD ||--o{ RECORD_ATTACHMENT : links
    ATTACHMENT ||--o{ RECORD_ATTACHMENT : referenced_by
```

图中是逻辑实体。访问授权可限定到医院或再限定到具体患者、量表及操作，T-003 定义授权实体和存储字段。

| 对象 | 标识及保存内容 |
|---|---|
| 医院、患者 | `hospitalId`、`patientId` 是系统标识。患者本院编号在同院唯一，姓名用于展示和搜索。评估的本地归属医院由服务端根据患者与授权确定。跨院交换另保留来源医院、源患者编号、源评估及记录标识，按来源医院、记录类型和对应的源标识定位跨院记录。 |
| 评估、档案快照 | 每次创建生成独立的 `assessmentId`，关联患者、医院、评估时间及创建人。在创建时复制操作者明确确认可复用的档案字段，记录来源和采集时间。历史评估读取自身快照。认知测试中的日期等作答保持独立输入。 |
| 量表版本、量表记录 | `scaleCode` 是量表标识。每次选表生成 `recordId`，锁定 `scaleVersion` 和 `ruleVersion`。已发布版本保留可读取的题目、选项及规则定义，变更另发版本。历史版本无法加载时报告错误并保留数据。 |
| 当前答案、评分 | 答案以 `recordId + fieldId + occurrenceKey` 唯一定位，普通字段的 `occurrenceKey` 默认是 `default`，多轮或矩阵使用配置约定的键。分别保存原始值、缺失状态、适用性、信息提供者和实际录入账号。人工评分及计算结果独立于原始回答，记录分项、评分来源、操作者或规则版本。 |
| 提交、复核、变更 | `submissionId` 对应一次提交及其不可修改的内容快照。每次提交最多有一条复核结论，记录结果、复核人、时间和退回原因。变更日志记录关键字段前后值、状态变化、操作者与时间，用于查阅退回前内容及停用的旧答。 |
| 附件引用 | 量表记录按需引用附件及对应字段。BE2 管理文件和元信息，BE1 保存引用前核对附件归属及可引用权限。题图由量表版本的资源索引提供。 |

## 2. 状态与允许操作

以**单份量表记录**为提交、退回和复核单位。一份评估下各量表独立流转，评估页按当前账号可见的量表展示各状态计数。

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> DRAFT: 保存草稿
    DRAFT --> PENDING_REVIEW: 提交
    PENDING_REVIEW --> RETURNED: 带原因退回
    RETURNED --> RETURNED: 保存修订
    RETURNED --> PENDING_REVIEW: 重新提交
    PENDING_REVIEW --> APPROVED: 通过
```

| 状态 | 允许的操作 |
|---|---|
| `DRAFT` 草稿、`RETURNED` 已退回 | 有编辑权限的人按字段授权保存，允许缺项。有提交权限的人可提交，服务端检查当前适用的必填项。退回修订后再提交时创建新的 `submissionId`。 |
| `PENDING_REVIEW` 待复核 | 获授权的医务人员对当前提交快照通过或带原因退回。 |
| `APPROVED` 已通过 | 通过授权入口查看本次结果及历史。 |

所有读取按授权范围返回。服务端从会话识别账号，结合记录的真实归属校验医院、患者、操作和字段权限。家属按授权读取记录，并在 `DRAFT` 或 `RETURNED` 状态下填写和修订获授权的字段。正式提交和重新提交由有 `SUBMIT` 授权的医务人员执行。专业评分和复核保留给具备相应权限的医务人员。审批和退回必须指向当前待复核的提交。

## 3. 保存、提交与失败处理

1. **加载记录并校验权限。** Controller 解析请求，调用 BE2 的统一授权能力，用记录归属定位患者和医院。Service 检查状态、记录修订号 `revision` 和绑定配置。修改请求携带 Session Cookie 和约定的 CSRF 令牌。
2. **合并本次改动并重新计算适用条件。** 草稿接口以 `changes` 传入原答和施测记录变更，以 `scoreChanges` 传入人工评分变更，未传字段保留原值。服务端用合并后的答案判断追问条件。条件关闭时，原追问值退出当前有效答案、统计、计分和导出，并写入变更日志。依赖该追问的旧评分结果同步退出有效数据，按已确认规则重算或交由有权限的人员重新评定。重新开启时追问以未填显示，历史值仍可追溯。若请求同时提交关闭条件和该追问的新值，整次保存报字段错误。
3. **检查类型、范围和缺失状态。** 有效值用 `ANSWERED` 表示，实际 `0` 保留数值。未填用 `UNANSWERED`、未查用 `NOT_CHECKED`、无法完成用 `UNABLE_TO_COMPLETE`，这些状态的值为 `null`。条件不适用时由服务端标为 `NOT_APPLICABLE`，字段是否允许主动选择不适用由配置决定。明确清空时发送 `UNANSWERED` 与 `null`。草稿允许不完整，提交时逐项检查当前适用的必填字段是否达到配置允许的完成条件。
4. **在一个事务内落库。** 每次成功的写操作都在事务中用目标 `recordId`、允许的状态和请求中的 `expectedRevision` 做条件更新，递增 `revision`。保存时在同一事务写入答案、人工评分、适用结果及变更日志。提交时写入当前答案和评分的快照、状态及日志。复核时写结论、状态及日志。任何一步失败均回滚。两个请求若使用同一旧修订号，只允许一个成功，重复点击或过期请求返回冲突。
5. **提交后返回结果。** 保存成功返回最新 `revision` 和状态。字段错误返回字段 ID、重复项键和原因。页面保留暂未保存的输入，版本冲突时提示重新读取并核对。创建评估也在一个事务内写入评估、档案快照与所选量表记录。

后端实现入口建议从 `assessments` 的创建评估、`scales` 的指定版本加载和 `records` 的保存回读开始，再接入提交与复核。数据交换模块复用核心记录的版本、适用性、值校验与保存逻辑，交换授权及去重由 BE2 的入口处理。

## 4. 核心接口提纲

统一使用 `/api`。示例 JSON 展示核心业务字段。通用响应、时区、会话和 CSRF 见 [T-012 统一接口](api.md#1-通用约定)。

| 操作 | 方法及路径 | 权限、输入与输出 |
|---|---|---|
| 创建评估 | `POST /api/patients/{patientId}/assessments` | 有建评估权限的医务人员。输入评估时间、已确认复用字段和所选量表版本。返回 `201`、`assessmentId` 和各 `recordId`。 |
| 获取记录配置 | `GET /api/scale-records/{recordId}/configuration` | 有记录读取权限。按记录绑定版本返回量表、规则版本及可见字段定义。历史版本缺失时返回 `409 CONFIGURATION_UNAVAILABLE`。 |
| 读取量表记录 | `GET /api/scale-records/{recordId}` | 有记录读取权限。返回状态、修订号、绑定版本、授权范围内的答案，以及当前账号的 effectiveActions 与 editableFieldIds。字段和操作的判定见 [统一接口 §3.1](api.md#31-记录操作权限与字段可编辑性)。当前视图中，停用旧答仅呈现不适用状态。 |
| 保存草稿或修订 | `PATCH /api/scale-records/{recordId}/answers` | 按适用的记录和字段权限校验。输入 `expectedRevision` 及 `changes`、`scoreChanges` 中至少一项变更。响应通过 `answers` 和 `scores` 分别返回受影响的可见实例。见 [MMSE 示例](api.md#32-mmse-人工评分写入与回读)。 |
| 提交或重新提交 | `POST /api/scale-records/{recordId}/submissions` | 有提交权限。输入 `expectedRevision`，对已保存内容校验后返回 `201`、`submissionId`、新状态与修订号。 |
| 读取提交快照 | `GET /api/scale-records/{recordId}/submissions/{submissionId}` | 有相应复核或历史查看权限。返回该提交时的答案和评分、提交时间及已有复核结论，按账号与字段权限裁剪。 |
| 复核 | `POST /api/scale-records/{recordId}/submissions/{submissionId}/review` | 有复核权限的医务人员。输入 `expectedRevision`、`decision`（`APPROVE` 或 `RETURN`）及退回时必填的 `reason`，返回 `201`、`reviewId`、新状态与修订号。 |

**创建评估示例。** 医务人员为虚构患者 `pat-01` 建立评估，明确确认复用出生日期。示例选用 MEDICAL-HISTORY，字段标识使用正式字段总表。

`POST /api/patients/pat-01/assessments` 请求：

```json
{
  "assessedAt": "2026-12-02T09:00:00+08:00",
  "confirmedProfileFields": ["birthDate"],
  "scales": [{"scaleCode": "MEDICAL-HISTORY", "scaleVersion": "1"}]
}
```

`201 Created` 响应：

```json
{
  "assessmentId": "asmt-01",
  "records": [
    {"recordId": "rec-01", "scaleCode": "MEDICAL-HISTORY", "scaleVersion": "1",
     "ruleVersion": "ad-course-main-records-v1", "status": "DRAFT", "revision": 0}
  ]
}
```

**关闭追问示例。** 已保存的记录 `rec-01` 修订号为 1，原追问有值。关闭条件后，当前结果呈现不适用，原值可从变更日志查阅。

`PATCH /api/scale-records/rec-01/answers` 请求：

```json
{
  "expectedRevision": 1,
  "changes": [{"fieldId": "history.b12", "occurrenceKey": "default",
               "answerState": "ANSWERED", "value": 1}]
}
```

`200 OK` 响应节选：

```json
{
  "recordId": "rec-01",
  "status": "DRAFT",
  "revision": 2,
  "answers": [{"fieldId": "history.b12", "occurrenceKey": "default",
               "answerState": "ANSWERED", "value": 1},
              {"fieldId": "history.b12_1", "occurrenceKey": "default",
               "answerState": "NOT_APPLICABLE", "value": null}]
}
```

**提交与退回示例。** 假设当前适用的必填项已齐全。向 `POST /api/scale-records/rec-01/submissions` 发送 `{ "expectedRevision": 2 }`，服务端返回 `201 Created` 与以下内容。

```json
{"submissionId": "sub-01", "status": "PENDING_REVIEW", "revision": 3}
```

复核人员读取这份提交快照后，向 `POST /api/scale-records/rec-01/submissions/sub-01/review` 发送退回请求。

```json
{"expectedRevision": 3, "decision": "RETURN", "reason": "请核对病史来源"}
```

`201 Created` 响应：

```json
{"reviewId": "rev-01", "submissionId": "sub-01", "status": "RETURNED", "revision": 4}
```

| HTTP 状态 | 典型情况 |
|---|---|
| `400` | 请求结构无法解析。 |
| `401`、`403`、`404` | 会话缺失或失效返回 `401`。CSRF 检查失败，或资源可见但无操作权限时返回 `403`。目标不存在或对当前账号不可见时统一返回 `404`。 |
| `409` | `REVISION_CONFLICT` 表示修订号过期。修订号匹配但状态或提交对象不符时返回 `STATE_CONFLICT`。绑定版本无法加载时返回 `CONFIGURATION_UNAVAILABLE`。 |
| `422` | `VALIDATION_FAILED`，例如字段越界或提交缺少适用必填项。 |
| `500` | 非预期写入错误，事务回滚，响应提供通用失败信息及供排查的请求标识。 |

例如重新选 B12 为 2 后尚未填写适用的补充项，提交时接口返回 `422`，原状态和修订号维持：

```json
{
  "code": "VALIDATION_FAILED",
  "fieldErrors": [
    {"fieldId": "history.b12_1", "occurrenceKey": "default",
     "code": "REQUIRED", "message": "请补充说明"}
  ]
}
```

## 5. 评审时按这三个场景走查

| 场景 | 预期行为 |
|---|---|
| **同一患者两次评估**（REQ-003、REQ-004） | 两次评估分别得到 `asmt-01`、`asmt-02`，即便选同一个版本也各有独立量表记录和答案。建第二次评估前修改患者档案，第一次仍读取原快照。若后来发布版本 2，再创建的评估可选版本 2，已有记录仍按版本 1 回读。 |
| **停用已答追问**（REQ-006、REQ-007） | 前置项由有改为无后，回读显示追问不适用，原值仅留在历史。若其他适用项仍未填，草稿保存成功，提交返回字段级错误。非法值导致写入失败时，重进仍读到上一份成功保存的答案。 |
| **退回后修订并重新提交**（REQ-009） | 从 `DRAFT` 提交到 `PENDING_REVIEW`，复核后带原因进入 `RETURNED`。修订草稿保留退回状态，再提交生成 `sub-02`，复核通过后进入 `APPROVED`。仍可回看 `sub-01` 的退回结论和当时内容。重复复核请求返回冲突，原结论保持唯一。 |

量表级状态、评估汇总、字段权限与并发冲突按下节和 T-012 约定实施。T-013 使用已确认的代表字段验证真实保存与回读，运行结果另行记录。

## 6. T-012 实施约定

本节把 T-002 的实体、状态图和事务边界与 T-003 授权、T-011 字段总表对齐。[统一接口](api.md)约定请求、错误、分页与交换格式。[评审记录](T-012-统一约定评审.md)收录字段权限清单和验收场景。

- **状态与快照。** 继续以单份量表记录作为提交快照的归属。评估详情汇总当前账号可见记录的状态，查询和统计按量表记录计数，汇总函数复用授权及筛选结果。
- **授权。** 读写和状态改变共用 BE2 的 `ACCESS_GRANT`。获 `EDIT` 权限的家属可保存草稿或修订，且服务端逐字段检查授权。正式提交和重新提交要求医务人员身份及 `SUBMIT` 权限，复核要求 `REVIEW` 权限。信息提供者、当前操作账号和提交账号从各自的来源记录。人工评分及专业证据要求医务账号具备 ASSESS，J 诊断只开放给获编辑授权的医生。具有 REVIEW 的医生复核。
- **有效数据。** 查询、统计和交换读取同一份有效状态，停用旧答及旧评分退出有效数据。多级条件从根到叶判定，零值、已答空数组、主动 NA 和各类缺失按版本化字典落地。
- **版本。** 本地 API 使用记录绑定的量表版本和规则版本。来源医院、源记录标识和导入包版本另存，保持跨院追溯能力。新导入量表以本地草稿和修订号 0 入库，保留源快照及源状态。本地复核按状态图独立办理。采纳冲突仅修改满足修订与版本条件的草稿或退回记录，按来件快照替换可交换答案，同时保留原提交快照。
