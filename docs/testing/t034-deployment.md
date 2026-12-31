# T-034 同源部署与隔离恢复试运行记录

2026-12-31，BE2 自测，待 FE2 复验。对应 REQ-014、REQ-015。基线 `main b74bd297819097b88a6f064fa0e82272982d36cd`（T-030 验收通过）加本分支改动。操作步骤见[部署说明](../../deploy/README.md)，构建与运行参数见[配置示例](../../deploy/.env.example)。

## 环境和执行命令

Windows，Temurin 21.0.13.1、Maven Wrapper 3.3.4 / Maven 3.9.11、Spring Boot 4.0.5、MyBatis Starter 4.0.0、Node 24.16.0、npm 11.13.0、Vite 8.4.4、Python 3.12.7、MySQL 8.4.13。使用本机缓存和项目锁文件，无新增依赖。

```powershell
# 本机将 JAVA_HOME 和 PATH 中的 java 从默认 JDK 8 临时切换到 JDK 21
$env:Path="$env:JAVA_HOME\bin;$env:Path"
Set-Location frontend
$env:VITE_CLINIC_DEMO='false'
$env:VITE_ENABLE_CLINIC_SERVICES='false'
$env:VITE_ENABLE_ORDINARY_SCALES='true'
$env:VITE_ENABLE_COMPLEX_DRAFTS='true'
npm.cmd install --prefer-offline --no-save --no-audit --no-fund
npm.cmd run build
Set-Location ../backend
.\mvnw.cmd -o -B -ntp -Psame-origin clean package
Set-Location ..
python -B tests/tools/check_t034_deployment.py
python -B tests/tools/check_t017_mysql.py --jar deploy/target/ad-scale-0.1.0-SNAPSHOT.jar --reports --speech
```

- 本机 `npm ci` 清理时原生模块被占用，报 EPERM。保留原进程，改用上面的安装命令，仍有旧缓存目录清理警告。核对本机实际安装的 77 个包版本与锁文件一致，锁文件无改动。vue-tsc 和 Vite 通过。全新环境按部署说明优先用 `npm ci`。
- 原 `backend/target` 的 JAR 被占用，Maven clean 失败。同源构建改用独立的 `deploy/target` 后打包成功，普通后端构建路径不变。本次候选 JAR 的 SHA-256 为 `cf90a00c3b9efead655005dbbadf17430f8bcd42dfc4a2cf47078a3e03a7d5e1`。这是当次备份标识，重打包后重新记录摘要。
- 打包时 JUnit 60 项通过，默认跳过 2 项。另建可丢弃的临时 MySQL 实例，执行全部迁移，仅在该实例另授测试账号对 `scale_result` 的 ALTER 权限，设置 `AD_SCALE_MMSE_TEST=isolated` 和对应 `AD_SCALE_DB_*` 后执行 `.\mvnw.cmd -o -B -ntp -Psame-origin test`。62 项通过，失败、错误、跳过均为 0。

## 数据和恢复结果

[试运行脚本](../../tests/tools/check_t034_deployment.py)使用随机环回端口。首次通过时源端口 63567，恢复端口 64573，两边库名均为 `ad_scale_test`，数据目录、密码、附件目录分别独立。执行 001–003、010–019 共 13 个迁移，逐个输出文件名及 SHA-256。仅源库执行[虚构种子](../../backend/db/seeds/t034-demo.sql)。启动参数为 `java -jar <候选或恢复的 JAR> --server.address=127.0.0.1 --server.port=<临时端口>`。

源端停止 Java 后，脚本用 `mysqldump --no-defaults -h127.0.0.1 -P63567 -uroot --single-transaction --hex-blob --no-tablespaces --set-gtid-purged=OFF --skip-add-drop-table --default-character-set=utf8mb4 --result-file=<临时备份目录>/data.sql ad_scale_test` 导出。复制附件目录及同批 JAR 后关闭源实例。确认另一实例业务库零表，使用 `mysql --no-defaults --connect-timeout=2 -h127.0.0.1 -P64573 -uroot -BN --default-character-set=utf8mb4 ad_scale_test` 从标准输入导入 SQL，恢复附件和 JAR，重新登录。脚本为临时实例生成口令，不读取开发库账号。

| 检查项 | 实测结果 |
|---|---|
| 页面及资源 | 源端和恢复端均可匿名 GET 首页、登录、档案深链接、交换与随访页。JS/CSS 与 dist 一致，MMSE、ADAS-Cog 页面含平台导航，BNT 图卡可读，MP4 范围请求返回 206 |
| 访问边界 | 匿名读取患者、附件内容、上传路径、未知 API 返回 401。登录后使用旧 CSRF 令牌退出返回 403，刷新令牌后正常写入 |
| 保存 | 建档、创建评估、上传 PNG 各返回 201。PATCH 保存 0 分及临摹附件返回 200。评估记录 ID 为 `7b94a248-4789-4c35-8651-c1d3ddb0c130` |
| 数据库 | 恢复前后患者、评估、量表记录、附件均为 1 / 1 / 1 / 1。历史、详情和配置响应相同，修订号 1，0 分仍为 0 |
| 文件及配置 | 附件 `b25a09b7-090f-4447-965c-c5c2f75d8f2c` 仍关联原题，授权下载与原 PNG 逐字节一致。36 份量表 JSON 与源码逐字节一致，恢复 JAR 与原包一致。记录为 MMSE v2，规则 `ad-course-mmse-v1` |

## 关联回归和边界

扩展回归首次在 T-024 撤回附件用例停止。该用例用已通过记录的附件 ID 拼接另一份草稿的路径，预期 403，实际 404。依照 [API §3.4](../week1/api.md) 将同记录权限不足（403）与跨记录（404）拆开验证，未改业务权限或状态码。

用上方 `--jar … --reports --speech` 命令针对同一候选包重跑，退出码 0。两项撤回检查均通过。登录和授权、量表写入及复核、语音代理、两院交换及冲突处理、重启回读、附件和统计回归均通过。该套回归按原用例分阶段迁移至 018，部署演练另在空库按编号完整执行至 019。

本轮为本机 HTTP 与 MySQL 试运行，语音使用测试桩。未进行浏览器人工全流程、真实语音服务联调或另一成员在新环境的独立部署。FE2 按部署说明复验，T-035 冻结后由 T-036 核对最终交付版本。
