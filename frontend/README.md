# 前端工作区

T-016 建立了 FE1 和 FE2 共用的正式前端。T-019 接入登录、患者建档、SCD-Q9、基本资料、病史和 FAQ 的代表性录入与草稿恢复。

采用 Vue 3＋TypeScript＋Vite＋Element Plus，构建环境 Node.js 24 LTS＋npm。技术细节见 [环境约定](../docs/技术栈与环境约定.md)。

## 分工

- FE1 主责登录、患者、评估入口、普通表单、公共输入组件、查询统计与导入导出页面。
- FE2 主责复杂量表、图卡与附件交互、提交复核；与 FE1 分担可复用字段接入。
- `src/api/`、`src/types/` 和公共组件按任务指定一个负责人，另一人评审。两人共同维护一套工程。

## 本地运行

在仓库根目录执行以下命令。使用 Node.js 24 LTS，首次安装按锁文件执行 `npm ci`。初始化验证使用 Node.js 24.21.0、npm 11.19.0、Vue 3.5.47、Vue Router 4.6.5、Vite 8.4.4、TypeScript 5.9.3 和 Element Plus 2.14.9。

```powershell
cd frontend
npm ci
npm run typecheck
npm run format:check
npm run build
npm run dev
```

保持开发服务运行，在同一台电脑的浏览器打开 Vite 输出的本地地址，默认是 `http://localhost:5173/`。可以直接访问或刷新 `/login`，已登录会话进入患者档案，未登录时显示登录表单。构建产物位于 `dist/`。修改源码后可运行 `npm run format`。

## 开发代理

Vite 将 `/api` 请求按原路径转发到本地 Spring Boot，默认目标为 `http://127.0.0.1:8080`。端口不同时，将 `.env.example` 复制为 `.env.development.local`，修改 `AD_SCALE_API_TARGET` 后重启 Vite。请求代码集中放在 `src/api/`，页面使用相对地址。Session 和 CSRF 按[统一接口约定](../docs/week1/api.md)接入。

部署时由同源服务提供 API，浏览器直接访问页面路由时需回退到 `index.html`。

## T-016 验收

| 验收项           | 预期                                                                                        | 当前结果                                    |
| ---------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------- |
| 安装、检查和构建 | 在干净检出中执行上述安装、类型检查、格式检查和构建命令                                      | FE1 自测通过，待 FE2 独立复验               |
| 启动和路由       | 打开首页，点击「登录」，直接访问及刷新 `/login`，并打开一个未知路径                         | FE1 已在 Chromium 自测通过，待 FE2 独立复验 |
| `/api` 代理      | 分别直连 Spring Boot 和经 Vite 请求 `GET /api/auth/csrf`，核对状态码、令牌字段和会话 Cookie | 已与 T-015 真实后端联调通过                 |

本地代理自测覆盖路径、查询参数、状态码、Cookie、CSRF 请求头和写请求正文。

2026-12-16 在 Windows 使用前端 `0d48566` 和后端 `c10ec9c` 联调。T-015 通过 Maven Wrapper 的构建及后端启动测试，并成功连接隔离的 MySQL 8.4.13。后端使用 Java 21.0.13.1 和 Spring Boot 4.0.5，本次 `AD_SCALE_API_TARGET` 为 `http://127.0.0.1:52116`。

- 直连与经 Vite 请求 `GET /api/auth/csrf` 均返回 `200`、`headerName: X-XSRF-TOKEN`、非空令牌和带 `HttpOnly`、`SameSite=Lax` 的会话 Cookie。
- 两条路径的匿名 `GET /api/auth/me` 均返回 `401 AUTH_REQUIRED`。同一会话不带令牌请求 `POST /api/patients` 返回 `403 CSRF_INVALID`，带有效令牌则返回 `401 AUTH_REQUIRED`。

FE2 独立验收时记录前后端提交、Node/npm 版本、实际代理目标、接口路径和结果。

`tests/` 由开发者维护组件／模块测试；跨模块流程验证由 QA 在根目录 `tests/` 组织。生成的依赖与构建输出不提交。

## T-019 首轮 MMSE

本地联调使用同库运行的 T-017 会话及患者服务和 T-018 MMSE 服务。本次使用 T-017 09809d7、T-018 2ad2ed1 与 MySQL 8.4.13。在隔离副本中按 T-017 联调说明应用患者标识校验补丁，浏览器已验证真实登录、建档、创建 MMSE、退出重登及历史回读。真实环境默认提供 MMSE v1，每次新建一个 MMSE 记录。用具备本院 READ 和 EDIT 授权的医务账号登录，建档后在「新建评估」选 MMSE。前端创建记录后用返回的 recordId 读取详情和配置。再次登录后可从患者档案的「历史评估」或「量表记录」打开同一记录。

新建评估、历史评估、量表记录统一通过 scaleRecordRoute 打开 /patients/:patientId/scales/:recordId。新建时使用创建响应中的 recordId，回读时使用相同记录在历史响应中的 recordId。查询参数用于返回列表和保留筛选条件。

ScalePage 根据详情中的 scaleCode 加载 MmseRecord，传入同一条记录的详情与字段配置。T-020 在 src/pages/forms/MmseRecord.vue 接入作答、评分、保存、提交和复核，写入时继续使用 record.recordId 与最新 revision。根据 effectiveActions 和 editableFieldIds 显示对应操作。页头状态旁的 header-actions 插槽预留给「继续填写」。填写中的「保存草稿」放在记录内容底部的 draft-actions 插槽。只在有相应操作时提供对应插槽，未提供时页面不渲染按钮或底部操作栏。现阶段入口标为「打开记录」，页面显示已保存的作答、评分和状态。

## T-019 普通表流程

1. 启动下方模拟服务，或使用已提供四类普通表创建、详情、配置和草稿接口的后端，并在前端本地配置中设置 VITE_ENABLE_ORDINARY_SCALES=true。若服务端启用的量表版本与默认值 1 不同，可设置对应版本，见 .env.example。
2. 登录后点击「新建患者」，录入虚构资料并保存。打开档案，点击「新建评估」，可同时选择 SCD-Q9、基本资料、病史和 FAQ。单表直接进入录入，多表从同次历史评估打开。出生日期可显式确认复用。
3. 部分作答后点击「保存草稿」。退出并重新登录，从患者档案的「历史评估」打开记录，核对已答值和空项。清除已填答案时写入 UNANSWERED 与 null。
4. 病史或 FAQ 追问首次显示时，先保存前置答案，再依据后端返回的可编辑字段继续填写。关闭条件后旧追问退出有效答案，重新启用时从空项填写。FAQ 的数值 0 与主动 NA 均为 ANSWERED，条件不适用和未填由独立状态表示。

从医生工作台或患者档案进入「量表记录」后，可按当前患者筛选待处理或全部记录。从量表返回时恢复已应用的筛选条件。

T-012 明确了接口路径、草稿协议和授权规则。普通表配置采用下列结构。

| 接口           | 前端使用的字段                                                                                                                                                                               |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 登录、当前身份 | accountId、displayName、grants。授权项包含 hospitalId、patientId、role、actions。模拟接口也支持 hospitalRoles。                                                                              |
| 患者评估历史   | 分页的每条评估包含 assessmentId、assessedAt、records。records 中提供 recordId、scaleCode、scaleVersion、status。                                                                             |
| 量表配置       | fields 内每项包含 fieldId、label。选项以 label、value 表示，保留原码类型。题目可给出 occurrenceKey，默认 default。                                                                           |
| 字段渲染       | type 支持 single、multiple、text、integer、number、date。旧的单选配置可只提供 options。section 用于分组，readOnly 用于总分等后端派生字段。多选项可在 options 中通过 exclusive 标记互斥选项。 |
| 追问条件       | visibleWhen 为数组，所有条件同时匹配才显示。每个条件包含前置 fieldId、可选 occurrenceKey 和允许的原码数组 values。多选前置答案命中其中一个允许值即满足该条件。                               |

用 node --test tests/form-rules.test.mjs 检查条件链、原码和互斥多选。前端的真实账号授权、量表配置版本以及数据库持久化仍以 T-017、T-018 的联调结果为准。

### 本机模拟验收

在 frontend 目录运行 **node tests/t019-demo.mjs**，打开终端显示的本机地址。默认端口为 52921，可用 AD_SCALE_DEMO_PORT 指定其他端口。预览仅监听 127.0.0.1，使用模拟接口和第 1 版代表字段，数据在进程退出后清空。

- 医生账号 doctor，家属账号 family，密码均为 test-fixture。
- 测家属权限时，由医生建立编号 T019-001 的虚构患者并创建基本资料量表。家属可在其授权范围内查看并填写部分基本资料。
- 测字段错误时，在基本资料输入年龄 121 并暂存。模拟服务会拒绝保存，并将错误定位到年龄字段。

[FE1 自测记录](../docs/testing/t019-fe1-verification.md)

### 医生端六项导航

在本机模拟验收服务中，医生登录后可进入工作台、患者档案、量表记录、就诊摘要与随访、消息和帮助。工作台的虚构接诊可保存草稿、推进状态并关联新建评估。摘要预览和发布、检查报告回传、随访登记及消息读写均通过本机模拟接口。演示数据随服务退出清空。

就诊和消息页面使用 /api/clinic 下的本机接口，可在 src/api/clinic.ts 对接未来的正式服务。模拟发布和回复只写入本机演示数据。T-017／T-018 首轮联调环境仅启用患者和量表流程，接诊、随访和消息显示各自的服务状态。部署了完整接诊和消息接口后，设置 VITE_ENABLE_CLINIC_SERVICES=true 并重启前端。
