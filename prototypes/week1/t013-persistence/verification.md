# T-013 执行记录

**BE1 自测通过，待 QA 独立验收。** 2026-12-16 在 Windows 11 本机验证。运行用 OpenJDK Zulu 21.0.13.1、MySQL 8.4.11、Microsoft Edge 159.0.4402.55、Node.js 24.16.0。Java 使用 Maven 3.9.16 打包，编译目标为 Java 21。启动参数见 [README](README.md)。

## 运行结果

| 验收点 | 实际结果 |
|---|---|
| Vue → Java → MySQL | 浏览器新建两次评估，分别得到独立的评估和量表记录 ID。保存产生 MySQL 答案行，关联正确的记录及规则版本。 |
| 保存后刷新 | 第一份只保存部分字段。刷新后 B12 说明仍可回填，B2 病程仍为空，API 回读为 `UNANSWERED`／`null`。 |
| 关闭重进 | 关闭整个浏览器会话，重新建立会话并打开已保存的评估地址。第一份病程实填 0，第二份 B2 未填。回读分别为 `ANSWERED`／`0` 和 `UNANSWERED`／`null`。 |
| Java 重启 | 自动化确认旧端口释放并等待新进程开始监听，重启后的 API 和页面均回读两份相同记录。Java 21 的实测进程 ID 为 41720 和 39900。 |
| MySQL 重启 | 对比测试实例重启前后的 8 条答案行和 1 条追问停用留痕，结果逐行一致。 |
| 后端校验与回滚 | 页面提交病程 100，同时修改 B12 说明。API 返回 `422 VALIDATION_FAILED`，定位 `history.b2_1`。重读后原值与修订号一致。 |
| 跳题和并发 | B12 选无后补充项变为 `NOT_APPLICABLE`，选回有后变为 `UNANSWERED`，旧文字可通过留痕查阅。同一修订号的两次保存分别返回 `200`、`409`。 |

复验命令为 `npm.cmd run verify`。脚本从浏览器读取真实 HTTP 响应，并在每次启动前核对端口可用、等待当前 Java 进程的启动日志。MySQL 重启的补充核对使用相同测试库，对照 `t013_answer` 和 `t013_answer_event` 的上述记录。本原型只验证草稿的持久化路径。

## 合并前复跑

按 [QA 复验意见](https://github.com/ma-yinuo/ad-scale/pull/27#issuecomment-7768823843)，`verify.mjs` 中「既往史草稿」的 4 处标题定位均改用 `exact: true`。BE1 于 2026-12-16 使用 Edge、Java 21 和从空库启动的 MySQL 8.4.11 连续执行 `npm.cmd run verify` 三次，每轮均通过 5 项检查，退出码均为 `0`。三轮共生成 6 条不同的评估记录和 24 条答案行。
