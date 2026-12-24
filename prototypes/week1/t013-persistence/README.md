# T-013 最小持久化验证

本原型用 Vue 页面、Java HTTP 接口和独立的 MySQL 库验证既往史草稿保存与回读。页面里的患者和评估均为虚构数据。接口字段和保存规则依据 [T-012](../../../docs/week1/api.md)，字段原码来自[正式字段总表](../../../docs/week1/field-dictionary.csv)。

| 字段 | 验证内容 |
|---|---|
| `history.b2`、`history.b2_1` | B2 的原码 1 表示有病史。病程保持整数，样例区分缺项和实填 0 年。超出允许范围的值由 Java 拒绝。 |
| `history.b12`、`history.b12_1` | B12 的原码 2 表示有，显示补充项。选 1 后补充项退出有效记录，重新选择 2 时显示未填。 |

## 启动

需要 JDK 21 或以上、Maven 3.9、Node.js 24、MySQL 8.4。运行浏览器脚本还需要 Microsoft Edge，或者安装其他支持的浏览器并设置 `T013_BROWSER_CHANNEL`。

1. 在本机 MySQL 建立独立的 `adscale_t013` 空库，给验证账号授予该库的 `SELECT`、`INSERT`、`UPDATE`、`CREATE`、`REFERENCES`。首次启动按 [schema.sql](src/main/resources/schema.sql) 建表，后续启动复用原记录。
2. 从本目录安装依赖和构建。以下是 PowerShell 示例，使用本机验证库的密码。

```powershell
$env:T013_DB_URL = 'jdbc:mysql://127.0.0.1:3306/adscale_t013'
$env:T013_DB_USER = 't013_app'
$env:T013_DB_PASSWORD = Read-Host '验证库密码' -MaskInput
npm.cmd ci
mvn.cmd -B -ntp package
java -jar target/t013-persistence-1.0.0.jar
```

3. 打开 [本地验证页](http://127.0.0.1:18113/)。新建评估，B12 选「有」并填任意虚构说明，B2 选「有」而病程留空。保存后刷新，再关闭页面并重新打开保存后的地址。新建第二次评估，给 B12 选「无」，回看第一份评估及其说明。
4. 将病程填 `0` 保存并回读，再尝试填 `100`。后端应返回 `422 VALIDATION_FAILED`，重读仍得到先前成功保存的值。将 B12 改「无」再改回「有」，补充说明应为空。停止 Java，沿用相同数据库连接重新启动，打开已保存的评估地址验收重启回读。

## 自动复验

先完成安装和构建，保留数据库运行。本脚本会自行启动、重启和停止 Java 验证进程，并在浏览器中创建两份新评估。

```powershell
npm.cmd run verify
```

脚本覆盖部分填写、页面刷新、关闭浏览器会话后重进、两份评估隔离、真实 0、Java 重启、非法写入、关闭并重开追问，以及同一修订号并发写。端口默认 `18113`，可用 `T013_VERIFY_URL` 指定其他本机地址和端口。用 `T013_VERIFY_JAVA` 可选择特定 Java 可执行文件。

服务仅绑定本机，原型里的患者标识为 `demo-patient`。它只覆盖 T-013 的创建评估和草稿保存，正式认证、施测、提交、评分与复核在后续任务实现。持久化用 Spring JDBC，正式应用初始化及 MyBatis 数据访问由 T-015 跟踪。
