# T-024 扩展 · 录音与转写验证记录

2026-12-30，BE2 在 `codex/be2-t024-speech`（基线 `main` `76255cf`）上完成录音附件、语音识别及 PR #57 同源播报和即时转写代理，待 QA 独立复验。T-024 扩展只覆盖 BE2 后端和独立 faster-whisper 服务；9 张复杂量表的页面接入和附件字段配置由 BE1/FE2 继续，本次未改前端。

## 实现范围

- 录音作为 T-024 的 audio 附件保存：`attachment` 表（迁移 018 更新媒体类型与大小约束，保留旧的 `voice_recording` 表及数据，不自动转存），文件与 T-024 图片证据共用 `AD_SCALE_UPLOAD_DIR`，数据库记录 SHA-256。支持 audio/webm、audio/ogg、audio/mp4、audio/wav、audio/mpeg；单段 ≤20 MiB，每条记录最多 64 段（图片另计 8 个）。录音是记录级证据，不要求量表配置 `ATTACHMENT` 字段；只允许 `attachmentKind` 为 `AUDIO` 的 `ATTACHMENT` 字段引用同记录录音。录音不进入公共结果或数据交换；被字段引用时附件 ID 会进入草稿和提交快照（与图片证据一致）。
- 录音接口沿用 T-024：`POST /api/attachments`（multipart）、`GET /api/scale-records/{recordId}/attachments`、`GET /api/attachments/{attachmentId}[/content]`、`GET /api/scale-records/{recordId}/attachments/unreferenced`、`DELETE /api/scale-records/{recordId}/attachments/{attachmentId}`。仅草稿/退回可上传，要求 `ASSESS_EVIDENCE`；读取要求 `READ_EVIDENCE`。音频下载使用 `Content-Disposition: inline`。
- `POST /api/scale-records/{recordId}/speech/transcribe`：Java 后端校验会话、CSRF、记录可见性和 `READ_EVIDENCE`+（`ASSESS_EVIDENCE` 或 `REVIEW`）后，转发给本地 `faster-whisper` 服务。转写只返回文本，不写数据库；调用方把文本经正常保存接口回填。服务不可用返回 `503 SPEECH_UNAVAILABLE`，不影响草稿。接口见 [API §3.9](../week1/api.md#39-录音与转写t-024-扩展)。
- 纳入 PR #57 的 `services/speech-stt` 实现，作为独立 Python 进程部署；它没有鉴权，必须只监听 `127.0.0.1`，由 Java 后端对外代理。模型权重不入库。

## 验证环境

- Windows 11、Java 21、Maven 3.9.11、MySQL 8.4.13、Node/前端沿用本地部署。
- STT 服务：`faster-whisper==1.2.1`、`av 19.1.0`、`ctranslate2 4.9.5`；本地 `large-v2` 权重放在被忽略的 `services/speech-stt/models/faster-whisper-large-v2/`。
- 本机 GPU 为 RTX 4060 Laptop 8 GB；服务启动后报告 `cuda/float16`。另一台机器没有本地模型时会启动失败并提示，需按 [services/speech-stt/README](../../services/speech-stt/README.md) 放置模型或设置 `SPEECH_STT_MODEL`。

## 结果

| 检查 | 结果 |
|---|---|
| `backend/mvnw test` | 临时 MySQL 实例执行迁移后，设置 `AD_SCALE_MMSE_TEST=isolated`，59 项通过，0 失败，0 跳过 |
| `services/speech-stt`：`python -m unittest test_server -v` | 13 项全部通过，不加载真实模型 |
| `python -B tests/tools/check_t017_mysql.py --speech` | 录音与转写扩展、原附件回归和 T-017 HTTP/MySQL 重启检查均通过。覆盖录音（作为附件）上传 201、全部附件列表、未引用列表、只读账号读取、只读账号上传 403、跨院 404、缺少 CSRF 403、审批状态 409、空文件/非法音频/声明类型不符 422、20 MiB+1 超限 413、配额 422、未引用录音撤回 204 与重复撤回 404、STT 停服 503（草稿、行数和文件不变）、附件文件损坏/缺失 503、转写不进入草稿/提交快照/公共结果等；无 Traceback/AssertionError |
| 本机部署 `backend/runtime/local-dev/local.ps1 start` | 数据库、STT、后端、Vite 均启动；`STT large-v2 on cuda/float16`，登录/会话检查通过 |
| 真实模型直连转写 | 上传 PR #57 的虚构示例 `item-11.webm` 到 `POST /transcribe`，返回 `{"text":"皮球、国旗、树木","language":"zh","durationSeconds":3.21,"model":"large-v2","device":"cuda"}` |
| 真实模型经 Java 代理 | 在临时库新建 BNT 记录，用医务测试账号上传并回读虚构录音，经带会话与 CSRF 的 Java 接口转交离线 `large-v2`（CUDA/float16），得到“皮球、国旗、树木”（zh，3.21 秒）。草稿和修订号保持不变，录音可撤回 |

## PR #57 同源接口复验

- `POST /speech/transcribe?item=11` 和原记录接口分别发送同一段虚构录音，真实离线模型的返回文字一致。即时接口额外核对题号、模型名和设备。校验登录后的 CSRF、无施测或复核权限的拒绝、空音频、格式错误、大小和时长、推理失败及服务停机。转写前后逐表比对草稿、快照和公共结果。
- 播报使用本地 HTTP 桩，检查 `/api/speech/tts` 的参数编码、音频字节、缓存命中、降级头和离线策略，以及 `manifest`、`health`、引擎停机和错误消息过滤。JUnit 另测账号限流、排队、字段级授权隔离、在线引擎开关和临时降级结果不缓存。测试未连接外部合成服务。
- 首轮新接口联调在进入语音检查前遇到已有 MMSE 评分 `score_03` 断言失败，复跑通过，未改动该断言及评分逻辑。
- 默认输出位置的 JAR 重命名失败，本机临时指定 Spring Boot 的打包输出目录后完成构建并运行测试。仓库的 Maven 配置未修改。

## 附件与迁移回归

- 桩服务和真实模型两轮最终回归均通过，包含应用重启后的 T-024 检查。首次真实模型联调时，旧的 SQL 模糊匹配断言曾失败，已改为逐表比较操作前后的草稿、快照和公共结果，再检查录音 ID 与转写文本。另一次并行运行在 ESS 评分断言处失败，单独复跑通过，原因未确定。
- MMSE 临摹字段缺省为 `IMAGE`。图片配额已满时仍可上传录音。把同记录的录音关联到临摹字段，或在隔离库模拟已有错误草稿和提交快照，保存、提交、复核通过均返回 422，修订号不变，无新增提交或公共结果。原图片仍可提交，未引用的录音可撤回。
- 临时库连续执行两次 018，保留旧录音表的样例行和额外的检查约束。直接在事务中验证图片 1 MiB、音频 20 MiB 上限与零字节、视频拒绝，随后回滚。未改动已有业务库。

## 真实模型复验

先构建后端，按 [语音服务说明](../../services/speech-stt/README.md) 准备本地模型及依赖。使用同一个 Python 环境，在仓库根目录设置 `AD_SCALE_TEST_SPEECH_SAMPLE` 指向 PR #57 的虚构样例 `assets/patient-voice/item-11.webm`，再运行 `python -B tests/tools/check_t017_mysql.py --speech`。脚本校验样例摘要，在临时端口停服检查后启动离线模型，完成转写后关闭进程并恢复桩服务。未设置该变量时仅使用桩服务。

## T-024 扩展提交前联合回归（2026-12-30）

- 在仓库内独立构建目录核对源码、迁移、量表资源和 Maven 配置与工作区一致。临时 MySQL 启用 `AD_SCALE_MMSE_TEST=isolated` 后，Maven `clean verify` 通过 59 项，无跳过。语音服务 13 项、字段字典 9 项和前端表单 9 项测试均通过。前端类型检查、生产构建和临时演示服务的 MMSE 隔离检查通过。
- 联合回归使用 `python -B tests/tools/check_t017_mysql.py --reports --speech`，通过 `--backend` 指定新构建，设置 `AD_SCALE_TEST_SPEECH_SAMPLE` 启用离线模型。播报用本地 HTTP 桩。当前仓库没有可选的 v1.0.0 原始 ZIP，未运行其外部 `verify-mysql.sql`。
- 首轮重启后只读账号上传附件预期 403，实际 404。加诊断复跑时确认仅有一条 MMSE v2 草稿，权限断言和联合回归通过。另一次复跑在患者标识计数断言处失败。独立临时库 700 次常量查询有 2 次客户端正常退出但没有输出，尚不能确认两次失败均由此引起。脚本为只读 SELECT 增加完成标记，仅在整体输出为空时重试一次，保留原业务断言，写操作不重试。
- 更新脚本后，最终一轮 1,088 次 HTTP 请求全部符合预期，未触发只读查询重试。覆盖真实会话、附件和录音权限、迁移重跑、停服、两院交换、批量冲突、统计和重启回读。两条转写接口对同一段 3.21 秒的虚构录音均返回“皮球、国旗、树木”。
- `npm run format:check` 提示 7 个前端文件格式不符。已核对 `frontend/` 与本地 `main` 一致，本次未调整前端格式。

## 未执行 / 未关闭

- 当前 BE2 工作区没有 PR #57 的播报原型、Piper 权重及前端端到端脚本。实际合成和两个前端检查待联调。PR #57 的已核对版本还需在正式转写请求中携带 CSRF 头，详见[联调说明](../week2/T-024-语音联调.md)。

- T-028 的 9 张复杂量表页面接入、BE1 的 `ATTACHMENT` 字段配置（或明确录音只挂患者端作答）和前端直接调用仍不在本次语音扩展范围内，需 BE1/FE2 接入后由 QA 联调复验。
- 真实模型验证使用临时 BNT 记录和虚构音频，未覆盖 MoCA-B 页面或患者登录流程。
- 备份/恢复步骤、模型权重放置和进程守护要求已补入 [services/speech-stt/README.md](../../services/speech-stt/README.md#部署备份与恢复)；未在真实生产数据上做恢复演练，正式部署反向代理由部署环境落实。
- 本次未推送分支、未创建 PR；等待 BE1/QA 评审。
