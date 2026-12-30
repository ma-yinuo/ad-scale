# 语音识别服务（faster-whisper，T-024 扩展）

T-024 扩展提供独立的语音转文字（STT）服务。Java 后端通过 `POST /api/scale-records/{recordId}/speech/transcribe` 代理调用本服务，浏览器不直接连接本进程。录音文件和转写文本的正式边界见 [API §3.9](../../docs/week1/api.md#39-录音与转写t-024-扩展)。

> 范围与安全边界：
> - 本服务只负责音频解码和语音转文字，返回 `text`、`language`、`durationSeconds`，不写数据库、不写公共结果，也不保存录音。
> - 会话、CSRF、记录可见性、录音读取和转写权限由 Java 后端校验。本服务没有鉴权，必须只监听 `127.0.0.1`，不得直接暴露到公网。
> - 录音文件由 T-024 附件接口 `POST /api/attachments` 作为音频附件保存；转写结果由前端回填到答案，再通过正常保存接口写入。模型权重不入库，通过部署目录或 `SPEECH_STT_MODEL` 提供。
> - 本服务复用 PR #57 的 faster-whisper 实现，T-024 扩展将其纳入正式后端链路。PR #57 的 MMSE 页面改造和 `/speech` 开发代理仍属于前端任务。

## 模型选择（离线）

默认使用**离线本地模型** `faster-whisper` 的 **`large-v2`**：服务默认 `SPEECH_STT_LOCAL_FILES_ONLY=1`，不访问网络下载权重。模型来源按下列顺序解析（`resolve_model_source`）：

1. `SPEECH_STT_MODEL` 为已存在的本地模型目录（含 `model.bin` 的 CTranslate2 目录）→ 直接使用；
2. 模型短名（默认 `large-v2`）→ 优先使用 `services/speech-stt/models/faster-whisper-<name>/`（或 `models/<name>/`）下的本地权重目录；
3. 没有本地目录时，交给 faster-whisper 在本机 Hugging Face 缓存中查找（仍不联网）；缓存也没有则启动失败并提示。

部署时把 `Systran/faster-whisper-large-v2` 的 CTranslate2 目录（`model.bin`、`config.json`、`tokenizer.json`、`vocabulary.txt` 等）放到 `services/speech-stt/models/faster-whisper-large-v2/`，或设置 `SPEECH_STT_MODEL` 指向已有本地目录。需要联网下载时（可选，不推荐在演示环境使用）执行：

```powershell
huggingface-cli download Systran/faster-whisper-large-v2 --local-dir services/speech-stt/models/faster-whisper-large-v2
```

有 CUDA 时用 `float16`，无显卡时自动回退 CPU `int8`。参考实测（开发机 RTX 5060 Laptop 8GB，3.2 秒合成普通话「皮球，国旗，树木」）：

| 模型 / 设备 | 加载 | 识别（单条 3.2 秒） | 结果 |
| --- | --- | --- | --- |
| `large-v2` / CUDA `float16` | 约 5.5 秒 | 约 1.3–1.9 秒 | 啤酒、国旗、树木（TTS 音色导致的误差，简体） |
| `large-v2` / CPU `int8` | 约 7.3 秒 | 约 6.2 秒 | 同上 |
| `small` / CUDA `float16` | 约 1.8 秒 | 约 0.3–0.7 秒 | 啤酒、果棋、樹木（繁体、错字更多） |

- 强制离线时保持默认 `SPEECH_STT_LOCAL_FILES_ONLY=1`；设为 `0` 才允许 faster-whisper 访问 Hugging Face（可配合 `HF_ENDPOINT=https://hf-mirror.com`）。
- 模型只加载一次并常驻内存；识别请求串行排队（同一时间只有一条转录，避免占满显存）。
- 默认传 `initial_prompt="以下是普通话的句子。"`，减少繁体输出并稳定标点；可设为空字符串关闭。

## 启动

```powershell
cd services/speech-stt
python -m pip install -r requirements.txt
python server.py
```

启动后日志显示模型、来源、设备与监听地址，默认 `http://127.0.0.1:8090`。离线模型缺失时会启动失败并提示模型目录或缓存不存在。

### 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `SPEECH_STT_HOST` | `127.0.0.1` | 监听地址，默认且建议仅本机可访问 |
| `SPEECH_STT_PORT` | `8090` | 监听端口 |
| `SPEECH_STT_MODEL` | `large-v2` | faster-whisper 模型名或本地模型目录（本地目录优先） |
| `SPEECH_STT_LOCAL_FILES_ONLY` | `1` | 离线模式：只读本地模型目录／本机缓存，不联网下载；设为 `0` 才允许联网 |
| `SPEECH_STT_DEVICE` | `auto` | `auto`（有 CUDA 用 `cuda`，失败回退 `cpu`）、`cuda`、`cpu` |
| `SPEECH_STT_COMPUTE_TYPE` | `auto` | `auto`（cuda→`float16`，cpu→`int8`）或 `float16`、`int8`、`int8_float16` 等 |
| `SPEECH_STT_LANGUAGE` | `zh` | 识别语言，空字符串为自动检测 |
| `SPEECH_STT_BEAM_SIZE` | `5` | 解码 beam 大小 |
| `SPEECH_STT_INITIAL_PROMPT` | `以下是普通话的句子。` | 初始提示词，空字符串关闭 |
| `SPEECH_STT_MAX_BYTES` | `20971520` | 单条音频请求体上限（字节） |
| `SPEECH_STT_MAX_AUDIO_SECONDS` | `120` | 单条音频时长上限（秒） |

Java 后端对应配置为 `AD_SCALE_STT_URL`（默认 `http://127.0.0.1:8090`）和 `AD_SCALE_STT_TIMEOUT_MS`（默认 `120000`）。

## 接口

所有响应均为 JSON（UTF-8）。错误统一 `{"code":"...","message":"..."}`。

| 方法与路径 | 说明 |
| --- | --- |
| `GET /health`、`GET /speech/health` | `{"status":"ok","service":"speech-stt","model":"large-v2","device":"cuda","computeType":"float16","language":"zh","localFilesOnly":true}` |
| `POST /transcribe` | Java 后端使用的直连路径。请求体为音频字节，`Content-Type` 可为 `audio/webm`（webm/opus）、`audio/wav`、`audio/ogg`、`audio/mp4`、`audio/mpeg`；可选查询参数 `item` 回显 |
| `POST /speech/transcribe` | 同 `/transcribe`，保留给 PR #57 的 Vite `/speech` 开发代理 |

成功响应示例（`POST /speech/transcribe?item=11`）：

```json
{
  "text": "皮球、国旗、树木",
  "language": "zh",
  "durationSeconds": 3.21,
  "model": "large-v2",
  "device": "cuda",
  "item": 11
}
```

错误码：`EMPTY_AUDIO`（400）、`INVALID_AUDIO`（400，无法解码）、`AUDIO_TOO_LARGE`（413）、`AUDIO_TOO_LONG`（413）、`TRANSCRIPTION_FAILED`（500）、`METHOD_NOT_ALLOWED`（405）、`NOT_FOUND`（404）。识别不到语音时返回 200 且 `text` 为空字符串。Java 后端会将其映射为 422（无法解码）、413（超限）或 503（服务不可用／超时），不把内部异常直接暴露给前端。

curl 示例（PowerShell）：

```powershell
curl.exe http://127.0.0.1:8090/health
curl.exe -X POST --data-binary "@sample.webm" -H "Content-Type: audio/webm" "http://127.0.0.1:8090/transcribe"
```

## 与前端、后端的联调

- 正式链路：浏览器 → `POST /api/scale-records/{recordId}/speech/transcribe`（Java 会话、CSRF、记录权限）→ 本服务 `/transcribe`（仅本地）。前端不直接请求 8090。
- 录音文件：浏览器 → `POST /api/attachments`（multipart `recordId` + 音频 `file`，T-024 音频附件）。`GET /api/attachments/{attachmentId}` 返回元信息，`GET /api/attachments/{attachmentId}/content` 授权回读，`GET /api/scale-records/{recordId}/attachments` 列出记录全部附件，未引用查询与撤回见 API §3.4。
- PR #57 的 MMSE 页面仍可经 Vite `/speech` 代理调试本服务，但正式页面接入由前端任务负责；T-024 扩展不改前端页面。
- 没有麦克风、未授权麦克风或录不到音频时，页面应保留键盘输入，不要请求本服务。

## 部署、备份与恢复

录音是记录级本地证据，部署和恢复时以下四项必须一起保留，缺一不可：

1. 数据库（包含 `attachment` 等表）；
2. `AD_SCALE_UPLOAD_DIR` 整个目录（UUID 文件名的图片与录音）；
3. `services/speech-stt/models/` 下的模型权重，或 `SPEECH_STT_MODEL` 指向的本地模型目录；
4. Java 后端与 STT 的环境配置（`AD_SCALE_UPLOAD_DIR`、`AD_SCALE_STT_URL`、`AD_SCALE_STT_TIMEOUT_MS`、`SPEECH_STT_*`）。

备份应在停写窗口或数据库一致性快照下进行：用 `mysqldump` 导出数据库，并原样复制上传目录和模型目录（保持目录结构）。

恢复顺序：

1. 停止 Java 后端与 STT 进程；
2. 恢复数据库，再恢复上传目录和模型目录；
3. 启动 STT，检查 `GET /health` 返回的 `model`、`device`；
4. 启动 Java 后端，抽查 `GET /api/attachments/{attachmentId}/content`；文件缺失、长度或 SHA-256 不一致会返回 `503 ATTACHMENT_UNAVAILABLE`，需要从备份重取对应文件。

进程守护：STT 是前台 Python 进程，自身不带守护；生产环境需由 Windows 服务、任务计划或等价进程管理器拉起并配置失败重启。它默认只监听 `127.0.0.1` 且没有鉴权，不要为它配置公网反向代理；对外只暴露 Java 后端的正式接口。

## 验证

```powershell
cd services/speech-stt
python -m unittest test_server -v
```

13 项用例覆盖 wav 解码、经代理路径 `/speech/transcribe` 与直连 `/transcribe`、空请求体、非法音频、超限大小／时长、识别失败、健康检查与 404/405，不加载真实模型。正式后端的录音/转写权限、错误映射和本地联调记录见 [T-024 语音扩展验证记录](../../docs/testing/t024-speech.md)。

真实模型冒烟（需先启动服务）：

```powershell
# 用 Windows 自带中文语音合成一段测试音频
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.SelectVoice('Microsoft Huihui Desktop')
$s.SetOutputToWaveFile("$env:TEMP\ad-scale-stt-zh.wav")
$s.Speak('皮球，国旗，树木。')
$s.Dispose()
curl.exe -X POST --data-binary "@$env:TEMP\ad-scale-stt-zh.wav" -H "Content-Type: audio/wav" "http://127.0.0.1:8090/transcribe"
```

## 实现备注

- Windows + Anaconda 下 `numpy`（MKL）与 `ctranslate2` 会各带一份 `libiomp5md.dll`，`server.py` 在导入前设置 `KMP_DUPLICATE_LIB_OK=TRUE`，否则进程可能因 OpenMP 重复加载直接退出。
- 当前 PyAV 19 的 `av.open` 不接受 `metadata_errors`，`faster_whisper.audio.decode_audio` 会报 `TypeError`。本服务不使用它，而是自行用 PyAV 解码并重采样到 16 kHz 单声道 float32，再把数组交给 `model.transcribe`；`av` 版本变化不影响该路径。
