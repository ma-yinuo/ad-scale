# T-021 两院 SCD-Q9 交换验证

2026-12-28 · BE2 已按 [PR #46 的评审意见](https://github.com/ma-yinuo/ad-scale/pull/46#pullrequestreview-6521215513)修复两项 P1，待 BE1 复审、QA 按 T-022 后续阶段复验。关联 REQ-002、REQ-012、REQ-013 和 [UC-17／18／19](../../tests/cases/week1-acceptance-cases.csv)。

## 复现

基线为 `origin/main 2ee8c87`（#45），首轮实现为 `e6ab670`，关联冲突和空值修复及新增回归为 `9f9d335`。使用 Windows 11、Java 21.0.13、Maven Wrapper 3.9.11、MySQL 8.4.13、Python 3.12。两院使用同一隔离业务库内的独立医院、账户和患者标识。请求经过 Spring Security、Session、CSRF 和实际 HTTP 端口，测试库在退出后清理。

1. 按[后端说明](../../backend/README.md#t-021-跨院交换与升级)构建，在根目录执行 `python -B tests/tools/check_t017_mysql.py --exchange`。脚本在 T-017、T-018 回归后调用[交换检查](../../tests/tools/check_t021_exchange.py)，含重启复测。不要使用 Python 的 `-O`。
2. [04 号样例](../../tests/fixtures/exchange/04-hospital-B-scd-q9.json)使用[两院方案](../../tests/fixtures/two-hospital-dataset.md)中的虚构患者 P3。脚本用真实接口建档、创建评估、保存、提交和通过。样例里的 P3、P3-E1、rec-P3-scdq9-01 是便于阅读的别名，每轮替换为实际生成的标识。除动态 ID 和导出时刻，导出 JSON 与样例逐字段比对。
3. chen 在乙院导出，zhao 在甲院上传下载得到的原始字节。PACK-DUP 直接重发相同字节。冲突包只把第一题的值从 1 改为 2，再重发一次。无权导出用 wang。脚本用独立 MySQL 连接核对业务表、批次和快照。

## 字段对应与边界

| 包内字段 | 来源和接收规则 |
|---|---|
| `sourceHospital.code`、`targetHospitalId` | 乙院代码 B 来自实际记录归属，甲院 ID 为 1，乙院 ID 为 2。后端按启用医院和当前授权核查。每批保留来源、目标、包 ID、版本、导出时刻和导入人。 |
| `sourcePatientId`、`patient` | 使用乙院稳定的 `public_patient_id`。档案仅含 localNo、name、gender、birthDate、caseSource。源编号 B-P3 留在源快照，甲院生成独立的 IMP- 前缀编号和脱敏标识。身份证、地址、两部电话和微信均不进入包。 |
| `sourceAssessmentId`、`assessedAt` | 取乙院评估 ID 和 UTC 时刻。甲院重新分配 ID，按同一来源和接收院解析父患者。样例的 12 月 25 日 16:30 UTC 对应上海 12 月 26 日。 |
| `sourceRecordId`、版本、状态 | 取乙院记录 ID，绑定 [SCD-Q9 v1](../../resources/scales/scd-q9-v1.json) 和 `ad-course-scdq9-v1`。已通过记录从提交快照取值，来源状态保存在 `exchange_identity.source_snapshot.status`。甲院本地状态独立，历史标为 IMPORT。 |
| `answers` | 九个 `scdq9.item_01.answer` 至 `scdq9.item_09.answer`，实例均为 default。本例原码依次为 1、2、1、2、3、1、2、2、1。复用正式选项、实例和提交完整性校验。总分由本地规则重算。 |
| 身份和冲突 | 唯一键由来源编码、记录类型和对应源 ID 组成。每个身份只绑定一个接收院。每行在独立事务内占用唯一键、锁定并比较规范化指纹，完成本地写入、绑定和结果登记。重复比较已接收的源快照，冲突保留来件和原指纹，按身份及来件指纹复用冲突 ID。 |

## PR #46 评审后复验

在 `deb415d` 上分别复现了两项故障。评估改指其他患者且时间缺少时区时，下一批单传量表返回了 `CREATED`。两个会话同时向甲院导入不同评估的量表时，其中一批返回了 HTTP 500。

| 脚本输出 | 验证方法与修复后结果 |
|---|---|
| `Invalid reassignment` | 已绑定的评估改指另一名已导入患者，时间为 `2026-12-25T16:30:00`。评估行保留 `/assessedAt` 错误和冲突编号。争议仅含两个源 ID，重放复用编号。下一批单传量表返回 `PARENT_NOT_ACCEPTED`，没有新增量表和身份占位。单独重传正确评估仍不能放行下一批，同批先确认评估再传量表成功。 |
| `Parallel imports` | 预先导入同一患者的 32 个评估，两个会话同时各传 16 条量表。两批均返回 201，数据库各有 16 条 `CREATED` 行结果。32 条量表分别对应 32 个预期评估。 |
| `Row retry` | 仅在隔离库中用临时触发器在写行结果时注入 MySQL 1213。首行第二次尝试成功，第二行三次失败后返回 `ROW_LOCK_CONFLICT`，没有留下本地 ID 或业务数据。依赖行被拦截，独立行仍判重复。 |

沿用迁移 014，在两个独立的 MySQL 8.4.13 临时实例上复验。启用 `AD_SCALE_MMSE_TEST=isolated` 运行 `mvnw.cmd -o -B -ntp clean verify`，19 项 JUnit 全部通过，无跳过。再运行 `python -B tests/tools/check_t017_mysql.py --exchange`，449 次 HTTP 请求符合预期，含应用重启。所有批次的实际行结果数均与 `expected_rows` 一致。未执行外部 v1.0.0 原包的 `verify-mysql.sql`。修复不改写此前已导入的记录。

## P1 跨批次补传复验（c9ab2b2）

2026-12-27，BE2 在 `24ed333` 上先用虚构数据复现。甲院已接收乙院患者和一份未带量表的评估。乙院以同一患者 ID 改姓名和出生日期，再发送患者、评估和量表，三行分别得到 `CONFLICT`、`ERROR`、`ERROR`。另起批次只发量表时旧版返回 `CREATED`，SQL 确认量表挂到了原档案。

修复后在两个独立的临时 MySQL 8.4.13 实例执行验证。第一个实例按 001–003、010–014 建表，启用 `AD_SCALE_MMSE_TEST=isolated` 后执行 `mvnw.cmd -o -B -ntp clean verify`，19 项 JUnit 通过，无跳过。第二个实例由 `python -B tests/tools/check_t017_mysql.py --exchange` 创建，435 次 HTTP 请求符合预期，含 UC-17／18／19、并发、撤权、空值往返和重启。UC-17 计数与首轮一致。本次未执行外部 v1.0.0 原包的 `verify-mysql.sql`。

| 复验场景 | 实际结果 |
|---|---|
| 应用重启后换包 ID 补传 | 只发量表、冲突档案与量表省略评估、量表先于患者、重复声明中夹有冲突均被拦截。量表返回 `PARENT_NOT_ACCEPTED`，路径为 `/sourcePatientId`。SQL 确认无量表和身份占位，同批无关记录仍判重复。 |
| 核对归属后补传 | 单独重传正确患者不能放行下一批。按已接收的患者、评估、量表顺序同批重传得到 `DUPLICATE`、`DUPLICATE`、`CREATED`。SQL 确认归属正确，重放未新增量表，患者冲突仍为 `OPEN`。 |
| 已接收的评估改指尚未导入的患者 | 评估行保留 `MISSING_PARENT` 错误并附冲突编号，重放复用编号。下一批只发量表被拦截，路径为 `/sourceAssessmentId`。携带已接收评估重传后创建成功。 |

QA 可核对脚本的 `Patient conflict` 和 `Parent conflict` 输出。补传规则和错误计数见 [API §4.2](../week1/api.md#42-导入导出与冲突)。本次修复沿用 014，不新增迁移。已发生的错挂需要单独核查，修复不会改写历史数据。

## 修复后复验（9f9d335）

2026-12-26，BE2 使用修复前的 JAR 复现下列两项问题。修复后按原步骤在两个新建的隔离库分别执行 `mvnw.cmd -B -ntp -o clean verify`（启用 `AD_SCALE_MMSE_TEST=isolated`）和 `python -B tests/tools/check_t017_mysql.py --exchange`。19 项 JUnit 均通过，无跳过。419 次 HTTP 请求均符合预期，含 UC-17／18／19、并发、撤权、重启和以下新增场景。UC-17 本次计数与首轮一致。后续新增的测试档案和冲突不计入首轮基线。

| 缺陷 | 复现及修复前结果 | 修复后实际结果 |
|---|---|---|
| P1 评估改指其他患者后错挂量表 | 先导入只有评估、没有量表的 `prior-visit`，再导入另一名患者、改指该患者的同 ID 评估、新量表和独立评估。此前评估冲突但量表仍写到原患者。 | 依次返回 CREATED、CONFLICT、ERROR、CREATED。错误码为 `PARENT_NOT_ACCEPTED`，路径为 `/sourceAssessmentId`。SQL 确认评估归属不变，新增量表和身份占位均为零。乱序、重放、重复声明和仅补传有争议的子项均被拦截。随包重传已接收的评估后量表创建成功，原冲突仍为 OPEN。无效患者行也会阻断同包依赖的评估及量表。 |
| P2 空白选填字段阻断原包回传 | 乙院以空字符串性别和全空格病例来源建档并导出。此前甲院拒绝患者行，评估与量表均缺少父项。 | 导出两字段均为 JSON null，甲院按原始字节导入三行 CREATED，数据库两列均为 NULL。改用空白或省略字段重放均为三行 DUPLICATE，计数不变。JUnit 另核对空日期、非法日期、错误类型和必填姓名。 |

QA 可按上方复现步骤核对 `Parent conflict` 和 `Blank profile` 两条输出。错误处理和补传约定见 [API §4.2](../week1/api.md#42-导入导出与冲突)。

## 首轮实测记录（e6ab670）

- 在空隔离库执行 001–003、010–014，设置 `AD_SCALE_MMSE_TEST=isolated`，运行 `mvnw.cmd -B -ntp -o clean verify`，18 项 JUnit 全部通过，0 跳过。包含 MMSE 故障回滚、并发复核和三项交换格式测试。
- 另建隔离库执行 `--exchange`，共 395 次 HTTP 请求符合预期，含预期的拒绝响应和 MMSE 约束故障。以下记录对应同一轮。源记录 ID 为 `fed56b7e-53eb-4f25-a87a-831e4a558dfb`，导入记录 ID 为 `d5e300fc-24a4-46d1-b9f9-02fe23f28653`。

| 用例 | 预期及实际结果 |
|---|---|
| UC-17 | 导出 200、导入 201，三行 CREATED。甲院患者数 4 → 5，评估数 5 → 6，SCD-Q9 数 1 → 2。甲院已有同名同生日同编号档案，导入报告提示疑似同人，原档案不变。乙院 APPROVED，甲院 DRAFT、修订 0，九题原码和版本一致，总分 5，无本地提交。 |
| UC-18 | 原包再次导入 201，三行 DUPLICATE，返回原有三个本地 ID，新增独立批次和三行重复日志。上述计数保持 5、6、2。换包 ID、等价偏移时刻、答案倒序、数字字符串及注释变体也得到三行重复。三个源指纹与 Python 独立计算结果一致。 |
| UC-19 和授权 | wang 可读但无 EXPORT，返回 403，无下载头或患者信息。无权读取或医院不符返回 404。缺 IMPORT、缺乙院整院授权、仅有 FAQ 范围、目标越界、撤销来源授权和无 CSRF 均被拒绝。整包拒绝不创建批次。 |
| 冲突与坏行 | 改答包为 2 重复、1 冲突。再次导入复用同一冲突 ID，库中仅 1 条 OPEN，源快照首题为 1，来件为 2，甲院草稿未改。混合包的 8 个坏行分别被拒绝，独立有效行判重复，孤立记录和同评估重复量表没有留下身份占位。 |
| 并发和重启 | 两个会话并发导入新评估及草稿，各行分别得到一次 CREATED、一次 DUPLICATE，本地 ID 相同。重启后同角色回读一致，数据管理员只读。随后甲院将首题改为 2，原包重放仍为三行重复，甲院保留修订 1 和新值，转出仍为乙院原快照。所有批次的行结果数均等于输入行数。 |

### 公共结果与 T-022 交接

复用 [T-018 后端复验和 T-022 首轮口径](../week1/next-steps.md#t-018-后端复验记录)及 [v1.0.0 原样例](../../tests/fixtures/results-v1.0.0/example.sql)。样例回滚后主表和明细表均为 0。MMSE 通过后为 1／30。乙院本例已通过的 SCD-Q9 有 10 条公共明细。导入前后全库提交数保持 10，公共主表和明细表保持 7／113，甲院新草稿对应公共主记录为 0。未取得外部 v1.0.0 压缩包，本轮未重跑其中的 `verify-mysql.sql`。

QA 在首轮 MMSE 后复跑上述命令，登记复验提交、实际计数及差异。保留独立虚构库手工核对时，可按以下查询查看来源和冲突。自动化脚本已在清理前执行等价断言。

```sql
SELECT x.source_hospital_code, x.source_id, x.local_id,
       x.source_snapshot->>'$.status' AS source_status, r.status, r.revision,
       (SELECT COUNT(*) FROM scale_submission s WHERE s.record_id=r.record_id) AS submissions
FROM exchange_identity x JOIN scale_record r ON x.local_id=r.record_id
WHERE x.record_type='scaleRecord' AND x.source_hospital_code='B';

SELECT c.conflict_id, c.status, x.source_snapshot->>'$.answers[0].value' AS accepted,
       c.incoming_content->>'$.answers[0].value' AS incoming
FROM exchange_conflict c JOIN exchange_identity x ON x.id=c.identity_id
WHERE x.record_type='scaleRecord';

SELECT batch_id, result, COUNT(*) FROM import_row_result GROUP BY batch_id, result;
```

验证范围为[接口 §4.2](../week1/api.md#42-导入导出与冲突)的代表量表路径。T-003 的 01–03 号多表设计样例依赖更多正式字段，未作为本次通过证据。CSV、批量导出、冲突人工处理及 UC-27／30／32 完整验收归 T-026。页面闭环与 QA 独立结论仍由 T-022 跟踪。
