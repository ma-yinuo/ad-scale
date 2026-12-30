# 语音播报原型（TTS 双轨）

状态：**原型验证，未分配任务编号，不是正式系统**。用于验证“量表题目语音播报”的可行方案：固定题目预生成、临时新题目在线合成、断网自动落回本地。

依据：组长临时要求（语音播报题目，实时生成 + 预制兜底）与 `prototypes/week1/README.md` 的验证边界。正式接入由 T-020 前端 / 后续后端任务决定，接口以 `docs/week1/api.md` 评审结果为准。

## 方案

| 场景 | 路径 | 说明 |
|---|---|---|
| 固定题目 | 预生成静态文件（`audio/` + `manifest.json`） | 由 `prewarm.py` 离线生成，前端直接播放，不联网也可用 |
| 临时/新增题目 | 请求 `/api/speech/tts`，在线 edge-tts 优先 | 质好、标准普通话；本机实测 2–4 秒/句 |
| 在线失败/超时/断网 | 自动落回本地 Piper | 本机实测 0.25–0.43 秒/句；机械感明显，仅兜底 |
| 同一句再次请求 | 服务端按文本 hash 缓存（`cache/`） | 第二次命中直接返回 |

本机实测（2026-12-16，CPU、16 逻辑核、无 GPU）：edge-tts 晓晓 2.2–2.4 s/句；云希 2.9–3.6 s/句；Piper `zh_CN-huayan-medium` 0.25–0.43 s/句（RTF≈0.06，模型加载约 0.7 s）。

## 文件

| 文件 | 作用 |
|---|---|
| `server.py` | 本地 HTTP 原型服务：静态页、`/api/speech/tts`、`/api/speech/manifest`、`/api/speech/health` |
| `prewarm.py` | 批量预生成固定题目（在线优先，失败用 Piper），断点续跑，产出 `audio/manifest.json` |
| `texts.json` | 示例题目（SCD-Q9 九题 + MMSE 两条指令）；上线前替换为实际题目文本 |
| `index.html` | 演示页：预生成题目列表 + 临时题目输入，展示来源/缓存/耗时 |
| `speech-client.js` | 浏览器播报客户端（`window.ADSpeech`）：调用本服务、失败回退浏览器 `speechSynthesis`；自动模式给既有原型页注入朗读按钮 |
| `requirements.txt` | 原型 Python 依赖 |

> 最新前端已接入本播报（**PR #30 原先未合并进 main，本次一并合入并接入**）：
> - T-005 MMSE 表单页的「朗读题目」「医生录音」：`MMSE.SPEECH.tts` 优先调用 `window.ADSpeech`（本服务），失败自动回退浏览器语音；
> - T-004 原型页（`docs/week1/prototype/`）：经前端 Vite 提供并注入 `speech-client.js` 自动模式，题目 `legend` 与评估卡片 `h3` 旁自动出现朗读按钮（开发与构建都注入，不改原型源文件）；
> - 正式 Vue 前端：`frontend/index.html` 加载客户端，`ScaleFieldInput.vue` 的每题 `legend` 旁有「朗读」按钮（`src/speech.ts` + `SpeechButton.vue`），SCD-Q9 等所有用该组件渲染的题目均可播报。
> - Vite 把 `/speech-broadcast/speech-client.js` 提供给浏览器（`frontend/vite.config.ts`），构建时复制到 `dist/speech-broadcast/`；客户端默认请求 `http://127.0.0.1:8787/api/speech/tts`，可用 `window.AD_SPEECH_BASE` 覆盖。

## 环境与运行

要求 Python 3.11（Piper 的 Windows wheel 为 cp39-abi3，3.11 已验证）。

> 一键初始化（虚拟环境 + 依赖 + Piper/g2pW 模型下载，可加 `--prewarm` 生成固定题目音频）：
> 在仓库根目录运行 `python scripts/setup-speech.py`，详见 `python scripts/setup-speech.py --help`。
> 下方为等价的手工步骤。

```powershell
# 1) 安装依赖（建议虚拟环境）
python -m venv tools\speech-venv
tools\speech-venv\Scripts\python -m pip install -r prototypes\speech-broadcast\requirements.txt

# 2) 本地 Piper 模型（zh_CN-huayan-medium，约 61 MB，不入库）
#    把 zh_CN-huayan-medium.onnx 和 .onnx.json 放到 prototypes/speech-broadcast/models/
#    （server.py 默认自动使用该路径；也可用 PIPER_MODEL 指向任意目录）
#    模型源：https://huggingface.co/rhasspy/piper-voices/tree/main/zh/zh_CN/huayan/medium
#    国内可改用镜像：https://hf-mirror.com/rhasspy/piper-voices/resolve/main/zh/zh_CN/huayan/medium/zh_CN-huayan-medium.onnx
#    中文音素资源放到 models/g2pW/：解压 g2pw.tar.gz 得到 g2pw.onnx、config.py、
#    POLYPHONIC_CHARS.txt、MONOPHONIC_CHARS.txt、version；再放入 g2pW 包的 3 个查找表
#    bopomofo_to_pinyin_wo_tune_dict.json、char_bopomofo_dict.json、bert-base-chinese_s2t_dict.txt
#    （可 pip install --no-deps g2pW 后从 g2pw 目录复制；BertTokenizer 首次使用需缓存
#      bert-base-chinese 分词器，联网一次或设置 HF_ENDPOINT 镜像；此后可断网使用）
#    g2pw.tar.gz 镜像：https://hf-mirror.com/datasets/rhasspy/piper-checkpoints/resolve/main/zh/zh_CN/_resources/g2pw.tar.gz?download=true

# 3) 启动（默认端口 8787；已放 models/ 下时无需设置 PIPER_MODEL）
tools\speech-venv\Scripts\python prototypes\speech-broadcast\server.py --port 8787

# 4) 浏览器打开 http://127.0.0.1:8787/
```

> 本机已安装 `edge-tts 7.4.3`、`piper-tts 1.9.3` 与 `models/zh_CN-huayan-medium.onnx`（`.gitignore` 已忽略 `models/`、`cache/`、`audio/`），直接运行 `python prototypes/speech-broadcast/server.py` 即可。

预生成固定题目（断点续跑；`--force` 重做）：

```powershell
tools\speech-venv\Scripts\python prototypes\speech-broadcast\prewarm.py `
  --texts texts.json --out audio --voice zh-CN-XiaoxiaoNeural
```

`pip` 依赖解析卡住时可直接用镜像/手动装：先 `--no-deps` 装 `piper-tts`，再装 `onnxruntime pathvalidate`（其传递依赖 `numpy sympy mpmath protobuf coloredlogs humanfriendly packaging flatbuffers`）。

## 接口约定（原型）

`GET /api/speech/tts?text=<题目>&voice=zh-CN-XiaoxiaoNeural&engine=auto|edge|piper`

- 成功：返回音频字节；`Content-Type: audio/mpeg`（edge）或 `audio/wav`（piper）
- 响应头：`X-TTS-Source: edge|piper`、`X-TTS-Cache: hit|miss`、`X-TTS-Voice`、`X-TTS-Elapsed-Ms`，回退时带 `X-TTS-Fallback: 1` 与 `X-TTS-Edge-Error`
- 错误：`400 TEXT_REQUIRED / TEXT_TOO_LONG / VOICE_INVALID`；`503 EDGE_UNAVAILABLE / TTS_UNAVAILABLE`（在线与本地均不可用）
- `engine`：`auto` 在线优先+本地兜底；`edge` 仅在线；`piper` 仅本地（用于验收断网场景）

`GET /api/speech/manifest`：返回 `audio/manifest.json`（无文件时为空清单）。

`GET /api/speech/health`：依赖与模型状态。

## 验收点（建议给 T-022 / 后续测试）

1. 有预生成文件时：断网也能播放固定题目（静态文件，零请求）。
2. 联网时：临时题目 2–4 秒出音频，来源=edge。
3. 断开网络或让 edge 失败：同一请求自动返回 Piper 音频（`X-TTS-Fallback: 1`），≤1 秒。
4. 同一句第二次请求：`X-TTS-Cache: hit`，明显更快。

## 限制与待确认

- edge-tts 走的是微软公开的在线接口，**非正式 API**，音色/可用性可能变化；题目文本会发送到该服务。是否允许在课程项目中使用，需组长/老师确认。
- Piper 仅为兜底：音色单一、多音字和声调较弱（已试听反馈“机械感重、发音不标准”）。
- 生成音频按 MP3/WAV 存在 `cache/`、`audio/`，均在 `.gitignore` 中，不入库。
- 本原型用 Python 只为验证方案；正式实现应落到已确定的 Java 21 + Spring Boot 技术栈，或由后端统一转发。
- 连续点击并发请求、长文本分段、音频跨端格式转换尚未处理。
- 题目文本来源：`texts.json` 目前是演示文本，正式题目清单需从字段字典/原量表核对。

## 在其他页面中接入

1. 页面引入 `speech-client.js`（或使用前端 Vite 提供的 `/speech-broadcast/speech-client.js`）。
2. 任意元素加 `data-speech="要朗读的文本"`，点击即播报；再点一次停止；页面内一次只播一条；第二行/自动模式见下节。
3. 客户端默认请求 `http://127.0.0.1:8787/api/speech/tts`，可用 `window.AD_SPEECH_BASE` 覆盖（设为空字符串表示同源 `/api/speech/tts`，由反向代理转发）；服务不可用时自动回退浏览器 `speechSynthesis`。
4. 需先启动 `server.py`（默认 8787）；服务端已允许 `Access-Control-Allow-Origin: *`，Vite 页面（如 52921）与 `file://` 均可直接跨域请求。
5. 编程接口：`window.ADSpeech.speak(text, { voice, engine, onSource, onEnd })`、`stop()`、`pause()`、`resume()`、`inject()`。

示例：

```html
<script src="/speech-broadcast/speech-client.js"></script>
<button type="button" data-speech="请闭上您的眼睛">🔊 朗读</button>
```

### 已接入位置（最新前端）

- **Vue 正式前端**（`frontend/`）：`index.html` 引入客户端；`ScaleFieldInput.vue` 每题 `legend` 旁渲染 `SpeechButton.vue`，点击调用 `src/speech.ts` → `window.ADSpeech.speak`（未加载客户端时回退 `speechSynthesis`）。覆盖 SCD-Q9 等所有使用该组件渲染的题目；`node tests/t019-demo.mjs` 启动后即可在量表页面看到朗读按钮。
- **T-005 MMSE 高保真页**（`prototypes/week1/T-005-复杂记录与复核原型/mmse-*.html`）：Vite 以 `/mmse-prototype/` 提供页面时注入 `/speech-broadcast/speech-client.js`（构建时同样注入并复制到 `dist/speech-broadcast/`）。`assets/mmse-data.js` 的 `SPEECH.tts` 优先调用 `ADSpeech.speak`（返回 `mode: 'speech-broadcast'`），服务不可用时回退浏览器语音；`assets/mmse-form.js` 的取消/暂停/继续同步调用 `ADSpeech.stop/pause/resume`。
- **T-004 原型页**（`docs/week1/prototype/*.html`）：Vite 开发与构建时在页面 `</body>` 前注入带 `data-speech-auto="1"` 的客户端（不改源文件），自动给以下结构加朗读按钮（圆形浅底小喇叭，播放时高亮）：
  - 题目 `<legend>`（`t004-fe1.html` 的 SCD-Q9 九题等）
  - 患者端 / 家属端门户评估卡片标题 `.assessment-card h3`（`patient.html`、`family.html`）
  - T-005 低保证真原型 `.item-row .label` 与 `.z1 div[style*="font-size:16px"]`（`complex-record.html` 等）
- 检查脚本：`python frontend/tests/speech-broadcast-check.py`（需演示服务 52921 + 本服务 8787，无头 Chrome/Edge）。

## 不修改既有页面：通过 `/group/` 路由自动注入（原型服务自带方式）

`server.py` 会以仓库根为根目录提供 `http://127.0.0.1:8787/group/<仓库内相对路径>`，在返回 HTML 时于 `</body>` 前注入：

```html
<script src="/speech-client.js" data-speech-auto="1" data-ad-speech-injected="1"></script>
```

注入只发生在响应里，**不改仓库中的任何页面文件**。客户端带 `data-speech-auto` 时会自动给页面中的题目 `legend`、T-005 题目标签、指导语文字卡与评估卡片标题加朗读按钮（样式由脚本注入，不依赖页面原有 CSS）。

`/group/` 的根目录默认是仓库根；可用环境变量 `GROUP_ROOT` 指向某个 PR 的 worktree，方便对未合并页面做演示，例如：

```bash
GROUP_ROOT="C:/.../review/pr24-site" python server.py --port 8793
```

可直接打开：

- T-004：`http://127.0.0.1:8787/group/docs/week1/prototype/t004-fe1.html`
- T-005：`http://127.0.0.1:8787/group/prototypes/week1/T-005-复杂记录与复核原型/complex-record.html`
- 患者端答题演示：`http://127.0.0.1:8787/patient-fill.html`（独立演示页，题面取自 SCD-Q9，不保存不提交）

中文路径可直接粘贴到浏览器，浏览器会自动编码。页面重新渲染或应用切换时，客户端用 `MutationObserver` 自动补按钮。

