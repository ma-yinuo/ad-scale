# 本地语音识别服务（faster-whisper）

为 T-005/T-020 的 MMSE 原型表单「患者语音输入」提供语音转文字（STT）。患者版每题点击「语音输入」录音后，页面把录音（浏览器 `MediaRecorder` 的 webm/opus）上传到本服务，识别结果回填到该题原答框并作为「原始语音转文字」显示，患者可继续用键盘修改。

> 范围：原型演示与开发联调。T-018 后端与公共结果表尚无语音／转文字字段（见 [T-020 公共字段映射](../../docs/week2/T-020-公共字段映射.md)），本服务不落库、不进入公共结果；正式接入时由后端或独立服务替换本机地址。

## 模型选择（离线）

默认使用**离线本地模型** `faster-whisper` 的 **`large-v2`**：服务默认 `SPEECH_STT_LOCAL_FILES_ONLY=1`，不访问网络下载权重。模型来源按下列顺序解析（`resolve_model_source`）：

1. `SPEECH_STT_MODEL` 为已存在的本地模型目录（含 `model.bin` 的 CTranslate2 目录）→ 直接使用；
2. 模型短名（默认 `large-v2`）→ 优先使用 `services/speech-stt/models/faster-whisper-<name>/`（或 `models/<name>/`）下的本地权重目录；
3. 没有本地目录时，交给 faster-whisper 在本机 Hugging Face 缓存中查找（仍不联网）；缓存也没有则启动失败并提示。

本机（RTX 5060 Laptop 8 GB）已把 `large-v2` 权重放到 `services/speech-stt/models/faster-whisper-large-v2/`（该目录已加入 `.gitignore`，不入库）。**换一台机器**准备离线模型：把 `Systran/faster-whisper-large-v2` 的 CTranslate2 目录（`model.bin`、`config.json`、`tokenizer.json`、`vocabulary.txt` 等）放到 `services/speech-stt/models/faster-whisper-large-v2/`，或直接设置 `SPEECH_STT_MODEL` 指向已有本地目录。需要联网下载时（可选，不推荐在演示环境使用）先执行：

```powershell
huggingface-cli download Systran/faster-whisper-large-v2 --local-dir services/speech-stt/models/faster-whisper-large-v2
```

中文简体识别准确度明显好于 `small`；有 CUDA 时用 `float16`，无显卡时自动回退 CPU `int8`。两种模式的实测（3.2 秒合成的普通话测试音频「皮球，国旗，树木」）：

| 模型 / 设备 | 加载 | 识别（单条 3.2 秒） | 结果 |
| --- | --- | --- | --- |
| `large-v2` / CUDA `float16` | 约 5.5 秒 | 约 1.3–1.9 秒 | 啤酒、国旗、树木（TTS 音色导致的误差，简体） |
| `large-v2` / CPU `int8` | 约 7.3 秒 | 约 6.2 秒 | 同上 |
| `small` / CUDA `float16` | 约 1.8 秒 | 约 0.3–0.7 秒 | 啤酒、果棋、樹木（繁体、错字更多） |

- 禁止联网下载（强制离线）时保持默认 `SPEECH_STT_LOCAL_FILES_ONLY=1`；设为 `0` 才允许 faster-whisper 访问 Hugging Face（可配合 `HF_ENDPOINT=https://hf-mirror.com`）。
- 模型只加载一次并常驻内存；识别请求串行排队（同一时间只有一条转录，避免占满显存）。
- 默认传 `initial_prompt="以下是普通话的句子。"`，减少繁体输出并稳定标点；可设为空字符串关闭。

## 启动

> 一键初始化（虚拟环境 + 依赖 + `large-v2` 模型下载）：在仓库根目录运行
> `python scripts/setup-speech.py`，详见 `python scripts/setup-speech.py --help`。
> 下方为等价的手工步骤。

```powershell
cd services/speech-stt
python -m pip install -r requirements.txt
python server.py
```

启动后日志显示模型、来源、设备与监听地址，默认 `http://127.0.0.1:8090`。离线模型缺失时会启动失败并提示模型目录或缓存不存在。

### 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `SPEECH_STT_HOST` | `127.0.0.1` | 监听地址，默认仅本机可访问 |
| `SPEECH_STT_PORT` | `8090` | 监听端口 |
| `SPEECH_STT_MODEL` | `large-v2` | faster-whisper 模型名或本地模型目录（本地目录优先，见上节） |
| `SPEECH_STT_LOCAL_FILES_ONLY` | `1` | 离线模式：只读本地模型目录／本机缓存，不联网下载；设为 `0` 才允许联网 |
| `SPEECH_STT_DEVICE` | `auto` | `auto`（有 CUDA 用 `cuda`，失败回退 `cpu`）、`cuda`、`cpu` |
| `SPEECH_STT_COMPUTE_TYPE` | `auto` | `auto`（cuda→`float16`，cpu→`int8`）或 `float16`、`int8`、`int8_float16` 等 |
| `SPEECH_STT_LANGUAGE` | `zh` | 识别语言，空字符串为自动检测 |
| `SPEECH_STT_BEAM_SIZE` | `5` | 解码 beam 大小 |
| `SPEECH_STT_INITIAL_PROMPT` | `以下是普通话的句子。` | 初始提示词，空字符串关闭 |
| `SPEECH_STT_MAX_BYTES` | `20971520` | 单条音频请求体上限（字节） |
| `SPEECH_STT_MAX_AUDIO_SECONDS` | `120` | 单条音频时长上限（秒） |

## 接口

所有响应均为 JSON（UTF-8）。错误统一 `{"code":"...","message":"..."}`。

| 方法与路径 | 说明 |
| --- | --- |
| `GET /health`、`GET /speech/health` | `{"status":"ok","service":"speech-stt","model":"large-v2","device":"cuda","computeType":"float16","language":"zh","localFilesOnly":true}` |
| `POST /transcribe`、`POST /speech/transcribe` | 请求体为音频字节，`Content-Type` 可为 `audio/webm`（webm/opus）、`audio/wav`、`audio/ogg` 等；可选查询参数 `item` 回显题号 |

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

错误码：`EMPTY_AUDIO`（400）、`INVALID_AUDIO`（400，无法解码）、`AUDIO_TOO_LARGE`（413）、`AUDIO_TOO_LONG`（413）、`TRANSCRIPTION_FAILED`（500）、`METHOD_NOT_ALLOWED`（405）、`NOT_FOUND`（404）。识别不到语音时返回 200 且 `text` 为空字符串。

curl 示例（PowerShell）：

```powershell
curl.exe http://127.0.0.1:8090/health
curl.exe -X POST --data-binary "@sample.webm" -H "Content-Type: audio/webm" "http://127.0.0.1:8090/speech/transcribe?item=11"
```

## 与前端联调

- 原型页 `SPEECH.stt`（`prototypes/week1/T-005-复杂记录与复核原型/assets/mmse-data.js`）向同源 `POST /speech/transcribe` 发送录音 blob；`mmse-form.js` 的 `finishVoice` 回填原答并显示「正在识别／已识别／识别失败」提示。
- 医生评分版（`mmse-form-scored.html`）每题／题组的「患者录音」播放随仓库的虚构示例音频（`assets/patient-voice/item-XX.webm`，由 Windows 中文语音合成，T-018 暂无患者语音存储字段），点击旁边「转文字」将该音频上传本服务，结果显示在相邻「录音转文字」区；医生复核页（`mmse-review.html`）的患者语音块同样可播放并「转文字」。
- Vite 开发与演示服务（`frontend/vite.config.ts`）把 `/speech` 代理到 `AD_SCALE_STT_TARGET`（默认 `http://127.0.0.1:8090`）；`frontend/.env.example` 有示例。`node frontend/tests/t019-demo.mjs` 与 `npm run dev` 均生效。
- 没有麦克风、未授权麦克风或录不到音频（「模拟录音」）时，页面不请求本服务，沿用各题示例转写并明确标注「模拟录音示例转写」，方便离线演示。
- 构建产物 `frontend/dist` 为纯静态文件，部署时需由反向代理把同源 `/speech` 转发到本服务，本仓库暂未包含该部署配置。

## 验证

```powershell
cd services/speech-stt
python -m unittest test_server -v
```

11 项用例覆盖 wav 解码、经代理路径 `/speech/transcribe` 与直连 `/transcribe`、空请求体、非法音频、超限大小／时长、识别失败、健康检查与 404/405，不加载真实模型。

端到端检查（真实模型 + 最新前端页面 + 无头浏览器；需先启动本服务与演示服务，见 `frontend/tests/mmse-stt-check.py` 文件头说明）：

```powershell
# 终端 1：语音识别服务
cd services/speech-stt
python server.py
# 终端 2：最新前端演示服务（直接读取仓库当前工作区文件）
cd frontend
node tests/t019-demo.mjs
# 终端 3：运行端到端检查
python frontend/tests/mmse-stt-check.py
```

脚本自动用 `doctor` / `test-fixture` 登录，检查医生评分版 18 处「患者录音 + 转文字」、2.4／2.11–2.13／2.14–2.18 的真实识别结果与播放、复核页 2.1／2.24／2.29 的弹窗转文字、患者版 `SPEECH.stt`，通过时输出 `ALL MMSE STT CHECKS PASSED`。

真实模型冒烟（需先启动服务）：

```powershell
# 用 Windows 自带中文语音合成一段测试音频
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.SelectVoice('Microsoft Huihui Desktop')
$s.SetOutputToWaveFile("$env:TEMP\mmse-zh.wav")
$s.Speak('皮球，国旗，树木。')
$s.Dispose()
curl.exe -X POST --data-binary "@$env:TEMP\mmse-zh.wav" -H "Content-Type: audio/wav" "http://127.0.0.1:8090/speech/transcribe?item=11"
```

## 实现备注

- Windows + Anaconda 下 `numpy`（MKL）与 `ctranslate2` 会各带一份 `libiomp5md.dll`，`server.py` 在导入前设置 `KMP_DUPLICATE_LIB_OK=TRUE`，否则进程可能因 OpenMP 重复加载直接退出。
- 当前 PyAV 19 的 `av.open` 不接受 `metadata_errors`，`faster_whisper.audio.decode_audio` 会报 `TypeError`。本服务不使用它，而是自行用 PyAV 解码并重采样到 16 kHz 单声道 float32，再把数组交给 `model.transcribe`；`av` 版本变化不影响该路径。
