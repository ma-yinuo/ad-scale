# 后端工作区

状态：Java 包和资源目录已建立，Maven／Spring Boot 工程尚未初始化，没有可运行服务、数据库表或启动命令。

采用 Java 21＋Spring Boot 4.x＋MyBatis Starter 4.0.x＋MySQL 8.4，登录使用 Spring Security＋Session，构建使用 Maven Wrapper。具体版本在初始化时锁定，见 [环境约定](../docs/技术栈与环境约定.md)。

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

初始化时创建真实 `pom.xml`、Wrapper、启动类和非敏感配置，记录 JDK、Maven、数据库实际版本和验证过的启动、检查命令；构建生成物留在 `target/`，不要提交。

`db/migrations/` 存顺序执行的结构变更，`db/seeds/` 存显式执行的虚构种子数据。当前没有脚本或自动迁移器；后续需记录顺序、执行方式和已执行版本，不能假定 Spring Boot 自动扫描执行该目录。

本地账号配置放在被忽略的 `.env` 或 `application-local.*` 中，提交配置示例时只写占位值。运行数据库、上传文件和备份统一放到被忽略的 `runtime/`、`uploads/`、`backups/` 等运行目录，避免散落到源码区。
