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
| `403` | `FORBIDDEN`、`CSRF_INVALID`、`IMPORT_SCOPE_DENIED` | 资源可见但操作或字段无权、CSRF 令牌无效，或接收或来源医院超出导入授权。 |
| `404` | `NOT_FOUND` | 目标不存在或对当前账号不可见。 |
| `409` | `REVISION_CONFLICT`、`STATE_CONFLICT`、`CONFIGURATION_UNAVAILABLE`、`LOCAL_NO_CONFLICT` | 分别处理版本冲突、不可执行的状态或提交目标、配置缺失和本院编号重复。修订号冲突后读取最新记录再由操作者核对和处理。 |
| `422` | `VALIDATION_FAILED`、`PACKAGE_INVALID` | 包头或业务校验失败。量表字段通过 `fieldId + occurrenceKey` 定位，复核原因等请求参数用 `path` 定位。 |
| `500` | `INTERNAL_ERROR` | 返回通用提示和 `requestId`。事务回滚，页面保留本次输入。 |

错误响应包含 `code`、`message`。适用时提供 `fieldErrors`、`requestId`。整包错误与逐条导入错误见第 4 节。

## 2. 接口目录

| 方法与路径 | 请求和结果 |
|---|---|
| `POST /api/auth/login`、`POST /api/auth/logout`、`GET /api/auth/me`、`GET /api/auth/csrf` | 登录、退出、恢复当前身份、获取令牌。实现方 BE2。 |
| `GET/POST /api/admin/hospitals`、`GET/POST/PATCH /api/admin/accounts` | 医院及账号管理，仅开放给 `SYS_ADMIN`。 |
| `GET/POST /api/access-grants`、`POST /api/access-grants/{grantId}/revoke` | 管理授权。`SYS_ADMIN` 管理授权，`STAFF`、`DOCTOR` 限本院患者的家属授权。 |
| `GET/POST /api/patients`、`GET/PATCH /api/patients/{patientId}` | 患者列表与档案默认脱敏。实现方 BE2。 |
| `GET /api/patients/{patientId}?reveal=true` | 仅有权限的本院医务账号读取档案明文，按 T-003 留存访问日志。 |
| `GET/POST /api/patients/{patientId}/assessments` | BE2 提供评估历史列表。BE1 创建评估，按选表和明确确认的复用字段一次生成评估、档案快照和量表记录。 |
| `GET /api/scale-records/{recordId}/configuration` | 按记录绑定的 `scaleVersion`、`ruleVersion` 返回授权范围内的字段、类型、条件及重复项约定。实现方 BE1。 |
| `GET /api/scale-records/{recordId}` | 返回授权范围内的答案与评分、记录状态、当前修订号及绑定版本，以及 `effectiveActions` 和 `editableFieldIds`。计算规则见第 3.1 节。实现方 BE1。 |
| `PATCH /api/scale-records/{recordId}/answers` | 在草稿及退回状态下按第 3.1 节逐字段检查普通编辑或专业施测授权，家属还须命中固定白名单。原答通过 `changes` 写入，人工评分通过 `scoreChanges` 写入，共用 `expectedRevision`。返回状态、最新修订号和受影响且可见的 `answers`、`scores`。见第 3.2 节。实现方 BE1。 |
| `POST /api/scale-records/{recordId}/submissions` | 正式提交和重新提交均要求医务人员身份及 `SUBMIT` 权限。家属向可见记录发起该操作时返回 `403 FORBIDDEN`。请求传 `expectedRevision`，成功时创建快照并返回 `submissionId`、状态和修订号。实现方 BE1。 |
| `GET /api/scale-records/{recordId}/submissions/{submissionId}` | 按角色授权读取提交快照及复核结论。实现方 BE1。 |
| `POST /api/scale-records/{recordId}/submissions/{submissionId}/review` | 输入 `expectedRevision`、`decision`（`APPROVE` 或 `RETURN`）。仅有 REVIEW 授权的医生可操作当前待复核快照。退回时 reason 去除首尾空白后必填。返回复核 ID、状态和修订号。实现方 BE1。 |
| `GET /api/reports/records`、`GET /api/reports/stats` | T-025 提供历史列表和基础统计，按医院、患者、评估日期、量表和状态筛选。列表分页，统计覆盖全部匹配记录。 |
| <code>POST /api/attachments</code>、<code>GET /api/attachments/{attachmentId}</code>、<code>GET /api/attachments/{attachmentId}/content</code> | 上传以 multipart 传目标记录与文件，接收 PNG/JPEG 图片与 audio/* 录音，写入限获授权的医务账号，按记录归属校验附件读取与关联。家属首版无附件操作权限。 |
| <code>GET /api/scale-records/{recordId}/attachments</code>、<code>GET /api/scale-records/{recordId}/attachments/unreferenced</code>、<code>DELETE /api/scale-records/{recordId}/attachments/{attachmentId}</code> | 有整份量表读取权限的医务人员可列出记录全部附件；有整份量表施测权限的医务人员可在草稿或已退回答卷中查询、撤回从未引用的上传。 |
| <code>POST /api/scale-records/{recordId}/speech/transcribe</code> | T-024 扩展提供带会话、CSRF、记录权限的语音转写代理；返回文本，不落库。见第 3.9 节。 |
| <code>POST /speech/transcribe?item=11</code> | PR #57 的 MMSE 即时转写，路径不带 /api 前缀，不读取或保存答卷。 |
| <code>GET /api/speech/tts</code>、<code>GET /api/speech/manifest</code>、<code>GET /api/speech/health</code> | 同源语音播报、预生成题目清单和引擎状态，见第 3.9 节。 |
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

### 3.1 记录操作权限与字段可编辑性

`GET /api/scale-records/{recordId}` 总是返回 `effectiveActions` 和 `editableFieldIds`，连同记录状态和修订号反映当前账号的权限。`GET /api/scale-records/{recordId}/configuration` 提供可见字段的定义、条件和遍次键。前端按 `editableFieldIds` 控制输入框，按 `effectiveActions` 中的 `SUBMIT`、`REVIEW` 控制对应按钮。保存、提交或复核后重新读取详情，刷新状态与权限定界。服务端在每次写入时独立复核授权、状态和合并答案后的适用条件。

| 记录操作 | 返回条件 |
|---|---|
| `READ` | 记录对当前账号可见。 |
| `EDIT` | 有记录编辑授权，状态为 `DRAFT` 或 `RETURNED`。 |
| `ASSESS` | 医务账号有专业施测或评定授权，状态为 `DRAFT` 或 `RETURNED`。 |
| `SUBMIT` | 医务账号有提交授权，状态为 `DRAFT` 或 `RETURNED`。缺少必填项时仍返回该操作，实际提交以 `422 VALIDATION_FAILED` 定位缺项。 |
| `REVIEW` | 医生有复核授权，状态为 `PENDING_REVIEW`。 |

`editableFieldIds` 是当前至少有一个可写实例的适用字段 ID 集合。普通字段校验 `EDIT` 和字段授权，家属另须符合固定白名单。专业施测与人工评分走 `ASSESS` 和字段授权，可独立于 `EDIT`。标为「医生」的字段要求 `DOCTOR` 及 `EDIT` 授权。系统只读字段、派生分和条件停用字段均排除。没有 `EDIT` 或 `ASSESS` 时返回空数组。编辑已授权前置项后，前端重新计算待填输入的显隐，涉及新启用字段时先保存前置项，再读取详情取得后续可写字段。附件上传、读取、关联走附件及记录写接口各自的授权。

下列三份是同一份草稿 `rec-dem-01` 的详情响应节选。示例用 `DEMOGRAPHICS` 作 `scaleCode`，对应 T-018 的绑定配置。当前 `demographics.a7=1`，补充项 `demographics.a7_other` 不适用。

**家属仅有职业字段编辑授权。** 直接调用该记录的提交接口返回 `403 FORBIDDEN`。

```json
{
  "recordId": "rec-dem-01",
  "scaleCode": "DEMOGRAPHICS",
  "scaleVersion": "1",
  "ruleVersion": "ad-course-main-records-v1",
  "status": "DRAFT",
  "revision": 4,
  "effectiveActions": [
    "READ",
    "EDIT"
  ],
  "editableFieldIds": [
    "demographics.a7"
  ]
}
```

**持有提交授权的医务账号。**

```json
{
  "recordId": "rec-dem-01",
  "scaleCode": "DEMOGRAPHICS",
  "scaleVersion": "1",
  "ruleVersion": "ad-course-main-records-v1",
  "status": "DRAFT",
  "revision": 4,
  "effectiveActions": [
    "READ",
    "EDIT",
    "SUBMIT"
  ],
  "editableFieldIds": [
    "demographics.a1",
    "demographics.a10",
    "demographics.a2",
    "demographics.a3",
    "demographics.a4",
    "demographics.a5",
    "demographics.a6",
    "demographics.a7",
    "demographics.a7_1",
    "demographics.a8",
    "demographics.a9_1",
    "demographics.a9_2",
    "demographics.a9_3",
    "demographics.a9_4",
    "demographics.a9_5",
    "demographics.wechat",
    "demographics.phone_1",
    "demographics.phone_2"
  ]
}
```

**仅持有字段编辑授权的医务账号。** 可保存上述字段，页面隐藏提交按钮。若直接调用提交接口，返回 `403 FORBIDDEN`。

```json
{
  "recordId": "rec-dem-01",
  "scaleCode": "DEMOGRAPHICS",
  "scaleVersion": "1",
  "ruleVersion": "ad-course-main-records-v1",
  "status": "DRAFT",
  "revision": 4,
  "effectiveActions": [
    "READ",
    "EDIT"
  ],
  "editableFieldIds": [
    "demographics.a1",
    "demographics.a10",
    "demographics.a2",
    "demographics.a3",
    "demographics.a4",
    "demographics.a5",
    "demographics.a6",
    "demographics.a7",
    "demographics.a7_1",
    "demographics.a8",
    "demographics.a9_1",
    "demographics.a9_2",
    "demographics.a9_3",
    "demographics.a9_4",
    "demographics.a9_5",
    "demographics.wechat",
    "demographics.phone_1",
    "demographics.phone_2"
  ]
}
```

**只有专业评定授权的医务账号。** 该账号在示例 MMSE 草稿只获首项人工评分授权，原答字段未获施测授权。

```json
{
  "recordId": "rec-mmse-01",
  "scaleCode": "MMSE",
  "scaleVersion": "1",
  "ruleVersion": "ad-course-mmse-v1",
  "status": "DRAFT",
  "revision": 4,
  "effectiveActions": [
    "READ",
    "ASSESS"
  ],
  "editableFieldIds": [
    "mmse.item_01.score"
  ]
}
```

### 3.2 MMSE 人工评分写入与回读

在 `PATCH /api/scale-records/{recordId}/answers` 中，`changes` 接收原答及施测记录的变更，`scoreChanges` 接收人工评分变更。两组都使用 `fieldId + occurrenceKey + answerState + value`，至少传一项变更。未传的字段保留原值。两组一同提交时共享 `expectedRevision`，服务端逐字段授权和校验，一次保存只递增一次修订号，校验失败时整次回滚。

人工评分使用绑定版本的评分字段 ID，写入要求 `ASSESS` 和该字段的权限。派生分由服务端生成，调用方不通过 `scoreChanges` 写入。保存响应按读权限分别在 `answers` 和 `scores` 返回受影响实例，记录详情以相同的两个数组回读原答和评分。评分操作本身不改写原答，实际操作账号由会话记录。

以下两组是独立的虚构场景，各自从 `rec-mmse-01` 的草稿修订号 4 开始。示例账号可读原答，仅可写年份题的人工评分。

**场景 A · 已作答，实得 0 分。** 已保存原答为 `"2049"`，评定者判定错误。向 `PATCH /api/scale-records/rec-mmse-01/answers` 发送：

```json
{
  "expectedRevision": 4,
  "scoreChanges": [
    {
      "fieldId": "mmse.item_01.score",
      "occurrenceKey": "default",
      "answerState": "ANSWERED",
      "value": 0
    }
  ]
}
```

保存返回 `200`，修订号为 5。`GET /api/scale-records/rec-mmse-01` 的回读节选：

```json
{
  "recordId": "rec-mmse-01",
  "scaleCode": "MMSE",
  "scaleVersion": "1",
  "ruleVersion": "ad-course-mmse-v1",
  "status": "DRAFT",
  "revision": 5,
  "answers": [
    {
      "fieldId": "mmse.item_01.answer",
      "occurrenceKey": "default",
      "answerState": "ANSWERED",
      "value": "2049"
    }
  ],
  "scores": [
    {
      "fieldId": "mmse.item_01.score",
      "occurrenceKey": "default",
      "answerState": "ANSWERED",
      "value": 0
    }
  ],
  "effectiveActions": [
    "READ",
    "ASSESS"
  ],
  "editableFieldIds": [
    "mmse.item_01.score"
  ]
}
```

**场景 B · 无法完成。** 该题原始作答已记录为无法完成，评定者按字段配置写入同样的评分状态。向同一保存接口发送：

```json
{
  "expectedRevision": 4,
  "scoreChanges": [
    {
      "fieldId": "mmse.item_01.score",
      "occurrenceKey": "default",
      "answerState": "UNABLE_TO_COMPLETE",
      "value": null
    }
  ]
}
```

保存返回 `200`，修订号为 5。`GET /api/scale-records/rec-mmse-01` 的回读节选：

```json
{
  "recordId": "rec-mmse-01",
  "scaleCode": "MMSE",
  "scaleVersion": "1",
  "ruleVersion": "ad-course-mmse-v1",
  "status": "DRAFT",
  "revision": 5,
  "answers": [
    {
      "fieldId": "mmse.item_01.answer",
      "occurrenceKey": "default",
      "answerState": "UNABLE_TO_COMPLETE",
      "value": null
    }
  ],
  "scores": [
    {
      "fieldId": "mmse.item_01.score",
      "occurrenceKey": "default",
      "answerState": "UNABLE_TO_COMPLETE",
      "value": null
    }
  ],
  "effectiveActions": [
    "READ",
    "ASSESS"
  ],
  "editableFieldIds": [
    "mmse.item_01.score"
  ]
}
```

`ANSWERED` 配合数值 `0` 是有效分数。`UNABLE_TO_COMPLETE` 的 `value` 必须为 `null`。MMSE 总分仅在所需评分均为有效数值时生成。

### 3.3 MMSE 重复呈现与日期

- 第 11 至 13 项的 `mmse.item_NN.repeat_presented` 是本地施测记录，按同项 `.retries` 的读写授权判断，取 JSON 布尔值。实际重复呈现后，在 `changes` 中以 `ANSWERED` 和 `true` 保存控制项。相应 `.retries` 可在同一次保存填写，值为最多 5 项的有序文本列表。这两类数据保留在本地。控制项由配置追加，不是源题字段，不登记在[字段总表](field-dictionary.csv)，也不进入公共结果；授权只能授同项 `.retries` 或整表，不能单独授予 `repeat_presented`。首轮配置有 67 项，`.evidence` 未进入，差异见 [T-011 汇总说明](T-011-字段汇总说明.md)。
- 配置中的 `.retries` 返回 `displayCondition`，包含 `fieldId`、`occurrenceKey=default`、`operator=EQUALS` 和 `value=true`。前端按该条件控制显示，`applicable` 表示服务端当前判定。`editableFieldIds` 在配置、详情和保存响应中反映条件与授权。条件关闭时写入重试项返回 `422`。停用后旧值只保留在留痕，回读为 `NOT_APPLICABLE`，重新开启时为 `UNANSWERED`。同一请求开启后填写按合并后的值校验。
- `assessedAt` 使用带偏移的 ISO 8601 时间。历史筛选和本组 MMSE 公共表的 `assessment_date` 均取该时刻在 Asia/Shanghai 的日历日期。例如 `2026-01-01T16:00:00Z` 归入 `2026-01-02`。

### 3.4 代表量表、档案复用与 MMSE 证据

- 创建评估的 `scales` 支持一次选择多份量表。同量表在同一评估只选一个版本。支持 `SCD-Q9`、`FAQ`、`DEMOGRAPHICS`、`MEDICAL-HISTORY` v1，以及 MMSE v1、v2。配置下发字段条件、原码与范围。可用数字原码或等值数字文本保存单选，回读数字原码为 JSON 数字，项目文本原码和 FAQ 的 `NA` 保留文本。普通作答用 `changes`，人工评分用 `scoreChanges`，派生分由服务端产生。
- 创建时可传 `confirmedProfileFields`，支持分别确认 `birthDate` 和 `age`。后者从当时的档案出生日期与上海评估日推算。只有明确确认的值写入评估档案快照。对已选基本资料，分别预填 `demographics.a3`、`demographics.a2`。受授权的医务账号可在记录详情读取 `profileSnapshot`。
- `reusedFields` 接收 `{ "sourceRecordId": "...", "fieldId": "demographics.a4" }` 列表。只能选择同院、同患者且身份一致的更早已通过快照，目标须为同量表同版本，并且该字段允许复用。依赖父项的字段要在目标评估中满足条件。记录详情的 `reuseSources` 按字段读取权限返回初始复用来源，后续保存仍按当前修订号处理。
- MMSE v2 可用 `POST /api/attachments` 上传临摹证据，multipart 包含 `recordId` 与 `file`，响应含 `attachmentId`。在草稿 `changes` 中以 `mmse.item_30.evidence` 和该 ID 关联，只接受同一记录的图片附件。元数据与文件下载使用接口目录中对应 GET 路径。图片支持 PNG、JPEG，单文件不超过 1 MiB；T-024 扩展后，同一接口也接收录音（见 §3.9）。上传和关联须有整份 MMSE 施测权限，读取须有整份 MMSE 的医务读取权限。附件是可选项，既有 v1 记录的配置和快照按原版本读取。
- T-024 上传需要当前会话及 CSRF 令牌，仅开放草稿和已退回记录。每条记录最多 8 个图片证据文件（含尚未关联的上传和旧附件），录音另计最多 64 段（见 §3.9）。图片上传要求量表配置含图片类 `ATTACHMENT` 字段；音频是记录级证据，不要求量表配置 `ATTACHMENT` 字段。上传返回 `201`，元信息 GET 返回 `200`，两者均只含 `attachmentId`、`recordId`、`mediaType`、`byteCount`。上传不改变修订号，关联使用当前 `expectedRevision`。下载返回原始字节，使用 UUID 文件名、`no-store` 和 `nosniff`；图片使用 `Content-Disposition: attachment`，录音使用 `inline`。
- `GET /api/scale-records/{recordId}/attachments` 按上传时间升序返回该记录全部附件（图片与录音）的元信息，要求记录可见及 `READ_EVIDENCE`。上传响应超时或关联发生修订冲突时，按记录查询 `GET /api/scale-records/{recordId}/attachments/unreferenced`。返回 `200` 和按上传时间升序排列的元信息数组，包括旧表中的未引用附件。可按 ID 下载核对，再使用最新修订关联，或携带 CSRF 令牌调用 `DELETE /api/scale-records/{recordId}/attachments/{attachmentId}` 撤回。未引用查询与撤回要求整份量表施测权限，权限及答卷状态要求与上传相同。
- 撤回时重新检查引用。当前草稿、历次草稿变更或任一提交快照引用过该 ID 时返回 `409 ATTACHMENT_IN_USE`。撤回成功返回 `204`，释放一个名额，答卷修订号不变，可在原答卷补传。重复撤回或附件属于其他记录返回 `404`。
- 不可见或附件不存在返回 `404`，记录可见但缺少附件权限返回 `403`，不可编辑返回 `409`。默认容器超限返回 `413 UPLOAD_TOO_LARGE`；图片超过 1 MiB、录音超过 20 MiB 返回 `413 UPLOAD_TOO_LARGE`；图片解码失败、声明类型不符、像素超过 1200 万、音频无法识别或声明类型不符、数量超限或跨记录关联返回 `422 VALIDATION_FAILED`。文件缺失、损坏或写入失败返回 `503 ATTACHMENT_UNAVAILABLE`。失败时保留表单输入，修复后重试。



### 3.5 GDS、HAMA、HAMD、ESS v1

- 四表继续使用已有评估、配置、保存、提交和复核端点。GDS 和 ESS 原答放入 `changes`，HAMA 和 HAMD 人工评分放入 `scoreChanges` 并校验医务 `ASSESS`。缺项不汇总，总分只读。GDS、ESS 和 HAMA 的字段实例为 `default`。
- GDS 第 1、5、7、11、13 题反向计分；ESS 八个场景按 0–3 原码求和，近期未做的场景按假设作答。HAMA 14 项均齐全时回读总分，`scoreReference.minimumInclusive=7`，`meetsMinimum` 表示是否达到参考阈值。
- HAMD 的同一分项以 `rater-1`、`rater-2` 分别保存，每份 17 项单独汇总。首次保存绑定当前已授权账号，同一账号只能写一份。两个实例都齐全后可正式提交。复核通过同时传 `selectedOccurrenceKey` 和 `reason`，如 `"rater-2"` 和采用理由。提交快照和复核回读保留两份分项、总分、录入账号以及选定实例和理由。
- 公共结果在复核通过后写入。GDS 写原答、派生分项和总分，HAMA 写人工分项和总分，HAMD 仅写选定评定的 17 项与总分，ESS 写 8 个原答（公共 v1.0.0 未定义 ESS 总分）。

### 3.6 ECOG、RBDSQ、SCENARIO、HANDEDNESS、NPI、PSQI v1

- 六表沿用已有评估、配置、保存、提交和复核端点；条件数组使用 `displayCondition.operator="IN"` 与 `values`。六表复核通过后均按公共 v1.0.0 `fields.csv` 写入 `scale_response` 与 `scale_result`（其中 `HANDEDNESS` 两侧合并输出 `movements[<action>].hand`，`PSQI q4` 按秒换算 `duration`）。
- **ECOG**：12 题保留 `1–4`、`NA` 及未填；在场与知情者关系（代码 `3` 须补说明）按条件级联。12 题全答后回读 `ecog.valid_count`（全 `NA` 为 `0`）；仅 12 题均为有效数值 `1–4` 时生成 `ecog.score_sum`、`ecog.total_score`（同项目和）及保留两位小数的 `ecog.mean_score`（MAT-013、MAT-022）。
- **RBDSQ**：保留实际信息提供者、第 1–10 题含独立勾选位 `6` 与 `6.1–6.4`（互不联动）及人工核定总分 `rbdsq.total_score`（`0–13` 整数，不从勾选位自动求和，MAT-T009-01）。
- **SCENARIO（情景选择题）**：按原件交付认知 `1、3、4` 与情绪 `1、2、3` 共 6 题（原码 `1–5`），不生成认知第 2 题，无自动计分（MAT-002）。
- **HANDEDNESS（爱丁堡利手量表）**：10 对左右手分项经 `scoreChanges` 写入并校验医务 `ASSESS`，同项目两侧齐全时只接受 `(2,0)/(1,1)/(0,2)`。10 对齐备按 `(右总分 − 左总分) × 5` 计算 `handedness.laterality_score`，并在 `scoreNotes` 返回分档（`−40` 至 `+40` 含端点为「双利手」）；未齐时返回「分项未完成」（MAT-004）。
- **NPI**：全表要求医务 `ASSESS`。知情者关系代码 `3` 须补说明（MAT-T007-04）。12 域各自按 `present=1` 展开频率、严重度、派生 `patient_score` 及 `distress_rating`（放 `scoreChanges`，允许 `UNABLE_TO_COMPLETE`）。`npi.patient_total` 与 `npi.distress_total` 各自独立汇总，明确无症状域贡献 `0`，缺所需输入或困扰无法回答时对应总分留空并在 `scoreNotes` 返回「资料不足，无法汇总」（MAT-T007-05）。
- **PSQI**：`psqi.q01`/`q03` 为本地时刻 `HH:mm`（或 `HH:mm:ss`），`psqi.q02` 为非负整数分钟，`psqi.q04` 为保留原精度的非负小时；`q05j_detail`、`q10a–q10e`、`q10e_detail` 按 `IN (2,3,4)` 级联显示。成分 A–G 与 `psqi.total_score` 按匹兹堡大学校正边界精确派生；起床早于上床按次日处理，相同时刻或实际睡眠超过卧床时长时保留原值、停止生成 `component_d` 和 `total_score`，并在 `scoreNotes` 返回「时间数据异常」（MAT-T007-06、MAT-T007-07）。

### 3.7 LIFESTYLE、MAIN-COVER、SCD 访谈、现病史、化验、标志物、诊断、随访 v1

- **LIFESTYLE**：支持 `c1`/`c2`/`c3_2–c3_5` 条件级联与 `c2_1.*` 小数；`c1_1`、`c2_2` 年数不得超过评估年龄；`FAMILY` 账号按 `T-012` 白名单可读写，不可提交。
- **MAIN-COVER & DIAGNOSIS**：`cover.institution_printed`、`cover.researcher_printed` 只读；`cover.diagnosis_text` 与 `diagnosis.j` 仅 `DOCTOR` 角色可写（`STAFF` 返回 `403`）；`cover.start_date` 不晚于今天，`cover.id_card` 校验 18 位格式。
- **SCD-INTERVIEW-PAT & SCD-INTERVIEW-INF**：`p1..p5.first_told_months` 支持 `0–99` 整数或字面 `"NA"`（公共 `structured_interview` 中 `"NA"` 写 `answer_state='na'`）；知情者字段依 `scd_informant.status` 为空（`operator="IS_NULL"`）显示，选 `1`/`2` 后整组关闭（MAT-T008-04、MAT-T008-10）。
- **CURRENT-HISTORY、LABS、BIOMARKERS、FOLLOWUP**：`CURRENT-HISTORY` 对应公共 `present_illness`；`labs.g1–g6` 支持 `NOT_CHECKED`（公共表写 `not_checked` + `option_code='3'`）；`BIOMARKERS` 沿 `i1` 多级级联关闭（MAT-T008-05）；`LABS`、`BIOMARKERS`、`DIAGNOSIS`、`FOLLOWUP` 复核通过后在 `DIAGNOSIS` 合并写入公共 `exam_diagnosis`。

### 3.8 复杂临床量表（VFT、STT、ADAS-Cog、CDR、LOGICAL-MEMORY、MOCA-B、AVLT、BNT、MES）v1

- 量表配置的 `fields[]` 在文本字段已声明长度限制时返回可选整数 `maxLength`，例如 CDR 知情者访谈为 1000。前端可用于输入提示和限制，草稿仍由服务端校验。
- **VFT & STT**：支持 `TEXTS`（含空列表 `[]`）及 `UNABLE_TO_COMPLETE`；`VFT` 4 时段词表与 `correct_count` 写入公共 `vft`，`STT` 练习/正式秒数（`duration`）写入公共 `stt`。
- **ADAS-Cog**：12 项人工评分（含第 12 项 `adas.attention`）与 `adas.total`（0–75），按原始精度求和后四舍五入保留两位小数（MAT-T011-01、MAT-020）；另配 7 个本地辅助字段（`adas.word_recall.word_response`、`adas.word_recall.trial_errors`、`adas.word_recall.reference_mean`、`adas.word_recognition.word_response`、`adas.word_recognition.trial_errors`、`adas.word_recognition.reference_mean` 与 `adas.reference_total`），共 20 个定义字段（`/configuration` 按 `occurrence` 展开为 88 项）。
- **CDR**：`cdr.subj.name_address_repeat` 按 `trial-1`、`trial-2`、`trial-3` 独立保存（允许空数组 `[]`，多选须严格升序）；6 项知情者访谈记录 `maxLength: 1000`；`cdr.global` 保留人工判定，`cdr.sb` 在六域齐全时求和（MAT-T011-02、MAT-T011-03）。
- **LOGICAL-MEMORY、MOCA-B、AVLT、BNT、MES**：支持 `TEXTS`（不设 30 项固定上限；MMSE 重试字段固定 `maxItems: 5`）、`RECORDS` 有序记录列表（`cue_attempts`、`judgement`、动作尝试记录）、`CHOICES` 多选与 `UNABLE_TO_COMPLETE`；至此总表 33 个模块、1,111 个源字段已全部配置化覆盖（`ADAS-Cog` 另含上述 7 个本地辅助字段）。
- **105 个条件字段控制方案（T-028 联调）**：`BNT`（60 项：`bnt.item_XX.cue_needed` / `bnt.item_XX.recognition_needed`）、`MOCA-B`（33 项：`moca_b.recall.{immediate_1,immediate_2,free,category,choice}.administered` 与 `moca_b.attention.{black.row_1,black.row_2,white}.administered`）、`STT`（10 项：`stt.{a,b}.{practice,test}.administered`）、`LOGICAL-MEMORY`（2 项：`logical_memory.{immediate,delayed}.administered`）均已配置 `BOOLEAN` 本地控制字段与 `when` 条件；`/configuration` 返回 `displayCondition`，未满足条件写入返回 `422`，控制字段关闭时旧值转为 `NOT_APPLICABLE`。
- **T-028 模板接入（FE2）**：BNT/MoCA-B/STT/LOGICAL-MEMORY 三端原型页在 `?recordId=` 真实接口模式下按上述控制字段显隐（复用 `/configuration` 的 `displayCondition`，缺配置回退静态 ID）：提交 `changes` 时携带控制项布尔值（`ANSWERED true/false`），未满足条件的字段不发送、由服务端 `applyConditions` 把旧值降为 `NOT_APPLICABLE` 后重读同步；复核端把控制项为 `false` 与 `NOT_APPLICABLE` 显示为「不需要／未施测」。配置字段数：BNT 181、MOCA-B 105、STT 14、LOGICAL-MEMORY 75。`moca-b-v1.json` 按审核意见补齐 **80 个 `required` 源字段**（模板 `PATIENT_REQUIRED_FIELDS` 27 项 ∪ `SCORED_REQUIRED_FIELDS` 53 项；8 个控制项不设 `required`；`{recall.category.word_0X.mark, recall.choice.spoken, started_at, ended_at, elapsed_seconds, total_score, abstraction.practice, fluency.period_1..4.words, calculation.correct_slots, calculation.incorrect_responses}` 17 项保持选填）：条件字段仅在其 `when` 适用时参与提交校验（`requireComplete`），不适用的必填字段不拦截提交。
- **DEMOGRAPHICS v2 权限边界**：创建 `DEMOGRAPHICS` v2 需同时具备 `READ_PROFILE` 权限以读取患者档案中的 `demographics.a1`/`a10`；仅授权 `scaleScope=["DEMOGRAPHICS"]` 而无 `READ_PROFILE` 时返回 `403 FORBIDDEN`。

### 3.9 录音与转写（T-024 扩展）

#### PR #57 同源接口

正式环境的四个接口均需登录。播报、清单和健康检查需要有效的 `READ` 授权。即时转写需要同一条医务授权允许整份 MMSE 的读取及施测或复核。该接口不接收记录 ID，也不能获取已存录音。已绑定记录的操作仍按下方的记录权限检查。

| 请求 | 行为与结果 |
|---|---|
| `GET /api/speech/tts?text=请复述&voice=zh-CN-XiaoxiaoNeural&engine=auto` | UTF-8 编码。合并空白后接受 1 至 500 字，默认音色如示例。引擎可选 `auto`、`edge`、`piper`。返回 `audio/wav` 或 `audio/mpeg` 字节及 `X-TTS-Source`、`X-TTS-Cache`、`X-TTS-Voice`、`X-TTS-Elapsed-Ms`。引擎报告降级时带 `X-TTS-Fallback: 1`。 |
| `GET /api/speech/manifest` | 返回播报服务的预生成清单，含 `voice`、`items`。未预生成时列表可为空。 |
| `GET /api/speech/health` | 返回 `edge`、`piper`、`defaultVoice`。标志表示策略与依赖状态，实际可用性以试播为准。 |
| `POST /speech/transcribe?item=11` | 请求体为原始音频，格式同下文，最大 20 MiB、120 秒。题号可选，须为正整数。成功返回 `{"text":"皮球、国旗、树木","language":"zh","durationSeconds":3.21,"model":"large-v2","device":"cuda","item":11}`，未传题号时省略 `item`。 |

播报参数错误返回 400 和 `TEXT_REQUIRED`、`TEXT_TOO_LONG`、`VOICE_INVALID` 或 `INVALID_REQUEST`，在线引擎禁用或不可用返回 503 `EDGE_UNAVAILABLE`，其余播报故障返回 503 `TTS_UNAVAILABLE`。转写错误包括 400 `EMPTY_AUDIO` / `INVALID_AUDIO`、413 `AUDIO_TOO_LARGE` / `AUDIO_TOO_LONG`、500 `TRANSCRIPTION_FAILED`、503 `SPEECH_UNAVAILABLE`。语音业务错误同时提供 `error` 和 `code`，公共会话与权限错误沿用全局 `code`。

登录后重新请求 `GET /api/auth/csrf`，POST 携带会话 Cookie 和 `X-XSRF-TOKEN`。缺令牌返回 403 `CSRF_INVALID`。两种转写与播报接口共用按账号的每分钟限额，超限返回 429 `SPEECH_RATE_LIMITED`，队列满或等待超时返回 503 `SPEECH_BUSY`。详见[运行与联调](../week2/T-024-语音联调.md)。

#### 记录附件和记录级转写

T-024 扩展将录音作为音频附件保存（见 §3.4），转写通过下面的代理接口返回文本。转写结果不落库。录音与转写不进入公共结果或数据交换；录音被音频类 `ATTACHMENT` 字段引用时，附件 ID 随答案进入草稿和提交快照（与图片证据一致）。

- **字段类型。** `ATTACHMENT` 字段的 `attachmentKind` 随量表配置下发，缺省为 `IMAGE`（PNG/JPEG，含 MMSE 临摹），录音字段须显式配置 `"attachmentKind": "AUDIO"`。保存、提交和复核通过时都校验记录归属及媒体类型，类型不匹配返回 `422 VALIDATION_FAILED` 和对应的 `fieldId`、`occurrenceKey`，不推进修订号。
- **录音上传。** 使用 §3.4 的 `POST /api/attachments`，multipart 的 `file` 可为 `audio/webm`、`audio/ogg`、`audio/mp4`、`audio/wav`、`audio/mpeg`（可带编码参数，或 `application/octet-stream`）。服务端按文件头识别容器，拒绝声明类型不符、无法识别、空文件或超过 `20 MiB` 的音频。录音是记录级证据，不要求量表配置有 `ATTACHMENT` 字段；只有音频类字段可在草稿中以附件 ID 关联。上传仅在记录为 `DRAFT`/`RETURNED` 时开放，要求记录可见、当前会话与 CSRF 令牌有效，并具备 `ASSESS_EVIDENCE`；家属和只读账号不可上传。每条记录最多 64 段录音（图片另计 8 个），超限返回 `422 VALIDATION_FAILED`。上传不改变记录修订号。
- **录音读取与撤回。** `GET /api/scale-records/{recordId}/attachments`、`GET /api/attachments/{attachmentId}`、`GET /api/attachments/{attachmentId}/content` 返回元信息或原始音频字节；下载使用对应 `audio/*` 类型、`Content-Disposition: inline`、`no-store` 和 `nosniff`。这些接口要求记录可见及 `READ_EVIDENCE`；家属无权限，记录不可见或附件不存在返回 `404`，可见但缺少权限返回 `403`。文件缺失、损坏或长度/哈希不一致返回 `503 ATTACHMENT_UNAVAILABLE`。未引用的录音可按 §3.4 的 `attachments/unreferenced` 查询并 `DELETE` 撤回。
- **语音转写。** `POST /api/scale-records/{recordId}/speech/transcribe` 的请求体为原始音频字节，Content-Type 为 `audio/webm`、`audio/ogg`、`audio/mp4`、`audio/wav`、`audio/mpeg` 或 `application/octet-stream`，大小和容器校验同录音上传（≤20 MiB）。要求记录可见、`READ_EVIDENCE`，并具备 `ASSESS_EVIDENCE` 或 `REVIEW`；只读账号、家属不可调用。后端校验会话、CSRF 和记录权限后，将音频转发给本地 faster-whisper 服务（`AD_SCALE_STT_URL`，默认 `http://127.0.0.1:8090`，超时 `AD_SCALE_STT_TIMEOUT_MS`，默认 120 秒）。
  - 成功返回 `200` 和 `text`、`language`、`durationSeconds`、`provider: "faster-whisper"`。转写结果不落库；调用方把文本作为答案，经 §3.2 的正常保存接口提交。录音文件是否存在不影响转写调用。
  - 音频无法解码返回 `422 VALIDATION_FAILED`；超过大小或时长限制返回 `413 UPLOAD_TOO_LARGE`；本地识别服务未启动、超时或返回异常返回 `503 SPEECH_UNAVAILABLE`。服务失败不改变记录，不保存部分结果。
- **部署。** 首次启用需执行 [018_attachment_audio.sql](../../backend/db/migrations/018_attachment_audio.sql)，该迁移只替换 `attachment` 的媒体与大小约束，保留旧版 `voice_recording` 表（若存在）及数据，不自动转存；应用账号沿用 T-024 的 `attachment` 权限（`SELECT`、`INSERT`、`DELETE`），无需新增表授权。语音识别服务单独启动，详见 [services/speech-stt/README.md](../../services/speech-stt/README.md)；该服务只监听本机，没有鉴权，不得直接暴露。备份时需同时保留数据库、`AD_SCALE_UPLOAD_DIR` 和模型配置；录音与图片证据共用 `attachment` 表。




## 4. 统计和交换

### 4.1 查询与统计

T-025 的列表要求同一条授权含 `READ` 和 `QUERY`，统计要求同一条授权含 `READ` 和 `STAT`。每次请求按有效授权限定医院、患者、量表和可读字段。省略医院时汇总全部满足相应权限的医院。家属通过患者历史入口查看获准内容。指定不可见的医院、患者、量表范围或医院与患者不匹配时返回 `404 NOT_FOUND`，可见但缺少操作授权时返回 `403 FORBIDDEN`。

未使用的参数请省略。医院和患者 ID 使用规范的正整数文本，量表编码以大写字母开头，可含大小写字母、数字、下划线和连字符，最长 64 字符。授权和筛选均按原编码精确匹配，如 `ADAS-Cog`。状态可选 `DRAFT`、`PENDING_REVIEW`、`RETURNED`、`APPROVED`。参数值为空、重复、未定义、日期非法或起日迟于止日均返回 `400 INVALID_REQUEST`，通过 `fieldErrors[].path` 定位参数。

列表、统计和导出共用筛选参数及数据授权。`hospitalId`、`patientId`、`scaleCode`、`status` 为可选的精确过滤条件。`from` 与 `to` 为可选的 Asia/Shanghai 日历日期，均包含该日。服务端转换为起日零点（包含）至结束日次日零点（排除）。`status` 使用本地记录状态。列表按评估时间降序、记录 ID 升序分页。统计覆盖全部匹配记录，传入 `page` 或 `size` 时返回 `400 INVALID_REQUEST`。

`origin` 为 `LOCAL` 或 `IMPORT`。`submittedAt` 为最近一次本院提交时间。尚无本院提交时为 `null`。`sourceStatus` 仅记录来源状态，本地新建时为 `null`。`submittedCount` 统计当前为 `PENDING_REVIEW` 或 `APPROVED` 的记录。`submittedRate` 为 `submittedCount / recordCount`，范围为 0–1，空分母返回 `null`。

草稿和退回记录使用当前草稿，待复核和已通过记录使用最近一次本院提交快照。统计遇到绑定版本或规则不可用时返回 `409 CONFIGURATION_UNAVAILABLE`，已提交记录缺少对应快照时返回 `409 STATE_CONFLICT`。

`missingGroups` 按字段 ID 汇总，并按字段 ID 升序返回。每组统计当前账号可读且适用的字段实例，包含可读的专业字段。`ASSESS` 决定专业字段能否写入，读取范围依读授权。只列 `applicableCount` 大于 0 的字段，`unanswered`、`notChecked`、`unableToComplete`、`answered` 的和等于 `applicableCount`。不适用或不在记录绑定版本内的字段实例均排除。数值 0、主动 NA 和合法的已答空数组属于 `answered`。有序文本或记录列表以一个 `fieldId + occurrenceKey` 计一个实例。统计沿用字段实例状态，列表内部的空位或未达提交完整性要求由字段校验报告。配置独立定义的重复实例逐一统计。

**UC-26 列表。** 甲院同一次评估的两份量表分别为草稿和待复核，乙院记录在该账号授权范围外。

`GET /api/reports/records?hospitalId=1&from=2026-12-01&to=2026-12-31&page=1&size=20`

```json
{
  "items": [
    {
      "recordId": "rec-hist-01",
      "origin": "LOCAL",
      "assessmentId": "asm-01",
      "patientId": "3",
      "hospitalId": "1",
      "scaleVersion": "1",
      "ruleVersion": "ad-course-main-records-v1",
      "sourceStatus": null,
      "assessedAt": "2026-12-02T09:00:00+08:00",
      "scaleCode": "MEDICAL-HISTORY",
      "status": "DRAFT",
      "revision": 5,
      "submittedAt": null
    },
    {
      "recordId": "rec-labs-01",
      "origin": "LOCAL",
      "assessmentId": "asm-01",
      "patientId": "3",
      "hospitalId": "1",
      "scaleVersion": "1",
      "ruleVersion": "ad-course-main-records-v1",
      "sourceStatus": null,
      "assessedAt": "2026-12-02T09:00:00+08:00",
      "scaleCode": "LABS",
      "status": "PENDING_REVIEW",
      "revision": 6,
      "submittedAt": "2026-12-02T10:00:00+08:00"
    }
  ],
  "total": 2,
  "page": 1,
  "size": 20
}
```

**UC-26 统计。** 以下响应只展示两个字段组。`history.b13` 未填，`labs.g1` 的实际作答为原码 2（否）。

`GET /api/reports/stats?hospitalId=1&from=2026-12-01&to=2026-12-31`

```json
{
  "recordCount": 2,
  "submittedCount": 1,
  "submittedRate": 0.5,
  "missingGroups": [
    {
      "fieldId": "history.b13",
      "applicableCount": 1,
      "unanswered": 1,
      "notChecked": 0,
      "unableToComplete": 0,
      "answered": 0
    },
    {
      "fieldId": "labs.g1",
      "applicableCount": 1,
      "unanswered": 0,
      "notChecked": 0,
      "unableToComplete": 0,
      "answered": 1
    }
  ]
}
```

空范围返回 `{"recordCount":0,"submittedCount":0,"submittedRate":null,"missingGroups":[]}`。

### 4.2 导入、导出与冲突

#### T-021 当前可调用范围

| 入口 | 请求及权限 | 成功结果 |
|---|---|---|
| `GET /api/exchange/export?hospitalId=2&recordId=…&format=json` | 指定本地医院和单份 SCD-Q9 v1 记录。服务端核对医院、患者和脱敏标识，同一授权须覆盖该记录的 READ 和 EXPORT。格式默认 json。 | 200 下载 [JSON 样例](../../tests/fixtures/exchange/04-hospital-B-scd-q9.json) 对应结构，包含患者、评估、量表三行。转出导入件时使用已接收的源快照。 |
| `POST /api/exchange/imports` | multipart/form-data，`file` 为 JSON 文件，`targetHospitalId` 为本地接收医院 ID。使用登录后的 CSRF 令牌。接收院和来源编码对应的医院须不同，均须有整院 DATA_MANAGER IMPORT 授权。 | 201 返回 `batchId`、`created/duplicate/conflict/error` 计数与 `rows`。行号从 1 起，成功或重复含 `identityKey`、`localId`，量表附 `origin`、`sourceStatus`。冲突附 `conflictId`，错误附 `fieldErrors`。 |

包头采用 `0.1-draft` 与 `ad-course-main-records-v1`，一次 1–100 行，按患者、评估、记录的依赖顺序处理。量表绑定 `SCD-Q9 / 1 / ad-course-scdq9-v1`。本轮仅支持九题原答，其他量表或规则版本逐行返回 `UNKNOWN_VERSION`。重放和冲突对照见 [T-021](../testing/t021-exchange.md)。批量筛选导出、CSV、更多量表、冲突查询与人工决议见下节 T-026。

- **关联检查。** 量表沿已接收的评估快照追溯患者，同时核对本地评估归属。即使省略评估行，同包声明的关联患者也必须先通过。每个关联源 ID 的全部声明均须先返回 `CREATED` 或 `DUPLICATE`。有冲突、失败或尚未处理的声明时，依赖行返回 `ERROR`，`fieldErrors[].code` 为 `PARENT_NOT_ACCEPTED`，路径指向未通过的 `/sourcePatientId` 或 `/sourceAssessmentId`。该行不新增业务数据和身份占位，独立行继续处理。
- **跨批次补传。** 可省略同一来源和接收院已导入且无争议的患者或评估，找不到时返回 `MISSING_PARENT`。患者或评估有未决冲突时，单传量表返回 `PARENT_NOT_ACCEPTED`。核对归属后，需在同批量表之前重传每个有争议的关联项，内容须与已接收快照一致。确认仅对本批生效，重传不会关闭冲突。
- **评估改指其他患者。** 已绑定评估改指缺失或未通过的患者时，评估行仍返回 `ERROR` 和对应的关联错误，另附 `conflictId` 以追溯归属争议。该行只计入 `error`，原评估和患者关系不变。相同来件复用冲突编号，后续单传量表会被拦截。
- **评估格式错误。** 若 `sourceAssessmentId` 和 `sourcePatientId` 均合法，且与本院已接收的同一来源评估归属不符，即使 `assessedAt` 等字段无效，仍返回原字段错误并附 `conflictId`。争议只保存两个源 ID，按这两个 ID 复用编号。未绑定、归属未变或 ID 无效时不新增争议。
- **并发导入。** 单行事务因锁冲突回滚后最多重试两次。仍失败时该行返回 `ERROR` 和 `ROW_LOCK_CONFLICT`，同包依赖行按关联检查规则处理，独立行继续导入。
- **档案空值。** `gender`、`caseSource` 和 `birthDate` 缺省、为 `null` 或空白字符串时统一按 `null` 交换和判重。`localNo`、`name` 仍必填，非空日期必须合法。

#### T-026 当前可调用范围

| 入口 | 请求及权限 | 成功结果 |
|---|---|---|
| `GET /api/exchange/export?hospitalId=…&scaleCode=…&status=…&format=json\|csv` | 授权范围内批量导出。筛选支持 `recordId`、`hospitalId`、`patientId`、`scaleCode`、`status`、`from`、`to`，须同时具备 READ 和 EXPORT。未知参数、重复参数或空值返回 `400 INVALID_REQUEST`，无匹配记录返回 `404 NOT_FOUND`。 | 200 下载。单来源院返回单个 JSON，多来源院返回 `application/zip`，每包 1–100 行且自带父项。`format=csv` 返回 `text/csv`，含患者白名单列和本地状态，另列源状态；字段字典见[正式字典](field-dictionary.csv)及绑定版本配置。 |
| `GET /api/exchange/conflicts?targetHospitalId=…&status=…` | DATA_MANAGER 在导入授权范围内查询冲突。`status` 取 `OPEN` 或 `RESOLVED`，均可省略。 | 200 返回 `items` 和 `total`，每项含 `conflictId`、来源与接收院、`recordType`、`localId`、`existingContent`、`incomingContent`、`status`、`revision`、`localStatus` 及决议信息。 |
| `POST /api/exchange/conflicts/{conflictId}/resolution` | DATA_MANAGER 在导入授权范围内处理冲突。请求体含 `decision`（`KEEP_EXISTING` 或 `ACCEPT_INCOMING`）、非空 `reason`，采纳量表内容须携带 `expectedRevision`。 | 200 返回 `conflictId`、`decision`、`status=RESOLVED`；采纳时另返回 `revision` 和 `sourceStatus`。 |

- **批量去重。** 同一来源身份按记录绑定版本规范化后计算指纹，重放返回 `duplicate` 且计数不变。同名不同来源的患者各自生成独立 `localId`，并附 `POSSIBLE_SAME_PERSON` 提示。
- **多院导出。** 同一源医院身份的本地记录与其他院导入副本同时落入导出范围时，本地记录优先，父项和量表使用同一版本；两个本地记录或两个导入副本内容不同时返回 `409 STATE_CONFLICT`，不静默混用。
- **冲突双快照。** 冲突同时保留 `existingContent` 和 `incomingContent`，两者内容不同。相同来件在未决期间复用既有冲突编号；冲突决议后再次导入同一内容会登记新的待处理冲突，保留原决议记录。
- **决议校验。** `decision` 非枚举值、`reason` 空白或超过 1000 字返回 `422 VALIDATION_FAILED`，`fieldErrors[].path` 指向 `/decision` 或 `/reason`。修订号不符返回 `409 REVISION_CONFLICT`，冲突已关闭、基线指纹已是旧版本或目标记录处于待复核、已通过时返回 `409 STATE_CONFLICT`，本地数据与冲突状态不变。
- **父项冲突。** 患者或评估的冲突请求 `ACCEPT_INCOMING` 返回 `422`，`fieldErrors[].path` 为 `/decision`，冲突保持待处理，操作者可改用 `KEEP_EXISTING` 关闭。
- **采纳替换。** 采纳量表内容时按导入相同的锁顺序加锁，等锁后重新读取冲突状态、基线指纹和当前源快照。来件省略的答案退出当前有效数据，变更日志记一条 `SAVE`；采纳成功后，同一身份的其他未决冲突刷新为新的当前基线。
- **导出脱敏。** 导出答案排除 `cover.id_card`、`cover.address`、`demographics.phone_1`、`demographics.phone_2`、`demographics.wechat`，以及仅档案字段、附件类型、派生字段和只读字段。
- **CSV 约定。** UTF-8 BOM 开头。基础列为 `hospitalId`、`patientId`、`localNo`、`name`、`gender`、`birthDate`、`caseSource`、`assessmentId`、`recordId`、`assessedAt`、`scaleCode`、`scaleVersion`、`ruleVersion`、`status`、`origin`、`sourceHospitalCode`、`sourcePatientId`、`sourceAssessmentId`、`sourceRecordId`、`sourceStatus`，之后按字段列名另附 `.answerState`。文本值原样输出，多选和结构化值用 JSON 文本。单元格对 `=`、`+`、`-`、`@` 开头的值加前缀单引号。多选按配置选项顺序保留，数值保留真实 0，回合和矩阵按 `occurrenceKey` 另列。

实际结果见 [T-026 验证记录](../testing/t026-exchange.md)。

#### T-012 完整约定

- **指纹。** 同源身份下，按记录绑定版本校验并规范化，再按 RFC 8785 序列化并计算 SHA-256，与 `content_hash` 对比。指纹相同为重复，内容不同为冲突。多选按绑定版本的字段选项顺序规范化。有序文本列表、有序记录列表的实际元素顺序进入指纹。其余身份键、规范化与并发规则见 [T-003 §3.2](T-003-授权交换与环境核查.md#32-重复与冲突的判定)，T-003 的选项顺序与本地时刻文字修订由 [PR #20](https://github.com/ma-yinuo/ad-scale/pull/20) 跟进。
- **整包与逐条处理。** JSON 采用现有 `0.1-draft` 格式。使用 multipart 上传 JSON 文件和接收医院 `targetHospitalId`（单文件不超过 1 MiB）。校验 `formatVersion`、`packageId`、`sourceHospital.code`、`dictionaryVersion`、`exportedAt` 和 `records`。缺少导入授权返回 `403 FORBIDDEN`，接收或来源医院超出导入授权返回 `403 IMPORT_SCOPE_DENIED`。整包结构或包头版本无效时返回 `422 PACKAGE_INVALID`。整包失败时省略 `batchId`。通过整包检查后返回 `201`、批次 ID 和逐条结果。单条量表或规则版本未知、字段不合法或缺少必要的关联源记录仅记该条 `ERROR`。返回结构见 [T-003 §3.2](T-003-授权交换与环境核查.md#32-重复与冲突的判定)和 [§5 导入示例](T-003-授权交换与环境核查.md#5-be2-接口提纲草案)。
- **导入与源状态。** 源院待复核或已通过的记录须满足提交完整性，源院草稿和退回可缺项。新本地记录为 `DRAFT`、`revision=0`、`origin=IMPORT`，另存 `sourceStatus` 和已验证的源快照。本院提交与复核使用本地流程。来源 JSON 按来源医院分包，导入记录用已保留的源身份、源状态及已接收的源快照转出。CSV 用于统计导出，使用本地状态并另列源状态，单元格约定由 BE2 在 T-003 补充。
- **冲突处理。** `KEEP_EXISTING` 保存原因及处理结论，返回 `200`，标记冲突已关闭。`ACCEPT_INCOMING` 对量表仅允许目标为 `DRAFT` 或 `RETURNED`、绑定版本相同且修订号匹配。按通过校验的来件快照整份替换该版本可交换的答案，来件省略的适用字段规范为 `UNANSWERED`，不适用字段规范为 `NOT_APPLICABLE`。本地不可交换字段保留，适用性和受影响评分重新校验。以同一事务更新 `sourceStatus`、源快照、基准指纹、答案及审计日志，保留本地状态并递增修订号，然后关闭冲突，返回 `200`。
- **采纳失败。** 对患者或评估的冲突请求 `ACCEPT_INCOMING`，返回 `422 VALIDATION_FAILED`，`fieldErrors[].path` 为 `/decision`，冲突保持待处理，操作者可另行使用 `KEEP_EXISTING` 关闭。量表处于待复核或已通过、基线已被其他决议更新、或来件绑定版本和当前绑定不同时，返回 `409 STATE_CONFLICT`。修订号冲突返回 `409 REVISION_CONFLICT`。校验失败保留本地数据与冲突状态。未决期间同一冲突内容重放复用既有冲突编号；决议后再次导入同一内容会登记新的待处理冲突。
- **字段实例。** 普通值用 `default`，回合和矩阵由配置发行固定 `occurrenceKey`。多选使用单个稳定键和按配置选项顺序排列的数组。矩阵按配置的行、列或回合键保留各实例，重复键返回 `422`。`ANSWERED` 可保存真实 0、A9.2 的 `[6]`、E 段的主动 `"NA"` 或 CDR 零项正确的 `[]`。其余答题状态的值为 `null`；导出按 T-003 白名单。
