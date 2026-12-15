# T-012 统一接口约定

以 [核心数据设计](design.md)、[授权与交换草案](T-003-授权交换与环境核查.md)和[正式字段总表](field-dictionary.csv)为依据。BE1 决议和复核场景见 [T-012 评审记录](T-012-统一约定评审.md)。下列示例均使用虚构数据。

## 1. 通用约定

| 项目 | 一期约定 |
|---|---|
| 路径和时间 | 统一前缀 `/api`。业务日期为 `YYYY-MM-DD`，业务时刻使用带偏移的 ISO 8601，交换与指纹统一转 UTC。 |
| 标识 | 本地资源 ID 按不透明字符串传输，数据库主键可用 BIGINT。字段、量表、规则版本和来源标识沿用配置。客户端保留原始值，跨院来源键和本地资源 ID 分别存放。 |
| 成功响应 | 直接返回资源对象。列表返回 `{ "items": [], "total": 0, "page": 1, "size": 20 }`。新建评估、提交、复核等创建资源时返回 `201`。 |
| 分页 | 列表采用 `page` 从 1 开始、默认 1，`size` 默认 20、范围 1–100。筛选后按稳定顺序分页，排序值相同以资源 ID 决定顺序。超界参数返回 `400`。 |
| Session 与 CSRF | 使用服务端 Session，空闲 30 分钟失效。Session Cookie 为 HttpOnly、SameSite=Lax，HTTPS 部署启用 Secure。浏览器从 `GET /api/auth/csrf` 获取令牌，写操作带 `X-XSRF-TOKEN`。登录前获取令牌，成功登录后换 Session ID 并刷新令牌。退出及停用账号后使会话失效。 |
| 授权顺序 | 先检查登录，再检查目标可见性与允许的操作。资源归属从持久化数据取得。写请求在业务修改前校验 CSRF。过滤、条数、导出和读写均以真实授权范围为准。 |

| HTTP | 业务码 | 对接行为 |
|---|---|---|
| `400` | `INVALID_REQUEST` | 请求结构或分页参数错误。 |
| `401` | `AUTH_REQUIRED`、`SESSION_EXPIRED` | 页面保留尚未保存的输入，并提示重新登录。 |
| `403` | `FORBIDDEN`、`CSRF_INVALID` | 资源可见但操作或字段无权，或 CSRF 令牌无效。 |
| `404` | `NOT_FOUND` | 目标不存在或对当前账号不可见。 |
| `409` | `REVISION_CONFLICT`、`STATE_CONFLICT`、`CONFIGURATION_UNAVAILABLE`、`LOCAL_NO_CONFLICT` | 分别处理版本冲突、不可执行的状态或提交目标、配置缺失和本院编号重复。修订号冲突后读取最新记录再由操作者核对和处理。 |
| `422` | `VALIDATION_FAILED`、`PACKAGE_INVALID` | 包头或业务校验失败。量表字段通过 `fieldId + occurrenceKey` 定位，复核原因等请求参数用 `path` 定位。 |
| `500` | `INTERNAL_ERROR` | 返回通用提示和 `requestId`。事务回滚，页面保留本次输入。 |

错误响应包含 `code`、`message`。适用时提供 `fieldErrors`、`requestId`。整包错误与逐条导入错误见第 4 节。

## 2. 接口目录

| 方法与路径 | 请求和结果 |
|---|---|
| `POST /api/auth/login`、`POST /api/auth/logout`、`GET /api/auth/me`、`GET /api/auth/csrf` | 登录、退出、恢复当前身份、获取令牌。实现方 BE2。 |
| `GET/POST /api/patients`、`GET/PATCH /api/patients/{patientId}` | 患者列表和档案。明文读取仅限有权本院医务账号，按 T-003 留痕。实现方 BE2。 |
| `GET/POST /api/patients/{patientId}/assessments` | BE2 提供评估历史列表。BE1 创建评估，按选表和明确确认的复用字段一次生成评估、档案快照和量表记录。 |
| `GET /api/scale-records/{recordId}/configuration` | 按记录绑定的 `scaleVersion`、`ruleVersion` 返回授权范围内的字段、类型、条件及重复项约定。实现方 BE1。 |
| `GET /api/scale-records/{recordId}` | 返回授权范围内的答案与评分、记录状态、当前修订号及绑定版本。实现方 BE1。 |
| `PATCH /api/scale-records/{recordId}/answers` | 草稿及退回记录要求 EDIT 和字段授权，家属还须满足 T-012 固定白名单。专业施测、人工评分或证据关联要求医务账号获 ASSESS，字段角色「医务评定人员」用这一权限映射，J 诊断仅开放给获编辑授权的医生。请求传变动项及 `expectedRevision`。返回更新后的修订号、状态及受影响且可见的答案。实现方 BE1。 |
| `POST /api/scale-records/{recordId}/submissions` | 正式提交和重新提交均要求医务人员身份及 `SUBMIT` 权限。家属向可见记录发起该操作时返回 `403 FORBIDDEN`。请求传 `expectedRevision`，成功时创建快照并返回 `submissionId`、状态和修订号。实现方 BE1。 |
| `GET /api/scale-records/{recordId}/submissions/{submissionId}` | 按角色授权读取提交快照及复核结论。实现方 BE1。 |
| `POST /api/scale-records/{recordId}/submissions/{submissionId}/review` | 输入 `expectedRevision`、`decision`（`APPROVE` 或 `RETURN`）。仅有 REVIEW 授权的医生可操作当前待复核快照。退回时 reason 去除首尾空白后必填。返回复核 ID、状态和修订号。实现方 BE1。 |
| `GET /api/reports/records`、`GET /api/reports/stats` | 使用相同的医院、患者、评估日期、量表和状态筛选。列表分页，统计覆盖全部匹配记录。目录与后续实现分工见 T-003 和任务表。 |
| <code>POST /api/attachments</code>、<code>GET /api/attachments/{attachmentId}</code>、<code>GET /api/attachments/{attachmentId}/content</code> | 上传以 multipart 传目标记录与文件，写入限获授权的医务账号，按记录归属校验附件读取与关联。家属首版无附件操作权限。 |
| <code>GET /api/exchange/export</code>、<code>POST /api/exchange/imports</code> | 按授权导出 JSON/CSV 或导入 JSON，负责方 BE2。 |
| <code>GET /api/exchange/conflicts</code>、<code>POST /api/exchange/conflicts/{conflictId}/resolution</code> | DATA_MANAGER 在授权范围内处理冲突。输入 decision（KEEP_EXISTING 或 ACCEPT_INCOMING）、非空 reason。采纳量表内容须携带 expectedRevision，接受条件见第 4 节。 |

## 3. 保存、失效与提交示例

`rec-01` 为草稿，修订号为 4，`history.b12` 现为 2（有），补充项已有值。医务账号将 B12 改为 1（无），向 `PATCH /api/scale-records/rec-01/answers` 发送：

```json
{
  "expectedRevision": 4,
  "changes": [
    {"fieldId":"history.b12","occurrenceKey":"default","answerState":"ANSWERED","value":1}
  ]
}
```

`200` 响应：

```json
{
  "recordId": "rec-01",
  "status": "DRAFT",
  "revision": 5,
  "answers": [
    {"fieldId":"history.b12","occurrenceKey":"default","answerState":"ANSWERED","value":1},
    {"fieldId":"history.b12_1","occurrenceKey":"default","answerState":"NOT_APPLICABLE","value":null}
  ]
}
```

后续重新选 2 时，补充项回到 `UNANSWERED`。若仍缺补充内容，正式提交返回：

```json
{
  "code": "VALIDATION_FAILED",
  "message": "请填写当前适用的必填项",
  "fieldErrors": [
    {"fieldId":"history.b12_1","occurrenceKey":"default","code":"REQUIRED","message":"请补充说明"}
  ]
}
```

提交、退回、修订、再提交均使用最新修订号。重新提交生成新的 `submissionId`，历史快照按授权可回读。相同旧修订号的两次修改至多成功一次。提交和复核的请求及响应示例见 [核心数据设计](design.md#4-核心接口提纲)。

量表配置定义每个字段允许的状态和必填条件。符合字段约定的终止状态可以满足提交条件，例如 G1–G6 的 NOT_CHECKED；计分只读取规则需要的有效作答。缺失状态的 JSON 值保持 null。

## 4. 统计和交换

查询、统计和导出使用相同的医院、患者、量表、状态及评估日期过滤。<code>from</code>、<code>to</code> 为 Asia/Shanghai 的日历日期，均包含该日。服务端转换为起日零点（包含）至结束日次日零点（排除）。查询按评估时间降序，再按记录 ID 升序分页。

- **报告统计。** recordCount 是匹配量表记录总数。submittedCount 包含 `PENDING_REVIEW` 与 `APPROVED`，退回待改的记录计入分母。submittedRate 为 submittedCount / recordCount，结果用 0–1 小数，分母为零时为 null。字段缺失统计以适用的字段实例为分母，分别计入 UNANSWERED、NOT_CHECKED、UNABLE_TO_COMPLETE，排除 NOT_APPLICABLE。已作答的数值 0、空数组和原表主动 NA 属于有效值。
- **交换。** JSON 保留版本、来源身份、状态、类型及重复项。CSV 用于统计导出。源身份相同且规范化指纹相同为重复，内容不同为冲突。服务端先核对授权与包头，再逐条校验、写入或登记冲突。不合法的整包无 `batchId`，通过整包检查后返回 `201`、批次 ID 和逐条结果。
- **有效答案。** 交换复用 BE1 的字段、类型及适用性规则。`ANSWERED` 可以保存数值 0、A9.2 的 `[6]`、E 段的 `"NA"` 或 CDR 零项正确的 `[]`。非 `ANSWERED` 的 `value` 为 `null`。导出遵循 T-003 的字段白名单。
- **版本与批次。** 包格式采用现有 0.1-draft schema。校验 formatVersion、packageId、sourceHospital.code、dictionaryVersion、exportedAt 和 records。上传请求使用 multipart，带 JSON 文件和接收医院 targetHospitalId。本机配置须能解析包的 dictionaryVersion，并能按每条记录加载其 scaleCode、scaleVersion 和 ruleVersion。包头版本、结构不支持为整包 422 PACKAGE_INVALID。单条量表或规则版本未知、字段不合法和关联源记录缺失均为该条 ERROR。授权必须同时覆盖接收和来源医院。
- **导入与源状态。** 按源包 status 校验：源院待复核或通过的记录须满足提交完整性，源院草稿和退回可缺项。新接收的本地记录为 DRAFT、revision=0、origin=IMPORT，同时保存 sourceStatus 和已验证的源快照。本院提交和复核只从本地流程生成。报告与 CSV 使用本地 status，另列 sourceStatus 供追溯；来源 JSON 转出按来源医院分包，导入记录使用保留的源身份、源状态及已接收的源快照。
- **冲突采纳。** KEEP_EXISTING 仅写处理结论。ACCEPT_INCOMING 对量表仅允许目标为 DRAFT 或 RETURNED、绑定版本相同且修订号匹配，复用 BE1 校验与事务写入。成功后更新该源身份的基准指纹、记录来源和变更日志，保留原本地状态，revision 加一。待复核或已通过记录只可保留原记录并关闭冲突。对患者或评估的差异，一期保留原记录与待核内容，不原位采纳。相同冲突再次导入复用原冲突记录。
- **字段实例。** 普通值用 default，回合和矩阵由配置发行固定 occurrenceKey。成组多选使用单个稳定键和升序数组。矩阵每个独立作答用配置规定的行、列或回合键，重复键为 422。评分和答案使用各自的读写权限。
