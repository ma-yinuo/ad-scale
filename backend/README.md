# AD 量表后端

## T-025 历史筛选和基础统计

`GET /api/reports/records` 返回授权范围内的量表记录，`GET /api/reports/stats` 统计记录数、已提交率和适用字段的作答状态。授权、参数、响应和错误码见 [API §4.1](../docs/week1/api.md#41-查询与统计)。使用现有 001–003、010–016 迁移。按原始时区偏移解析评估时刻，按上海日历日筛选。列表仅加载记录元数据，统计在校验授权后分批读取答案。

在 `backend` 目录用 Maven Wrapper 执行 `clean package`，回到仓库根目录运行 `python -B tests/tools/check_t017_mysql.py --reports`。该命令包含 T-017、T-018、T-021、T-023 和 T-024 回归，使用独立临时 MySQL 实例和虚构账号，需将 Java、Python、mysqld 和 mysql 加入 PATH。

在 MySQL 8.4.13 上通过 [UC-26 自测](../tests/tools/check_t025_reports.py)。同名患者分属两院，甲院一次评估有两份记录，提交一份时为 1/2，合并乙院一份草稿后为 1/3。撤销乙院授权后恢复 1/2，甲院记录退回后为 0/2。空范围计数为 0、比率为 `null`。另核对跨时区日期边界、同一时刻分页、导入来源、量表限定授权、隐藏追问、有效 0、主动 NA、MMSE 两个版本的评分与附件读取权限。

## 当前接入与验证 · 2026-12-23

T-015 已合入 [#25](https://github.com/ma-yinuo/ad-scale/pull/25)，T-014 按[任务表](../docs/week1/next-steps.md)交接。T-017 提供会话、医院与账号管理、患者服务、历史入口、MMSE 授权和统一结果库 v1.0.0 迁移。匿名请求可取 CSRF 令牌并带令牌登录，业务接口需有效会话。BE1 评审 T-017，QA 在 T-022 验证真实页面与后端。

按 [T-017 联调说明](../docs/week2/T-017.md)执行尚未应用的 010 至 013。013 与原包 `mysql.sql` 内容一致，已装同版公共表时不要重复执行。MMSE 评估服务与 001 迁移由 [#33](https://github.com/ma-yinuo/ad-scale/pull/33) 提供。T-017 可单独运行，缺评估表时已授权的历史请求返回 `409 CONFIGURATION_UNAVAILABLE`。

BE2 在 MySQL 8.4.13 上复验。评审补正后，T-017 独立构建通过 13 项 JUnit、144 次 HTTP 请求。补正前与 #33 的 `2ad2ed1` 加[脱敏标识校验补丁](../docs/week2/T-018-public-patient-id.patch)组合，真实登录通过 182 次 HTTP 请求；BE1 已在 #33 另行补写同等身份校验，待合入后复验最新授权组合。公共表样例回滚后为 0/0，MMSE 经过退回、修订、重提和复核后为 1/30。详见 [T-017 本地复查](../docs/week2/T-017.md)。

## T-015 初始化时的记录 · 2026-12-16（交接状态见上方）

T-015 已在本地提前实施。依赖仍为 T-012 和 T-014，T-014 尚未完成。提前实施安排待 BE1 与 BE2 确认，BE2 独立验收单独记录。接口以已合并的[统一接口约定](../docs/week1/api.md)和[评审记录](../docs/week1/T-012-统一约定评审.md)为准。`GET /api/auth/csrf` 允许匿名取令牌，业务请求受会话保护。T-017 接入登录、退出、账号与授权。[T-018 首轮](#t-018-mmse-首次生效)实现 MMSE 评估和首次结果写入。

按[环境约定](../docs/技术栈与环境约定.md)，[pom.xml](pom.xml) 固定 Java 21、Spring Boot 4.0.5 和 MyBatis Starter 4.0.0。Spring Security、测试依赖及 MySQL Connector/J 由 Boot 管理。Wrapper 3.3.4 固定 Maven 3.9.11。

### BE2 启动复核

2026-12-16 在 Windows 11 复核 c10ec9c。Java 21.0.13.1、Wrapper Maven 3.9.11、MySQL 8.4.13。默认测试在 Mockito 动态附加时遇到管道权限错误，使用以下命令完成基线构建（PowerShell，backend 目录）。

```powershell
.\mvnw.cmd -B -ntp package "-DargLine=-javaagent:$HOME/.m2/repository/org/mockito/mockito-core/5.20.0/mockito-core-5.20.0.jar"
```

按下文启动 JAR，使用临时 MySQL 端口 33917、服务端口 18917，仅监听本机，独立测试库 ad_scale。MyBatis 启动检查通过，下文令牌及四项 HTTP 返回均符合预期。T-017 在 Surefire 中显式加载测试代理。

## BE2 本地复核

在仓库根目录打开 PowerShell 7。首次构建需要访问 Maven Central，无需预装 Maven。普通测试替换了数据库启动检查，可独立运行。

```powershell
Set-Location backend
java -version
.\mvnw.cmd -v
.\mvnw.cmd -B -ntp clean package
```

在 MySQL 8.4 使用已有开发库或让本地管理员初始化空库。以下 SQL 只用于尚未初始化的本机环境。账号已存在时保留原设置，勿重置密码。新建账号时把 MySQL 返回的随机密码保存到本地密码管理器。仅检查 T-015 启动时只需查询权限。

```sql
CREATE DATABASE IF NOT EXISTS ad_scale CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER 'ad_scale_app'@'localhost' IDENTIFIED BY RANDOM PASSWORD;
GRANT SELECT ON ad_scale.* TO 'ad_scale_app'@'localhost';
```

用应用账号检查连接。选择的库应为 ad_scale，版本应为 8.4.x，库默认排序规则应为 utf8mb4_0900_ai_ci。程序启动时通过 MyBatis 检查版本、字符集和排序规则，检查失败会退出。已有库配置有差异时先核实目标库，程序不会自动修改。

```powershell
mysql -h 127.0.0.1 -P 3306 -u ad_scale_app -p ad_scale -e "SELECT VERSION(), DATABASE(), @@collation_database"
$env:AD_SCALE_DB_PASSWORD = Read-Host 'MySQL 应用账号密码' -MaskInput
try {
    java -jar target/ad-scale-0.1.0-SNAPSHOT.jar
} finally {
    Remove-Item Env:AD_SCALE_DB_PASSWORD -ErrorAction SilentlyContinue
}
```

看到 `Database check passed: MySQL 8.4.x` 后，在另一个终端执行以下检查。服务终端按 Ctrl+C 停止。

```powershell
$base = 'http://127.0.0.1:8080/api'
$csrf = Invoke-RestMethod "$base/auth/csrf" -SessionVariable session
$csrf.headerName
(Invoke-WebRequest "$base/auth/me" -WebSession $session -SkipHttpErrorCheck).Content
(Invoke-WebRequest "$base/patients" -Method Post -WebSession $session -SkipHttpErrorCheck).Content
$headers = @{'X-XSRF-TOKEN' = $csrf.token}
(Invoke-WebRequest "$base/patients" -Method Post -WebSession $session -Headers $headers -SkipHttpErrorCheck).Content
(Invoke-WebRequest "$base/patients" -Method Post -Headers $headers -SkipHttpErrorCheck).Content
```

预期依次为 `X-XSRF-TOKEN`、401 `AUTH_REQUIRED`、403 `CSRF_INVALID`、401 `AUTH_REQUIRED`、403 `CSRF_INVALID`。同一会话携带有效令牌时通过 CSRF 校验，但尚未登录。最后一次请求只带令牌，缺少原会话，因此被拒。令牌由服务端 Session 保存，前端从 JSON 取值。Session 空闲 30 分钟失效，会话 Cookie 使用 HttpOnly 和 SameSite=Lax。T-017 登录成功后须更换 Session ID 并刷新令牌，FE1 重新调用取令牌接口。详见 [T-003 §2.6](../docs/week1/T-003-授权交换与环境核查.md)。

### 配置与迁移

[application.properties](src/main/resources/application.properties) 读取进程环境变量。默认 AD_SCALE_DB_HOST 为 127.0.0.1，AD_SCALE_DB_PORT 为 3306，AD_SCALE_DB_NAME 为 ad_scale，AD_SCALE_DB_USER 为 ad_scale_app。密码无默认值。可通过 SERVER_PORT 更换 8080 端口，AD_SCALE_UPLOAD_DIR 指定附件目录，HTTPS 部署设置 AD_SCALE_COOKIE_SECURE=true。不会自动加载 .env。

数据库结构变更由两名后端协调编号，依次放入 `db/migrations/NNN_description.sql`。空库只可完成启动检查。新增脚本后由迁移账号在目标库显式按编号执行，例如在 MySQL 客户端从 backend 目录运行 `SOURCE db/migrations/010_accounts_patients.sql`。逐次记录库名、编号、校验值、执行人、时间及结果。失败先核查已生效的 DDL，已应用版本以新脚本修正。虚构种子在结构完成后按场景单独执行。后续业务按需授予应用账号相应表的数据操作权限。

### 本地验证记录 · 2026-12-16

- Windows，Temurin 21.0.13.1+2 LTS，Wrapper 启动 Maven 3.9.11，Connector/J 9.6.0。上述 clean package 成功，BootstrapTest 通过 1 项测试，覆盖取令牌、匿名访问、无令牌及有效令牌下的匿名写请求。
- 本机默认 3306 未提供应用密码，未验证该实例登录。另用本机 MySQL 8.4.13 在 127.0.0.1:33384 建立隔离的 ad_scale 空库，以仅有该库 SELECT 权限的 ad_scale_app 启动上述 JAR。设置 AD_SCALE_DB_PORT=33384、SERVER_PORT=18085，日志确认 MyBatis 检查通过，实际请求 GET /api/auth/csrf 返回 X-XSRF-TOKEN。两个临时进程已停止，临时库已清理。

### 合并基线后的本地复验 · 2026-12-16 16:17

基于 `baa8804` 重新执行以下步骤。首次沙箱内测试遇到 Mockito 的 JVM 附加管道访问错误，随后在沙箱外使用本机依赖缓存离线完成复验。

1. `.\mvnw.cmd -o -B -ntp clean package` 成功。BootstrapTest 运行 1 项，失败、错误和跳过均为 0，新增跨会话令牌和令牌 Cookie 缺失断言。
2. 重新创建本机隔离实例，执行 `mysql -h 127.0.0.1 -P 33384 -u ad_scale_app -p ad_scale -e "SELECT VERSION(), DATABASE(), @@collation_database"` 对应的查询，结果为 `8.4.13 / ad_scale / utf8mb4_0900_ai_ci`。应用账号只授予该库 SELECT 权限。
3. 设置 AD_SCALE_DB_PORT=33384、SERVER_PORT=18085 和临时应用密码，按上文启动 JAR。日志显示 `Database check passed: MySQL 8.4.13`。将检查脚本的端口改为 18085，取令牌成功，其余四次请求依次返回 401、403、401、403，业务码均符合预期。临时服务已停止，临时数据目录已清理。

本轮验证覆盖本机隔离 MySQL 上的实际连接和 HTTP 请求，未使用已有 3306 实例的凭据。BE2 后续复核见本文开头，T-014 状态见[任务表](../docs/week1/next-steps.md)。

## 模块与负责人

| 业务包 | 主责 | 职责 |
|---|---|---|
| `assessments`、`scales`、`records` | BE1 | 评估、量表版本、答案、校验、草稿、提交复核及修改记录 |
| `auth`、`patients` | BE2 | 登录、医院与患者授权、患者档案 |
| `attachments`、`reports`、`exchange` | BE2 | 附件、查询统计、导入导出及冲突处理 |
| `common` | 每个共享任务指定一人主责，另一人评审 | 少量配置、错误处理和共享工具 |

包位置为 `src/main/java/org/adscale/`，Mapper XML 在 `src/main/resources/mapper/`，测试在 `src/test/java/org/adscale/`。暂不为每个模块生成空的 Controller／Service 等类。

## 开工顺序与协作

先阅读 [功能需求](../docs/week1/requirements.md) 和 [任务表](../docs/week1/next-steps.md)。BE1 是唯一后端工程初始化负责人，BE2 协作并负责数据库环境与脚本约定；两人共同维护一个服务和一套数据库。

BE1 组织数据关系和接口确认，BE2 提供统一授权能力，两人各自接入自己的接口。导入必须调用统一保存校验，不能直接绕过 BE1 的业务规则写答案。

构建生成物留在 `target/`。运行数据库、上传文件和备份统一放到被忽略的 `runtime/`、`uploads/`、`backups/` 等目录。不要提交口令和运行数据。

## T-024 附件存储与升级

空库按 001–003、010–015 执行。已应用 014 的库先停写并备份，再由迁移账号执行 [015_attachment.sql](db/migrations/015_attachment.sql)。本次只新增 `attachment` 表。应用账号需要此表的 SELECT、INSERT 和旧表 `mmse_evidence` 的 SELECT 权限。撤回未引用上传还需要读取 `scale_record_change`、`scale_submission`，并在这两张附件表上单独授予 DELETE 权限。已应用 015 的库只需核对授权。

```sql
GRANT DELETE ON ad_scale.attachment TO 'ad_scale_app'@'localhost';
GRANT DELETE ON ad_scale.mmse_evidence TO 'ad_scale_app'@'localhost';
```

撤回时，服务锁定答卷并检查当前草稿、历次保存的字段变更和全部提交快照。只有从未被引用的上传可撤回。旧附件随事务删除，目录文件在元信息删除提交后清理。若清理失败，名额已释放，按日志中的 UUID 与元信息核对残留文件。

启动前将 `AD_SCALE_UPLOAD_DIR` 指向持久化的私有目录。默认 `./uploads` 相对服务工作目录解析，首次写入时自动建目录。只允许服务账号读写，禁止把该目录映射为静态资源。更换路径前先停写并复制原目录。每个新文件以服务端 UUID 命名，数据库记录同名 ID、所属记录、原文件名末段、类型、长度、SHA-256、上传账号与时间。医院、患者和评估经记录外键确定。

备份时暂停写入，同批保存数据库、附件目录、量表配置和应用版本。恢复到隔离环境后，对照 `SELECT attachment_id, byte_count, sha256 FROM attachment` 逐文件核对，再用授权账号抽查新旧附件。数据库回滚会触发本次新文件清理。异常断电可能遗留无元信息的文件，停写后核对并隔离，勿直接删除。已有新附件时，单独回退旧版服务将无法读取这些文件。

复验使用下节的构建命令和 `python -B tests/tools/check_t017_mysql.py --mmse`，也可用 `--exchange` 一并回归两院交换。见 [T-024 验证记录](../docs/testing/t024-attachments.md)。

## T-021 跨院交换与升级

当前版本的历史查询和导出需要 [014_exchange.sql](db/migrations/014_exchange.sql)。从 T-018 升级时先补 014，再按上节完成 015。执行 014 后确认四张 InnoDB 表和唯一键均已建好再启动新版。应用账号沿用本地业务读写权限，对新增四表授予 SELECT、INSERT，对 `exchange_identity`、`exchange_conflict` 另授 UPDATE。记录库名、时间、执行人、脚本校验值和结果。014 不修改既有表，MySQL DDL 不随业务事务回滚。中途失败时核查已建对象并补齐，或恢复备份。已有导入数据时需同时恢复本地记录及来源映射，不能只删交换表或切回把导入数据视为本地数据的旧版。

在仓库根目录执行以下命令。需 Java 21、Python 3、MySQL 8.4 的 `mysql` 和 `mysqld` 在 PATH 中。脚本自建临时库、使用真实登录与 CSRF、重启应用，退出后清理，不连接工作站原有实例。

```powershell
Set-Location backend
.\mvnw.cmd -B -ntp clean verify
Set-Location ..
python -B tests/tools/check_t017_mysql.py --exchange
```

`--exchange` 包含 `--mmse`。有统一结果 v1.0.0 原包时可追加 `--results-zip <zip路径>`。接口范围见 [API §4.2](../docs/week1/api.md#42-导入导出与冲突)，字段对应、实际结果和 T-022 复验步骤见 [T-021 验证记录](../docs/testing/t021-exchange.md)。

## T-026 批量交换、去重与冲突处理

批量导出、CSV 统计导出、冲突查询和人工决议需要 [017_exchange_resolution.sql](db/migrations/017_exchange_resolution.sql)。在 T-021 的 014 之上执行，**执行期间须暂停导入**。017 只改 `exchange_conflict`：新增 `existing_content`、`resolution`、`reason`、`resolved_by`、`resolved_at` 五列，并把 T-021 已保留在 `exchange_identity.source_snapshot` 的既有版本回填到 `existing_content`，回填后改为 `NOT NULL`。已有冲突记录的回填按 `existing_hash = content_hash` 匹配，未匹配的冲突需人工核对后再启用。017 还把原“身份 + 来件指纹”唯一索引收窄为只约束未决冲突（`open_incoming_hash` 生成列与 `uq_exchange_conflict_open`），使已决议来件可以再次登记为新的待处理冲突并保留历史决议。017 不修改其他表，MySQL DDL 不随业务事务回滚。中途失败时核查已建对象并补齐，或恢复备份。

应用账号沿用 T-021 的授权，另需 `exchange_conflict` 的 UPDATE（写入决议）和 `exchange_identity` 的 UPDATE（采纳来件）。记录库名、时间、执行人、脚本校验值和结果。

在仓库根目录执行以下命令。需 Java 21、Python 3、MySQL 8.4 的 `mysql` 和 `mysqld` 在 PATH 中。

```powershell
Set-Location backend
.\mvnw.cmd -B -ntp clean verify
Set-Location ..
python -B tests/tools/check_t017_mysql.py --exchange
```

`--exchange` 在 T-021 交换检查和重启复测之后调用 [T-026 检查](../tests/tools/check_t026_exchange.py)，覆盖批量去重、冲突双快照、基线刷新、已决议来件重放、修订号校验、省略答案替换、待复核与已通过保护、多院本地优先去重、CSV 患者列与文本编码、JSON 分包往返。本地已有服务占用 `backend/target` 时，用 `--backend <隔离目录>` 指向独立构建。接口范围见 [API §4.2](../docs/week1/api.md#42-导入导出与冲突)，实际结果见 [T-026 验证记录](../docs/testing/t026-exchange.md)。

## T-018 MMSE 首次生效

首轮使用 `MMSE` 版本 `1`、规则 `ad-course-mmse-v1`。后端从[统一 API](../docs/week1/api.md#2-接口目录)的评估创建、草稿、提交、复核入口提供服务。提交会保存不可变快照。医生通过当前快照时，复核结论、本地状态和两张公共结果表在同一 MySQL 事务落库。待复核或已退回的答卷在首次通过前没有公共记录。同一操作者重放相同提交或复核请求时，已完成的当前操作返回 `200` 及原 ID。

### 建库和运行

1. 在同一个 MySQL 业务库使用迁移账号执行 [001_assessment_mmse.sql](db/migrations/001_assessment_mmse.sql)、[002_scale_record_change.sql](db/migrations/002_scale_record_change.sql) 和 [T-017 的 010 至 013 迁移](../docs/week2/T-017.md)。已经执行 001 的库只补 002。013 与 v1.0.0 原包的 `mysql.sql` 一致，已安装同版公共表时沿用它们。应用账号需要查询和写入业务表，变更日志只需追加权限。
2. 正式会话经 T-017 的 `PatientMmseAccess` 检查患者可见性、医院归属、账号角色、操作和字段权限，并取得稳定医院编码和脱敏患者标识。T-018 对照已有记录的医院编码和脱敏标识，任一不一致均返回 `404`。独立 JUnit 库测试使用测试源码内的虚构会话和授权，应用 JAR 内只包含正式实现。
3. 在独立测试库配置 `AD_SCALE_DB_*` 后，从 `backend/` 运行 `mvnw.cmd -B -ntp verify`。启用真实数据库用例需设置 `AD_SCALE_MMSE_TEST=isolated`。该用例走真实 HTTP、Session、CSRF 和 MySQL，会临时加一条 CHECK 来验证写入失败后的事务回滚，因此只在可丢弃的空测试库运行。
4. 保留测试数据，另起有创建临时表权限的 MySQL 连接，对同一测试库执行 v1.0.0 的 `verify-mysql.sql`。确认业务表有数据且问题查询返回零行。

量表记录 ID 直接作为稳定的公共 `response_id`，公共修订号从 `1` 开始。MMSE 30 项评分映射为 `mmse / score_01` 至 `score_30`。实际 0 分是 JSON 数字 `0`，无法完成写 `unable` 和 SQL `NULL`。原答、观察和学习重试记录保留在本地，公共字典无对应项。30 项均有有效数字时，汇总为公共 `mmse / total`。首轮采用只读的 `APPROVED` 状态。

历史筛选与首次生效的 MMSE 公共日期均按 Asia/Shanghai 计算。已保存的旧草稿在首次生效时从原评估时间计算日期。已经生效的公共结果仍按当前只读流程处理。

每次成功保存、提交或复核，都在业务事务内追加一条 `scale_record_change`。以记录和修订号定位操作人、时间、前后状态和字段变化，提交与复核可通过提交 ID 关联快照。失败和幂等复验不增加日志。002 生效后开始留痕，历史版本没有逐次记录的旧数据不补造。日志仅保存在本组业务库，供授权审计使用。

代表量表、档案与证据的后续实现见 [T-018 扩展](#t-018-代表量表档案与-mmse-证据)。页面联调及业务验收仍按 T-022 安排。

### 首轮实测 · 2026-12-23

- 在 MySQL 8.4.11 隔离库用一份虚构 MMSE 答卷验证保存、回读、缺项提交拒绝、退回、修订再提交和复核。复核通过前两张公共表均为 0 行。通过后为 1 条主记录和 30 条逐项明细，与通过快照逐项相符。第 1 项为实际 0 分，第 2 项为明确无法完成，未生成总分。
- 强制第 2 项明细违反测试约束后，复核返回 `500`，复核结论未提交，状态仍为待复核，修订号不变，两张表仍为 0 行。撤掉测试约束后并发复核分别返回 `201` 和 `200`，两次返回同一复核 ID。
- Maven `verify` 运行 2 项测试，失败、错误和跳过均为 0。另起 MySQL 连接执行同版 `verify-mysql.sql`，所有问题查询返回 0 行。

### 脱敏患者标识回归 · 2026-12-23

访问已有 MMSE 记录时，服务端核对记录保存的医院编码和脱敏患者标识，两项均需与本次授权一致。在 MySQL 8.4.11 隔离库使用同院且具备医务权限的测试会话，仅改变授权中的脱敏患者标识。详情、配置、保存、提交、快照和复核六个入口均返回 `404 NOT_FOUND`。原修订号未变，未生成提交、复核或公共结果。正确标识的会话仍可完成原有流程，公共表最终为 1 条答卷、30 条明细。独立 MySQL 连接运行 v1.0.0 `verify-mysql.sql` 返回零行问题。

### T-017 正式授权组合复验 · 2026-12-23

以 [#34 合入主干的提交](https://github.com/ma-yinuo/ad-scale/commit/6ad6e5492fd1c26f9aad567aab90ec0add318814)为基线，在 MySQL 8.4.11 隔离库运行 `python -B tests/tools/check_t017_mysql.py --mmse --results-zip <v1.0.0-zip>`，206 次请求全部通过。使用 T-017 正式接口登录、建档和授权，核对患者标识不一致时历史入口隐藏记录，详情和写入返回 `404`。匹配时验证了草稿、退回再提交、复核失败回滚、成功与重试、应用重启回读。公共结果为 1 条主记录、30 条评分明细，保留实际 0 分及明确无法完成，原版 `verify-mysql.sql` 在独立连接返回 0 行问题。页面验收由 T-022 执行。

另在独立 MySQL 库启用 `AD_SCALE_MMSE_TEST=isolated` 执行 Maven `verify`，14 项 JUnit 全部通过，无跳过。测试确认标识不一致的六个入口均返回 `404` 且无写入。

### BE2 评审补正复验 · 2026-12-23

- T-017 正式会话的 206 次 HTTP 检查全部通过。跨上海零点的请求与历史筛选、公共日期一致。故障注入使复核、变更日志与结果回滚，正常重试仍只落一份。独立运行同版 `verify-mysql.sql` 返回零行问题。
- 启用 `AD_SCALE_MMSE_TEST=isolated` 后，Maven `verify` 运行 15 项 JUnit，全部通过。覆盖重复项关闭、重开、字段前后值留痕和跨时区日期。两份虚构答卷分别产生 30 和 31 条明细。30 个有效分项的答卷在快照和公共 `mmse / total` 中均为 29 分。另开连接对这两份答卷运行原版校验，返回零行问题。

### 验收补正复验 · 2026-12-23

- 字段口径在 [T-011 汇总说明](../docs/week1/T-011-字段汇总说明.md) 和 [接口约定](../docs/week1/api.md#33-mmse-重复呈现与日期) 中明确：字典保留 65 条 MMSE 源字段；首轮配置 67 项 = 已实现的 64 条源字段（不含留待附件的 `mmse.item_30.evidence`）+ 3 个本地 `repeat_presented` 控制项。控制项不登记为源题字段，不单独授予权限。
- [T-017 交接说明](../docs/week2/T-017.md#3-be1-交接) 已同步 67 项配置口径和重试控制项范围。#33 携带的 T-017 共享改动包括 `HistoryController` 的上海日期口径、`check_t017_mysql.py` 的组合回归、`api.md` 和 `backend/README.md`，由 T-017 负责人复核。
- `python -B tests/tools/check_t017_mysql.py --mmse` 在 MySQL 8.4.13 隔离库通过 **221 次** HTTP 检查。新增账号只获 `mmse.item_11.retries` 授权：配置只返回该重试字段及其控制项，控制项可从修订 0 写入并在启用后写回重试列表；同一账号写评分仍为 `403`，撤销后详情为 `404`。原有审核、公共结果和重启回读断言继续通过。
- `mvnw.cmd -B -ntp clean package` 运行 15 项 JUnit，2 项隔离库用例跳过、无失败。本补正未修改后端 Java，隔离库用例沿用 #33 `a56a0fe` 的通过记录。

## T-018 代表量表、档案与 MMSE 证据

在同时具有 001、002 及 T-017 010 至 013 的同一业务库补跑 [003](db/migrations/003_assessment_profile_and_evidence.sql)。新的档案快照、复用来源和附件表由本迁移提供，原 MMSE v1 评估和既有快照继续回读。应用账号需要评估表的新列读写权限，并获 `mmse_evidence` 的 SELECT、INSERT。按同库迁移约定执行与记录。

### 版本与代表字段

- 配置发布文件位于 [resources/scales](../resources/scales)，随构建进 JAR。创建时固定 `scaleCode`、`scaleVersion` 和 `ruleVersion`，详情、配置及保存校验均取记录绑定的版本。
- SCD-Q9 v1 覆盖九道题及按 MAT-T009-02 汇总。FAQ v1 覆盖十项、提供者、知情者关系和总分，主动 `NA` 可提交。FAQ 只有十项均为数值时才计算总分。
- 基本资料 v1 提供年龄、出生日期、身高、教育年数及职业代表字段。病史 v1 提供高血压病史及病程、B12 及其补充项。条件关闭时追问退出当前数据，重新开启时为空。普通字段走 EDIT，家属仍按既有白名单及患者授权，正式提交须获医务 SUBMIT。
- SCD-Q9、FAQ 与 MMSE 在通过时各自同步公共结果。同一次评估同时选基本资料和病史时，两份本地记录分别复核，最后一份通过时以基本资料记录 ID 发布一份公共 `baseline_profile`。只选基本资料可独立发布。只选病史可本地复核，病史代表字段没有公共核心字段，公共库无单独的病史答卷。出生日期留在本地。

### 档案与证据

创建时可确认复用档案出生日期或评估年龄，也可明确选择同院同患者、同版本且已通过的既往记录字段。旧值与来源快照留存，后续修改档案不影响已建立的评估。请求形状、条件和授权见 [API §3.4](../docs/week1/api.md#34-代表量表档案复用与-mmse-证据)。

MMSE v2 增加可选的 `mmse.item_30.evidence`。原 MMSE v1 保持原字段与规则。首轮证据仅接纳至多 1 MiB 的 PNG/JPEG，每条记录最多 8 个文件，通过同记录关联和医务权限校验（同一附件接口也接收录音，见下文 T-024 扩展）。T-024 起新附件写入私有目录，仍可读取 003 的 MySQL 存量附件，公共表只写评分。更正与作废按既有约定另做；其余全量字段和页面验收继续按 T-023 和 T-022 跟踪。

### T-023 基本资料与既往史 v2

- 新建评估默认使用 `DEMOGRAPHICS/2` 和 `MEDICAL-HISTORY/2`，规则版本为 `ad-course-main-records-v2`。已有记录继续按绑定版本加载，无需数据库迁移。先更新后端，再部署默认选择 v2 的前端。
- 基本资料 19 项中，16 项进入评估配置，微信和两个电话由患者档案管理。A1 和 A10 从建评估时的档案生成只读快照，A3 沿用出生日期确认方式。联系方式和出生日期不写入公共结果。
- A9.2 使用升序整数数组，互斥原码 6 保存为 `ANSWERED/[6]`，公共结果使用 v1.0.0 的字符串编码数组。既往史两位年份在本地保留前导零，公共结果按字段字典写入数字。
- 家属仅能编辑获授权的基本资料字段，无既往史访问权或提交权。关闭跳题后旧值退出有效数据，重新打开时需重新填写。


### 扩展复验 · 2026-12-24

- 隔离 MySQL 8.4.11 上启用 `AD_SCALE_MMSE_TEST=isolated` 运行 Maven `clean verify`，15 项 JUnit 全部通过。另行核对 35 个代表字段的原件定位、规则版本和适用的公共字段，现有字典合并测试 9 项通过。
- 在另一套隔离库运行 `python -B tests/tools/check_t017_mysql.py --mmse --results-zip <v1.0.0-zip>`，300 次正式会话 HTTP 检查全部通过。覆盖 SCD-Q9 半分、FAQ 主动 NA 和 0 分、A/B 条件及合并发布、档案更改后旧快照保持、明确复用、证据格式与跨记录关联拒绝、MMSE v1/v2 重启回读。独立运行同版 `verify-mysql.sql` 返回零行问题。

### T-023 第二批量表部署

部署包含 GDS、HAMA、HAMD、ESS v1 的后端前，对已有库应用 [016_selected_rating.sql](db/migrations/016_selected_rating.sql)，再发布前端。该迁移仅给 `scale_submission` 增加可空的 HAMD 评定选择列，原有答卷及快照无需重写。若库尚未建好，应先执行 001–003、010–014 及目标版本已交付的其他迁移。

接口及权限见 [API §3.5](../docs/week1/api.md#35-gdshamahamdess-v1)。用 `python -B tests/tools/check_t017_mysql.py --exchange --results-zip <v1.0.0 原包>` 在临时 MySQL 库跑四表和旧流程回归。

### T-023 第三批量表（ECOG、RBDSQ、SCENARIO、HANDEDNESS、NPI、PSQI）

第三批无新增数据库迁移，直接复用既有表结构和版本化配置加载。接口、权限及边界规则见 [API §3.6](../docs/week1/api.md#36-ecogrbdsqscenariohandednessnpipsqi-v1)。运行 `backend/mvnw test` 执行 `ScaleRulesTest` 边界单测，运行 `python -B tests/tools/check_t017_mysql.py --exchange` 在临时 MySQL 库执行全流程回归。

### T-023 第四批量表（LIFESTYLE、MAIN-COVER、SCD 访谈、现病史、化验、标志物、诊断、随访）

第四批无新增数据库迁移。接口、权限、多级级联及公共结果合并见 [API §3.7](../docs/week1/api.md#37-lifestylemain-coverscd-访谈现病史化验标志物诊断随访-v1)。运行 `backend/mvnw test` 执行 `Batch4RulesTest`，运行 `python -B tests/tools/check_t017_mysql.py --exchange --results-zip <v1.0.0 原包>` 执行全流程及公共表校验。

### T-023 第五批量表（VFT、STT、ADAS-Cog、CDR、LOGICAL-MEMORY、MOCA-B、AVLT、BNT、MES）

第五批无新增数据库迁移，补齐全部剩余 9 张复杂临床量表（至此 33 个模块 1,111 个源字段全部覆盖；`ADAS-Cog` 另含 7 个本地辅助字段，共 20 定义字段 / 88 实例）。接口及规则见 [API §3.8](../docs/week1/api.md#38-复杂临床量表vftsttadas-cogcdrlogical-memorymoca-bavltbntmes-v1)。运行 `backend/mvnw test` 执行 `Batch5RulesTest`，运行 `python -B tests/tools/check_t017_mysql.py --exchange --results-zip <v1.0.0 原包>` 执行全流程及公共表校验。

## T-024 扩展 · 录音与转写

PR #57 的同源接口由 Spring Boot 提供。即时转写使用 `POST /speech/transcribe?item=11`，播报使用 `GET /api/speech/tts`、`/api/speech/manifest` 和 `/api/speech/health`。请求与错误码见 [API §3.9](../docs/week1/api.md#39-录音与转写t-024-扩展)，部署、限流与离线策略见[语音联调说明](../docs/week2/T-024-语音联调.md)。

**录音**沿用 T-024 的附件存储（`attachment` 表，见 [API §3.4](../docs/week1/api.md#34-代表量表档案复用与-mmse-证据)）。**语音转写**通过独立代理接入（见 [API §3.9](../docs/week1/api.md#39-录音与转写t-024-扩展)）。转写结果只返回文本，不落库；录音与转写不进入公共结果或交换。录音被显式配置 `attachmentKind: AUDIO` 的 `ATTACHMENT` 字段引用时，附件 ID 随答案进入草稿和提交快照（与图片证据一致）。

### 迁移与授权

已有库先停写并备份，再执行 [018_attachment_audio.sql](db/migrations/018_attachment_audio.sql)。迁移仅替换 015 或旧版 018 的媒体与大小约束，同一次 `ALTER TABLE` 中限制 PNG/JPEG ≤1 MiB、音频 ≤20 MiB，可重复执行。若曾运行实验版，`voice_recording` 表及原文件保留，新接口不会自动迁移或读取这些数据。请单独备份并核对历史录音，恢复时同步恢复数据库和文件。应用账号沿用 T-024 的 `attachment` 权限（`SELECT`、`INSERT`、`DELETE`），无需新增表授权。

`AD_SCALE_UPLOAD_DIR` 同时保存 T-024 的图片证据和录音，二者都是 UUID 文件；备份、恢复和文件核对须同时包含数据库、附件目录、量表配置和模型目录。图片限额为每条记录 8 个、单文件 ≤1 MiB；录音为每条记录 64 段、单段 ≤20 MiB，图片与录音分别计数。录音不要求量表配置 `ATTACHMENT` 字段（记录级证据），图片上传要求存在图片附件字段。`ATTACHMENT` 默认 `attachmentKind: IMAGE`，MMSE 临摹题只接受同记录的 PNG/JPEG。未引用录音按 T-024 规则查询与撤回，录音不进入 `mmse_evidence` 表。备份/恢复顺序与进程守护要求见 [services/speech-stt/README.md](../services/speech-stt/README.md#部署备份与恢复)。

### 识别服务与配置

语音识别是独立 Python 进程，默认 `http://127.0.0.1:8090`，只监听本机且没有鉴权；**不得直接暴露到公网**。启动、模型权重放置、依赖和模型性能见 [services/speech-stt/README.md](../services/speech-stt/README.md)。Java 后端通过 `POST /api/scale-records/{recordId}/speech/transcribe` 校验会话、CSRF、记录可见性和 `READ_EVIDENCE`+（`ASSESS_EVIDENCE` 或 `REVIEW`）后转发原始音频。

```powershell
cd services/speech-stt
python -m pip install -r requirements.txt
python server.py
```

后端配置：`AD_SCALE_STT_URL`（默认 `http://127.0.0.1:8090`）、`AD_SCALE_STT_TIMEOUT_MS`（默认 `120000`）。识别服务未启动、超时或异常时后端返回 `503 SPEECH_UNAVAILABLE`，记录和草稿不变，页面可继续键盘填写。模型权重目录 `services/speech-stt/models/` 不入库；部署时由 BE2 单独准备并备份说明。

### 接口与验证

- 录音上传、列表与撤回：使用 T-024 附件接口 `POST /api/attachments`、`GET /api/scale-records/{recordId}/attachments`、`GET /api/attachments/{attachmentId}[/content]`、`GET /api/scale-records/{recordId}/attachments/unreferenced`、`DELETE /api/scale-records/{recordId}/attachments/{attachmentId}`。录音支持 webm/ogg/mp4/wav/mp3，单段 ≤20 MiB、每条记录最多 64 段；仅草稿/退回可上传，要求 `ASSESS_EVIDENCE`，读取要求 `READ_EVIDENCE`。图片与录音共用接口和权限规则，配额分别计数（图片 8 个、录音 64 段）。
- 转写：`POST /api/scale-records/{recordId}/speech/transcribe`，原始音频请求体（非 multipart）。成功返回 `text`/`language`/`durationSeconds`/`provider`；结果不落库，由调用方回填答案后走正常保存接口。无法解码 422、超限 413、服务不可用 503。
- `backend/mvnw test` 包含 `VoiceAudioTest`、`EvidenceFileTest`、`HttpSpeechClientTest`、`SpeechAccessTest`；`services/speech-stt` 下执行 `python -m unittest test_server -v`（13 项，不加载真实模型）。`python -B tests/tools/check_t017_mysql.py --speech` 使用临时 MySQL 和固定 STT stub，覆盖音频附件上传/列表/回读/删除/未引用释放、格式/大小/配额、会话/CSRF、记录权限、审批状态、STT 停服、文件损坏/缺失、公共结果隔离及既有回归；本机正式链路验收记录见 [T-024 语音扩展验证记录](../docs/testing/t024-speech.md)。

当前 T-024 扩展只交付 BE2 后端与 STT 服务；9 张复杂量表的页面接入、附件字段配置和前端直接调用仍由 BE1/FE2 在 T-028 后续完成。
