# T-026 批量交换、去重与冲突处理验证

2026-12-29 · BE2 完成批量导出、CSV 统计导出、冲突查询与人工决议的后端实现，在隔离 MySQL 库通过全部检查。关联 REQ-002、REQ-007、REQ-012、REQ-013 和 [UC-27／30／32](../../tests/cases/week1-acceptance-cases.csv)。待 BE1 复审、QA 按 T-030 复验。

## 复现

基线为同步后的 `origin/main 28de4ac`（#53，含 T-025／T-027）。使用 Windows 11、Java 21.0.13、Maven Wrapper 3.9.11、MySQL 8.4.13、Python 3.13。请求经过 Spring Security、Session、CSRF 和实际 HTTP 端口，测试库在退出后清理，不连接工作站原有实例。

1. 按[后端说明](../../backend/README.md#t-026-批量交换去重与冲突处理)执行 017 迁移并构建，在根目录执行 `python -B tests/tools/check_t017_mysql.py --exchange`。脚本在 T-017、T-018、T-023、T-021 回归和重启复测之后调用 [T-026 检查](../../tests/tools/check_t026_exchange.py)。不要使用 Python 的 `-O`。
2. 本地已有服务占用 `backend/target` 时，另建隔离构建目录并用 `--backend` 指向它。
3. 甲院 `zhao` 为 DATA_MANAGER，乙院和 `t026doctor` 由脚本用真实接口建档和授权。脚本用独立 MySQL 连接核对业务表、冲突状态和变更日志。

## 实际结果

`--exchange` 全程 883 次 HTTP 请求符合预期，含应用重启。T-026 段 66 次请求。

| 检查 | 结果 |
|---|---|
| T-026 样例 01–03、两个独立患者、重放和坏行定位 | 通过 |
| UC-32 双方快照保留、修订号校验、省略答案替换、父项决议 | 通过 |
| UC-27／30 待复核与已通过保护、未知规则隔离 | 通过 |
| 已决议来件重放、多个未决冲突基线刷新 | 通过 |
| T-026 授权 CSV（患者列、文本编码、公式前缀）和独立 JSON 分包往返 | 通过 |

JUnit 运行 43 项：41 项通过、0 失败，2 项隔离库用例在未启用 `AD_SCALE_MMSE_TEST=isolated` 时跳过。

## 批量导入与去重

| 场景 | 实际结果 |
|---|---|
| 样例 01 首次导入 | `created=6` |
| 样例 02 首次导入 | `created=3`，首行 `warning=POSSIBLE_SAME_PERSON`，`localId` 与样例 01 首行不同 |
| 样例 01 原样重放 | `duplicate=6`，计数不变 |
| 样例 03 混合包 | 行结果依次为 `DUPLICATE`、`CONFLICT`、`ERROR`、`ERROR`、`DUPLICATE` |
| 坏行定位 | 第 3 行 `fieldErrors[0].fieldId=labs.g1`，第 4 行 `fieldErrors[0].code=MISSING_SOURCE_ID` |
| 未知版本隔离 | `sourceRecordId=bad-version` 返回 `UNKNOWN_VERSION`，`exchange_identity` 中该来源计数为 0 |

样例 01 和 03 的 `MEDICAL-HISTORY` 绑定版本由 `1 / ad-course-main-records-v1` 调整为 `2 / ad-course-main-records-v2`，与 T-023 已发布的 v2 配置一致。

## 冲突查询与人工决议

| 场景 | 实际结果 |
|---|---|
| 无导入授权账号查询冲突 | `403` |
| 查询待处理冲突 | `200`，含 `revision=0`，`existingContent` 与 `incomingContent` 不同 |
| 修订号不符 | `409 REVISION_CONFLICT` |
| 原因为空白 | `422 VALIDATION_FAILED`，`fieldErrors[0].path=/reason` |
| 首次采纳来件 | `200`，`revision` 变为 1 |
| 重复处理同一冲突 | `409 STATE_CONFLICT` |
| 已决议冲突查询 | `200`，`existingContent` 与原快照一致，`resolvedBy` 为操作账号，`reason` 和 `revision=1` 保留 |
| 患者或评估父项冲突采纳来件 | `422`，`fieldErrors[0].path=/decision`，冲突保持待处理 |
| 父项冲突保留既有 | `200`，状态 `RESOLVED` |
| 已决议来件再次导入 | 生成新的待处理冲突编号，原已决议记录保留 |
| 两个未决冲突先后采纳 | 接受第一条后，第二条的 `existingContent` 和 `revision` 刷新为当前版本，随后可继续采纳 |
| 基线指纹不匹配 | 采纳返回 `409 STATE_CONFLICT`，本地记录前后一致 |

采纳来件时按导入相同的锁顺序加锁，等锁后重新读取冲突状态、基线指纹和当前源快照。基线已被其他决议更新、目标记录处于待复核或已通过、绑定版本与来件不一致、或修订号不符时均返回 `409`，本地数据与冲突状态不变。`KEEP_EXISTING` 后再次导入同一来件会新建待处理冲突，不覆盖历史决议。

## 答案替换与来源保留

| 场景 | 实际结果 |
|---|---|
| 采纳后省略的答案 | 来件未提供的 `history.b2` 变为 `UNANSWERED`，`history.b2_1` 变为 `NOT_APPLICABLE` |
| 采纳后变更日志 | `scale_record_change` 中该记录 `SAVE` 操作计数为 1 |
| 来源状态保留 | 源院 `RETURNED` 的来件采纳后 `sourceStatus=RETURNED`，同包重放 `duplicate=1` |
| 导出回读 | 单记录导出中该记录 `status=RETURNED` |
| 目标记录已提交后采纳 | 待复核和已通过均返回 `409 STATE_CONFLICT`，本地记录前后一致 |

## 导出

| 场景 | 实际结果 |
|---|---|
| 授权 CSV | `text/csv`，BOM 开头，`sourceStatus=RETURNED`、`history.b2_1.answerState=NOT_APPLICABLE`、本地 `status=DRAFT`、`sourceHospitalCode=HOSP-A` 均正确 |
| CSV 患者列与文本 | `localNo`、`name`、`gender`、`birthDate`、`caseSource` 与源档案一致；`history.b13="=头痛"` 输出为 `'=头痛`，不带 JSON 引号 |
| 整院导出遇未发布规则 | `409 CONFIGURATION_UNAVAILABLE` |
| 多院 JSON 导出 | `application/zip`，含 `HOSP-A`、`HOSP-B`、`A`、`B` 四个来源院 |
| 同源本地与导入副本 | 多院导出时本地记录优先，父项与量表不混用版本；内容冲突返回 `409 STATE_CONFLICT` |
| 分包约束 | 每个分包 1–100 行，各自带父项，可独立导入 |
| 脱敏 | 分包中不含 `cover.id_card` 和 `demographics.wechat` |
| 往返 | 导出的 `HOSP-A`、`HOSP-B` 分包重新导入，全部判为重复 |

导出按来源医院分包，导入记录用已保留的源身份、源状态和源快照转出；同一源身份的本地记录优先于其他院的导入副本。CSV 用于统计导出，使用本地状态并另列源状态，包含患者白名单列，文本值原样输出，多选和结构化值使用 JSON 文本；单元格对 `=`、`+`、`-`、`@` 开头的值加前缀单引号，避免公式注入。字段列名可结合[正式字段字典](../week1/field-dictionary.csv)和绑定版本配置核对。导出筛选支持 `recordId`、`hospitalId`、`patientId`、`scaleCode`、`status`、`from`、`to`，未知参数、重复参数或空值返回 `400 INVALID_REQUEST`。

## 字段范围

导出答案排除 `cover.id_card`、`cover.address`、`demographics.phone_1`、`demographics.phone_2`、`demographics.wechat`，以及仅档案字段、附件类型、派生字段和只读字段。多选按配置选项顺序保留，数值保留真实 0，回合和矩阵按配置发行的 `occurrenceKey` 保留各实例。

## 未覆盖项

- 未执行外部 v1.0.0 原包的 `verify-mysql.sql`。
- 导出分包的 1 MiB 拆分上限和 `413 UPLOAD_TOO_LARGE` 未用真实大包验证。
- 前端页面入口属 T-029，本轮只提供后端接口。
