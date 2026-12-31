# T-034 同源部署与恢复试运行

适用于本机课程演示，使用虚构数据。BE2 的[试运行记录](../docs/testing/t034-deployment.md)对应 REQ-014、REQ-015。FE2 可按第 1、2 节复验，需保留演示数据时继续第 3、4 节。冻结后的独立部署由 T-036 验收。

## 1. 构建一个同源 JAR

以下命令从仓库根目录在 PowerShell 7 执行。需要 JDK 21（`JAVA_HOME` 与 PATH 中的 `java` 一致）、Node 24、npm 11。首次构建需要访问 npm 和 Maven 仓库。核对 [配置示例](.env.example)，这里直接设置进程变量，Spring Boot 不自动加载该文件。

```powershell
java -version
node --version
npm.cmd --version
$env:VITE_CLINIC_DEMO='false'
$env:VITE_ENABLE_CLINIC_SERVICES='false'
$env:VITE_ENABLE_ORDINARY_SCALES='true'
$env:VITE_ENABLE_COMPLEX_DRAFTS='true'
Push-Location frontend
try {
    npm.cmd ci --no-audit --no-fund
    if ($LASTEXITCODE) { throw 'npm ci failed' }
    npm.cmd run build
    if ($LASTEXITCODE) { throw 'Vite build failed' }
} finally { Pop-Location }
Push-Location backend
try {
    .\mvnw.cmd -B -ntp -Psame-origin clean package
    if ($LASTEXITCODE) { throw 'Maven build failed' }
} finally { Pop-Location }
$jar = (Resolve-Path deploy/target/ad-scale-0.1.0-SNAPSHOT.jar).Path
Get-FileHash $jar
```

- 前端依赖见 [package-lock.json](../frontend/package-lock.json)，后端见 [pom.xml](../backend/pom.xml) 和 [Wrapper](../backend/.mvn/wrapper/maven-wrapper.properties)。候选包显式开启普通表和复杂表新建，沿用 T-030 复验设置，不改变前端默认值。使用干净的构建环境，清除本地 Vite 版本覆盖。不要将口令放入 `VITE_*`。
- 先生成 `frontend/dist`，再由 `same-origin` 将入口、静态资源、复杂表及其依赖的原型页复制到 JAR 内的 `BOOT-INF/classes/static/`。量表来自 `resources/scales/*.json`，打入 `BOOT-INF/classes/scales/`。修改前端或配置后重新构建、复验。仅运行普通后端打包命令不会包含页面。
- 启动时只需 JAR、已迁移的 MySQL、应用配置和独立可写的附件目录。浏览器通过同一端口访问页面和相对地址 `/api`，无需 Vite 或额外代理。可选语音服务另见 [T-024](../docs/week2/T-024-语音联调.md)。

## 2. 一条命令演练保存、备份与恢复

另需 Python 3.12 和 MySQL 8.4 的 `mysqld`、`mysql`、`mysqldump` 在 PATH。保留第 1 节的 dist 和 JAR。

```powershell
python -B tests/tools/check_t034_deployment.py
```

[脚本](../tests/tools/check_t034_deployment.py)只在 `deploy/runtime/` 下创建临时目录，两次使用独立数据目录、随机本机端口和临时密码。先在空库执行全部迁移及虚构种子，访问页面并通过真实接口保存 MMSE v2、0 分与 PNG。停止 Java 后导出单库、复制附件和 JAR，关闭源实例。在第二个空实例导入备份，使用另一附件目录和备份 JAR 登录，比对记录、配置和文件。出现 `T-034 same-origin deployment and isolated restore passed` 且退出码为 0 才算通过。结束后自动清理演练数据。

## 3. 保留一套本机演示环境

**仅限新建的独立演示库**。由数据库管理员在仓库根目录运行 `mysql --default-character-set=utf8mb4 -h127.0.0.1 -P3306 -u root -p`，先核对目标实例。下列语句分步执行，任一步报错立即停止。新密码由 MySQL 返回，私下保存。已存在的库或账号不要重建。

```sql
SELECT VERSION(), @@hostname, @@port;
CREATE DATABASE ad_scale_demo CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE ad_scale_demo;
SOURCE backend/db/migrations/001_assessment_mmse.sql
SOURCE backend/db/migrations/002_scale_record_change.sql
SOURCE backend/db/migrations/003_assessment_profile_and_evidence.sql
SOURCE backend/db/migrations/010_accounts_patients.sql
SOURCE backend/db/migrations/011_account_session_version.sql
SOURCE backend/db/migrations/012_patient_public_id.sql
SOURCE backend/db/migrations/013_public_results_v1_0_0.sql
SOURCE backend/db/migrations/014_exchange.sql
SOURCE backend/db/migrations/015_attachment.sql
SOURCE backend/db/migrations/016_selected_rating.sql
SOURCE backend/db/migrations/017_exchange_resolution.sql
SOURCE backend/db/migrations/018_attachment_audio.sql
SOURCE backend/db/migrations/019_attachment_video.sql
SOURCE backend/db/seeds/t034-demo.sql
CREATE USER 'ad_scale_demo_app'@'localhost' IDENTIFIED BY RANDOM PASSWORD;
GRANT SELECT, INSERT, UPDATE ON ad_scale_demo.* TO 'ad_scale_demo_app'@'localhost';
GRANT DELETE ON ad_scale_demo.attachment TO 'ad_scale_demo_app'@'localhost';
GRANT DELETE ON ad_scale_demo.mmse_evidence TO 'ad_scale_demo_app'@'localhost';
```

Spring Boot 不自动迁移。登记库名、时间、执行人、编号、结果及 `Get-FileHash backend/db/migrations/*.sql`。升级已有环境先停写、备份，按登记只执行缺项。旧表映射和 013 同版跳过规则见 [T-017](../docs/week2/T-017.md)。迁移中断时检查已生效 DDL，保留错误记录，核对后补迁移或在隔离库恢复。不要整批重跑或清空数据库。

从根目录启动，保持窗口打开。Ctrl+C 停止服务。附件目录不得在 dist、静态资源目录或 Maven 构建目录下。

```powershell
$env:SERVER_ADDRESS='127.0.0.1'
$env:SERVER_PORT='18034'
$env:AD_SCALE_DB_HOST='127.0.0.1'
$env:AD_SCALE_DB_PORT='3306'
$env:AD_SCALE_DB_NAME='ad_scale_demo'
$env:AD_SCALE_DB_USER='ad_scale_demo_app'
$env:AD_SCALE_UPLOAD_DIR=Join-Path $PWD 'deploy/runtime/demo/uploads'
$env:AD_SCALE_COOKIE_SECURE='false'
$env:AD_SCALE_TTS_ALLOW_EDGE='false'
New-Item -ItemType Directory -Force -Path $env:AD_SCALE_UPLOAD_DIR | Out-Null
$env:AD_SCALE_DB_PASSWORD=Read-Host 'MySQL 应用账号密码' -MaskInput
try { java -jar deploy/target/ad-scale-0.1.0-SNAPSHOT.jar }
finally { Remove-Item Env:AD_SCALE_DB_PASSWORD -ErrorAction SilentlyContinue }
```

看到 `Database check passed` 后打开 [本机登录页](http://127.0.0.1:18034/login)，用虚构医生 `t034-doctor` 和测试口令 `T017-demo` 登录。建虚构患者，创建评估并保存草稿，刷新档案、退出重登后从历史打开。复杂表应由档案进入并带真实 recordId。此种子仅供本机空库，禁止用于共享或正式环境。HTTPS 环境设置 `AD_SCALE_COOKIE_SECURE=true`。

## 4. 备份及隔离恢复

停止全部写入进程，确认库名、运行中的 JAR 版本和附件路径。以下为第 3 节本机示例。仅用有权备份该库的账号，保存到受限的新目录，任一步失败则整组标记不可用。

```powershell
$ErrorActionPreference='Stop'
$backup = New-Item -ItemType Directory -Path ("deploy/backups/" + (Get-Date -Format yyyyMMdd-HHmmss))
mysqldump --no-defaults -h127.0.0.1 -P3306 -u root -p --single-transaction --hex-blob --no-tablespaces --set-gtid-purged=OFF --skip-add-drop-table --default-character-set=utf8mb4 "--result-file=$($backup.FullName)/data.sql" ad_scale_demo
if ($LASTEXITCODE) { throw 'Database dump failed' }
Copy-Item -LiteralPath $env:AD_SCALE_UPLOAD_DIR -Destination "$backup/uploads" -Recurse
Copy-Item -LiteralPath deploy/target/ad-scale-0.1.0-SNAPSHOT.jar -Destination $backup.FullName
Get-ChildItem $backup.FullName -File -Recurse | Get-FileHash | Select-Object Hash, @{n='File';e={[IO.Path]::GetRelativePath($backup.FullName,$_.Path)}} | Export-Csv "$backup/hashes.csv" -NoTypeInformation
```

备份清单另记 Git 提交、构建开关、MySQL 版本、迁移记录、源库名、附件根路径、备份时刻与下面查询的结果。JAR 保留当时的量表和规则，旧版 `mmse_evidence` 在 SQL 中，新版 `attachment` 必须配套 UUID 文件。口令另行保管。备份、日志、附件和运行配置不提交 Git。

```sql
SELECT (SELECT COUNT(*) FROM patient), (SELECT COUNT(*) FROM assessment),
       (SELECT COUNT(*) FROM scale_record), (SELECT COUNT(*) FROM attachment);
SELECT scale_code, scale_version, rule_version, COUNT(*) FROM scale_record
GROUP BY scale_code, scale_version, rule_version;
SELECT attachment_id, byte_count, sha256 FROM attachment;
```

1. 在不同的隔离实例新建空库 `ad_scale_restore`，字符集和排序规则同第 3 节。比对 `hashes.csv`，缺件或校验失败时停止。进入备份目录，连接该实例，例如 `mysql --default-character-set=utf8mb4 -h127.0.0.1 -P3307 -u root -p ad_scale_restore`。确认 `SELECT DATABASE(), @@port;` 且 `SHOW TABLES;` 为空后执行 `SOURCE data.sql`。备份含表结构，勿再次执行迁移或种子。
2. 为恢复库单独建立应用账号，按第 3 节授权并替换库名。复制备份里的 uploads 到新的空目录。把启动参数中的数据库端口、库名、账号、口令、附件绝对路径及 Web 端口换成隔离值，启动备份的 JAR。
3. 复跑上方查询，核对记录数量、量表及规则版本、文件字节数与 SHA-256。重新登录，打开同一患者、评估和附件链接。存在差异就保留现场，继续使用原环境，禁止覆盖原库和原附件。

## 5. 常见问题

| 现象 | 检查与处理 |
|---|---|
| npm 报 EPERM、Maven 无法删除 JAR | 检查占用文件的 Vite 或 Java 进程，协调停服后再构建。候选输出和普通后端分目录，运行时可复制 JAR 到独立版本目录 |
| 启动失败、接口提示配置不可用 | 查 Java 控制台、MySQL 日志、库名、8.4 版本、排序规则、账号权限与迁移记录。启动检查不保证业务表已齐全 |
| 登录页或刷新失败、请求 401/403 | 确认启动的是同源 JAR，检查入口文件、Session Cookie、HTTP/HTTPS 及登录后更新的 CSRF 令牌。不要关闭鉴权 |
| 附件 503、历史配置缺失 | 对照备份核查上传目录、读写权限、UUID、文件摘要和 JAR 版本。恢复同一批次文件，勿用空文件或新规则替换 |
