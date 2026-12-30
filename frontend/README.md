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

ScalePage 根据详情中的 scaleCode 决定页面：MMSE 记录不在本页内嵌，而是整页跳到 T-005 原型页（见下节）；普通表（SCD-Q9／基本资料／病史／FAQ）继续在 ScalePage 内按字段配置与权限填写、保存草稿。根据 effectiveActions 和 editableFieldIds 显示对应操作。

### MMSE 原型页接入（T-020）

- 预置数据：`node tests/t019-demo.mjs` 启动时预置编号 `T019-001` 的虚构患者，含两份 MMSE 记录：草稿（`DRAFT`）与待复核（`PENDING_REVIEW`，提交快照为模拟患者问卷 28 / 30 分）。用 `family` / `test-fixture` 从「评估协助」打开患者、在「历史评估」点「打开记录」，MMSE 记录直接以**整页新窗口**打开原型页（患者档案与量表记录列表中的 MMSE 链接指向 `/mmse-prototype/...`，`target="_blank"`），不使用 iframe 内嵌，滚动条即页面自身滚动条。
- 按角色与 T-018 后端状态选页（`src/router/mmsePrototype.ts`；后端状态只有 `DRAFT`／`PENDING_REVIEW`／`RETURNED`／`APPROVED`，没有单独的「待评分」状态）：家属 → 患者版 `mmse-form-patient.html`；医生 `PENDING_REVIEW` → 复核版 `mmse-review.html`；医生其余状态（`DRAFT`／`RETURNED` 评分中、`APPROVED` 只读）→ 评分版 `mmse-form-scored.html`。未评分版 `mmse-form-unscored.html` 仅作原型页直接打开——T-018 提交校验要求 30 项评分必填，未评分提交返回 422。
- **真实接口模式（保留真实 recordId）**：链接携带 `recordId`（整页站内到达时 `ScalePage.vue` 用 `location.replace` 跳转，复核还需从评估历史取 `latestSubmissionId` 作为 `submissionId`）。原型页检测到 `?recordId=` 时由 `assets/mmse-api.js` 接入 T-018 接口，不再使用固定的 localStorage 存储键：
  - 打开：`GET /api/scale-records/{recordId}`（`answers`／`scores`／`status`／`revision`／`effectiveActions`／`editableFieldIds`）+ `/api/auth/me` + `/api/patients/{patientId}`；保存：`PATCH /api/scale-records/{recordId}/answers`（原答与重试走 `changes`，评分走 `scoreChanges`，只发送服务端 `editableFieldIds` 允许的字段）；提交：`POST /api/scale-records/{recordId}/submissions`（`expectedRevision`）。
  - 复核页：`GET /api/scale-records/{recordId}/submissions/{submissionId}` 读取提交快照渲染原答与评分；`POST .../submissions/{submissionId}/review`（`APPROVE`／`RETURN` + `reason`，`expectedRevision`）执行通过或退回。复核后状态/修订号以服务端返回为准。
  - 权限由服务端控制：`effectiveActions` 含 `ASSESS`/`SUBMIT` 才可编辑/提交，含 `REVIEW` 才可复核；家属对 MMSE 为只读（无编辑、无提交、无复核）。URL 不带 `recordId` 时保持原型本地演示（浏览器 localStorage 模拟，用于单独打开原型页）。
- 本机演示中间件（`vite.config.ts`）以 `/mmse-prototype/` 提供原型页并注入主平台导航 `prototype-chrome/platform-chrome.css|js`（与主平台一致的导航、账号区与退出；构建时复制并注入 `dist/`）；`t019-demo.mjs` 实现了与 T-018 语义一致的记录、提交、快照与复核接口（MMSE 评分必填 30 项、`unable` 状态、409/422 错误结构）。
- **模拟患者问卷** `prototype-chrome/simulated-questionnaire.json`（28 / 30 分）：演示服务的待复核记录与提交快照来自该问卷；原型页（不带 recordId 本地演示时）患者版右下角「填入模拟患者问卷」一键填入并提交，评分版右下角「填入模拟患者问卷原答」一键填入原答。
- 医生评分版在原型 `assets/mmse-form.js` 内置两处调整：① 评分未完成点「提交复核」时弹窗（列出未评分/未记录得数的题目），点「确认并定位」或条目后滚动并聚焦到相应题目；② 2.30 临摹交叉五边形题不再显示「患者录音」与「录音转文字」。动作题（2.25–2.28）视频、患者语音等仅原型演示，T-018 后端无对应字段，不纳入首版。
- 数据隔离与流程验证：`frontend/tests/mmse-api-isolation.py` 对运行中的演示服务验证两份虚构答卷（A 卷全 1 分、C 卷仅原答）互不串读、提交/快照/复核（通过、退回、修订再提交）、未评分提交 422、家属只读、待复核快照为 28 / 30。公共字段映射见 `docs/week2/T-020-公共字段映射.md`。
- **患者语音识别（faster-whisper）**：患者版每题「语音输入」录音后，`assets/mmse-data.js` 的 `SPEECH.stt` 把录音 blob `POST /speech/transcribe` 到本地语音识别服务，识别文本回填原答并显示「原始语音转文字」；`mmse-form.js` 提示「正在识别患者语音（faster-whisper）…」、识别结果或失败原因。**患者版「语音输入」在演示模式与真实接口模式都显示**（真实接口模式按字段授权可点：识别文本回填原答并随草稿/提交保存，语音文件本身暂不落库，界面有提示）。**医生评分版**每题／题组的「患者录音」播放示例患者语音（`assets/patient-voice/item-XX.webm`，虚构演示音频），点击旁边「转文字」将录音上传同一服务，结果显示在相邻「录音转文字」区；**医生复核页**（`mmse-review.js`）的患者语音块同样提供播放与「转文字」。服务位于 `services/speech-stt`（默认 `large-v2`，有 CUDA 用 float16，否则 CPU int8），先启动 `python services/speech-stt/server.py`；Vite（含 `t019-demo.mjs`）把 `/speech` 代理到 `AD_SCALE_STT_TARGET`（默认 `http://127.0.0.1:8090`，见 `.env.example`）。没有麦克风或未录到音频（「模拟录音」）时不请求服务，沿用各题示例转写并标注；服务未启动时患者版提示不可用（键盘填写不受影响），医生版在转文字区显示失败并可重试。语音与转写仍不写入 T-018／公共结果。运行检查：启动上述两个服务后执行 `python tests/mmse-stt-check.py`（无头 Chrome/Edge，需 `websocket-client`），覆盖医生评分版、复核页弹窗、患者版 `SPEECH.stt` 与患者版「语音输入」按钮（演示+真实接口模式）；详见 `services/speech-stt/README.md`。

## 语音播报（speech-broadcast，原型）

PR #30 的语音播报原型原先未合并进 `main`，现已合入 `prototypes/speech-broadcast/` 并接入最新前端：

- 服务：`python prototypes/speech-broadcast/server.py`（默认 `http://127.0.0.1:8787`；在线 edge-tts 优先，失败落回本地 Piper `models/zh_CN-huayan-medium.onnx`，按文本缓存）。客户端 `speech-client.js` 默认请求 `http://127.0.0.1:8787/api/speech/tts`，可用 `window.AD_SPEECH_BASE` 覆盖；服务不可用时自动回退浏览器 `speechSynthesis`。
- Vite（`vite.config.ts`）：以 `/speech-broadcast/speech-client.js` 提供客户端（只暴露该脚本，不暴露模型/缓存）；MMSE 原型页注入普通客户端，`docs/week1/prototype/*.html` 注入 `data-speech-auto="1"` 自动模式（题目 `legend`、评估卡片 `h3` 旁自动出现朗读按钮）；`npm run build` 时同样注入并复制到 `dist/speech-broadcast/`。
- MMSE 表单：`assets/mmse-data.js` 的 `SPEECH.tts` 优先调用 `window.ADSpeech.speak`（返回 `mode: 'speech-broadcast'`），失败回退浏览器语音；`mmse-form.js` 的取消/暂停/继续同步调用 `ADSpeech.stop/pause/resume`。
- Vue 前端：`index.html` 加载 `/speech-broadcast/speech-client.js`；`src/components/ScaleFieldInput.vue` 每题 `legend` 旁渲染 `SpeechButton.vue`（经 `src/speech.ts` 调 `ADSpeech.speak`，未加载客户端时回退 `speechSynthesis`），SCD-Q9 等所有使用该组件渲染的题目均可播报。
- 检查：先启动演示服务（52921）与播报服务（8787），执行 `python tests/speech-broadcast-check.py`；详见 `prototypes/speech-broadcast/README.md`。

## T-019 普通表流程

1. 启动下方模拟服务，或使用已提供四类普通表创建、详情、配置和草稿接口的后端，并在前端本地配置中设置 `VITE_ENABLE_ORDINARY_SCALES=true`。含 T-023 配置的后端支持基本资料和既往史 v2，前端新建这两张表时默认使用 v2。对接旧后端时，可在 `.env.development.local` 中将 `VITE_DEMOGRAPHICS_VERSION` 和 `VITE_MEDICAL_HISTORY_VERSION` 设为 `1`。历史记录按自身版本读取。
2. 登录后点击「新建患者」，录入虚构资料并保存。打开档案，点击「新建评估」，可同时选择 SCD-Q9、基本资料、病史和 FAQ。单表直接进入录入，多表从同次历史评估打开。出生日期可显式确认复用。
3. 部分作答后点击「保存草稿」。退出并重新登录，从患者档案的「历史评估」打开记录，核对已答值和空项。清除已填答案时写入 UNANSWERED 与 null。
4. 病史或 FAQ 追问首次显示时，先保存前置答案，再依据后端返回的可编辑字段继续填写。关闭条件后旧追问退出有效答案，重新启用时从空项填写。FAQ 的数值 0 与主动 NA 均为 ANSWERED，条件不适用和未填由独立状态表示。

复杂量表的公共字段草稿可在联调环境通过 `VITE_ENABLE_COMPLEX_DRAFTS=true` 开放新建入口。默认关闭新建，已有记录仍可从历史评估打开。完整施测、提交和复核通过验收后，再由对应量表页面开放正式入口。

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
- 演示服务启动时已预置编号 T019-001 的虚构患者和一份 MMSE 草稿评估，家属登录即可从「评估协助」打开并作答 MMSE。医生可再为 T019-001 新建「基本资料」评估，验证家属只能查看和填写部分基本资料字段。
- 测字段错误时，在基本资料输入年龄 121 并暂存。模拟服务会拒绝保存，并将错误定位到年龄字段。

[FE1 自测记录](../docs/testing/t019-fe1-verification.md)

### 医生端六项导航

在本机模拟验收服务中，医生登录后可进入工作台、患者档案、量表记录、就诊摘要与随访、消息和帮助。工作台的虚构接诊可保存草稿、推进状态并关联新建评估。摘要预览和发布、检查报告回传、随访登记及消息读写均通过本机模拟接口。演示数据随服务退出清空。

就诊和消息页面使用 /api/clinic 下的本机接口，可在 src/api/clinic.ts 对接未来的正式服务。模拟发布和回复只写入本机演示数据。T-017／T-018 首轮联调环境仅启用患者和量表流程，接诊、随访和消息显示各自的服务状态。部署了完整接诊和消息接口后，设置 VITE_ENABLE_CLINIC_SERVICES=true 并重启前端。
