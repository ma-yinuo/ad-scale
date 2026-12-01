# AD 量表项目：GitHub 仓库目录设计

设计日期：2026-11-25。适用团队：BE1（组长／核心后端）25%、BE2（业务后端）20%、FE1 与 FE2 各 20%、QA（测试与材料管理）15%。

## 1. 组织方式与当前状态

采用一个 GitHub 仓库管理一套前端、一个后端服务、相关测试和文档。代码按业务功能组织，岗位通过任务和评审体现，不建立“组长代码”“前端一”“后端二”等个人目录。

当前已确定 Java 21＋Spring Boot 4.x＋MyBatis＋MySQL 8.4 后端，以及 Vue 3＋TypeScript＋Vite＋Element Plus 前端。版本、Session 登录和环境约定见 [技术栈与环境约定](技术栈与环境约定.md)。截至 2026-12-02，目录和开工资料已准备，工程尚未初始化。下方列出本次真实建立的结构；业务级空目录通过 `.gitkeep` 保留，不表示已经有代码或测试。

## 2. 已建立的仓库结构

```text
ad-scale/
├── README.md
├── .gitignore
├── .gitattributes
├── .editorconfig
├── .github/
│   ├── pull_request_template.md
│   └── ISSUE_TEMPLATE/
│       ├── development_task.md
│       └── bug_report.md
├── frontend/
│   ├── README.md
│   ├── src/
│   │   ├── api/
│   │   ├── components/
│   │   ├── pages/
│   │   │   ├── auth/
│   │   │   ├── patients/
│   │   │   ├── assessments/
│   │   │   ├── forms/
│   │   │   ├── clinical/
│   │   │   ├── review/
│   │   │   ├── reports/
│   │   │   └── exchange/
│   │   ├── router/
│   │   ├── types/
│   │   └── assets/
│   └── tests/
├── backend/
│   ├── README.md
│   ├── src/
│   │   ├── main/
│   │   │   ├── java/org/adscale/
│   │   │   │   ├── auth/
│   │   │   │   ├── patients/
│   │   │   │   ├── assessments/
│   │   │   │   ├── scales/
│   │   │   │   ├── records/
│   │   │   │   ├── attachments/
│   │   │   │   ├── reports/
│   │   │   │   ├── exchange/
│   │   │   │   └── common/
│   │   │   └── resources/mapper/
│   │   └── test/
│   │       ├── java/org/adscale/
│   │       └── resources/
│   └── db/
│       ├── migrations/
│       └── seeds/
├── resources/
│   ├── README.md
│   └── scales/
├── tests/
│   ├── README.md
│   ├── cases/
│   ├── fixtures/
│   ├── api/
│   └── e2e/
├── deploy/
│   ├── README.md
│   └── scripts/
├── docs/
│   ├── AD量表项目分析与五周推进方案.md
│   ├── GitHub仓库目录设计.md
│   ├── 开发协作规范.md
│   ├── 技术栈与环境约定.md
│   ├── 第一周Codex执行指导.md
│   ├── week1/
│   │   ├── README.md
│   │   ├── requirements.md
│   │   └── next-steps.md
│   ├── testing/README.md
│   └── delivery/README.md
└── prototypes/week1/README.md
```

后续由 FE1 初始化前端，生成 `package.json`、`package-lock.json`、Vite／TypeScript 配置和入口；BE1 初始化后端，生成 `pom.xml`、Maven Wrapper、启动类及非敏感配置。当前这些文件均未生成，实际版本和启动命令在验证后记录。前端生成的 `dist/`、后端生成的 `target/`、数据库文件、上传文件和备份不作为源码提交。`backend/db/migrations/` 是团队 SQL 脚本目录，不能假定 Spring Boot 会自动执行它。

## 3. 后端如何对应两人分工

以下业务包已建立在 `backend/src/main/java/org/adscale/` 下，初始化时将启动类 `AdScaleApplication` 放在根包。每个业务包按需设 `controller/`、`service/`、`mapper/`、`model/` 和 `dto/`，分别处理接口、业务、SQL 映射、数据对象和接口对象；MyBatis XML 位于 `src/main/resources/mapper/` 的对应模块目录。两人共同维护一个 Maven／Spring Boot 项目。

| 模块 | 负责内容 | 主责 |
|---|---|---|
| `auth/` | 登录、账号角色、医院身份、患者授权和统一权限检查 | BE2 |
| `patients/` | 患者建档、档案修改与查询 | BE2 |
| `assessments/` | 创建评估、状态流转、提交、复核和退回 | BE1 |
| `scales/` | 量表配置与版本、字段规则、经确认的可选计分 | BE1 |
| `records/` | 答案保存回读、草稿、缺失状态、历史版本与修改记录 | BE1 |
| `attachments/` | 上传、存储、附件元信息与访问授权 | BE2 |
| `reports/` | 列表筛选、历史评估列表、数量与完成率等统计 | BE2 |
| `exchange/` | 导入导出、来源标识、去重、冲突与错误报告 | BE2 |
| `common/` | 少量跨模块共享的错误处理、配置和基础工具 | 两后端协商维护 |

医院管理可先纳入 `auth/`，复核纳入 `assessments/`，不为了目录数量提前拆成独立服务。BE1 主导整体数据关系，BE2 负责其模块的数据设计；两人分别提交数据库变更并相互检查。

BE2 的导入通过 BE1 提供的校验和保存服务写入记录；查询统计使用统一的数据口径。权限能力由 BE2 提供，两个后端各自接入本人接口。答案关联附件由 BE1 处理，文件存储和访问由 BE2 处理。共用数据库不意味着可以随意绕过对方模块的业务规则。

## 4. 前端如何对应两人分工

| 位置或模块 | 主责 | 主要内容 |
|---|---|---|
| `pages/auth/`、`pages/patients/` | FE1 | 登录、患者列表与档案 |
| `pages/assessments/` | FE1 | 创建评估、量表选择、历史评估入口 |
| `pages/forms/`、普通字段组件 | FE1 | 普通问卷、条件追问、草稿与错误提示 |
| `pages/clinical/`、复杂记录组件 | FE2 | 多轮记录、矩阵、图卡及专业评分输入 |
| `pages/review/` | FE2 | 提交、复核、退回与查看修改 |
| `pages/reports/`、`pages/exchange/` | FE1 | 查询统计、导入导出及错误报告界面 |
| `api/`、公共组件和数据类型 | 按任务指定一名主责，另一人评审 | 统一请求、错误处理、字段和组件约定 |

组件能复用时不按普通／复杂量表各写一套。FE2 负责复杂交互，FE1 分担可复用字段的接入；普通输入组件先约定数据格式，避免两人各自创建不兼容的表单实现。页面和组件测试由对应开发者维护，QA 负责完整流程的独立验证。

## 5. 文档、配置和测试数据的唯一来源

- 需求、接口和任务清单先沿用 `docs/week1/` 的既有约定，五周内持续更新；它是第一阶段建立的工作文档，不是完成第一周后就停止维护的归档。不要另建一份内容相同、长期并行修改的需求或接口文件。
- `field-dictionary.csv` 或 JSON 在分析阶段是字段定义的主要来源。开发阶段若转为 `resources/scales/` 下的程序配置，应记录迁移关系，将旧文件标为快照或由配置生成，避免手工维护两份权威定义。每项配置保留稳定题号、材料页码和版本。
- `resources/scales/` 只放项目需要的已核对配置、素材索引及可纳入仓库的测试图卡；原始六份 PDF 由组长在群聊或共享盘单独提供，文件名及领取方式见 [材料交接说明](../resources/README.md)，不复制进仓库。后端通过配置指定该目录并提供所需量表信息，部署时一并携带；前端不另维护一份字段规则。
- `frontend/tests/` 和 `backend/src/test/java/` 放对应模块测试；根目录 `tests/` 放跨模块的接口集合与完整流程测试；`docs/testing/` 放测试结果和缺陷结论，避免同一报告保存多份。
- 测试数据使用虚构医院与患者。密钥、本地环境配置、真实患者数据、上传附件、运行数据库、备份以及大体积中间产物不提交；可提交不含秘密的配置示例和必要的小型演示素材。

## 6. 建立目录的顺序

1. 已准备：真实目录、Git 配置、Issue／PR 模板、功能级需求和岗位任务表，尚未提交或推送。
2. 开工后：依据 [任务表](week1/next-steps.md) 完成材料逐题核对、详细数据和接口约定。`design.md`、`api.md`、字段字典、材料覆盖矩阵和应用验证报告属于后续任务产出，当前不生成虚假占位成果。
3. FE1 和 BE1 分别统一初始化前后端，锁定具体版本并验证启动；自动构建检查在有真实命令后配置。当前不创建工作流或 CODEOWNERS。
4. 随功能开发增加实际代码、配置和测试；有实际文件后移除对应 `.gitkeep`，避免重复目录和个人副本。

Git 规则保护配置示例、SQL、测试数据、锁定文件和 Wrapper；本地原始材料可放在被忽略的 `materials-local/`，运行数据库、附件和备份统一放在忽略的运行目录，不能任意散落到源码目录。编辑器按 `.editorconfig` 使用 UTF-8、普通文本 LF、Java 四空格和其他代码两空格；`.gitattributes` 保留批处理 CRLF 与二进制文件属性，不批量重写历史文件。

除目录规范外，具体协作按 [开发协作规范](开发协作规范.md) 执行；五周安排和岗位比例见 [项目推进方案](AD量表项目分析与五周推进方案.md)。
