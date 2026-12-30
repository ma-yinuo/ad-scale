#!/usr/bin/env python3
"""语音播报最小原型：在线 edge-tts 优先，失败落回本地 Piper。

只依赖标准库 + 两个可选合成后端（edge-tts / piper-tts）。
这不是正式后端，是方案验证：接口、字段名与错误行为供 T-020 前端和
正式 Java 服务参考，正式实现以 `docs/week1/api.md` 的评审结果为准。

运行：
    python server.py --port 8787
环境变量：
    PIPER_MODEL        本地 Piper 模型路径（.onnx）；未设置时自动使用
                       models/zh_CN-huayan-medium.onnx（若存在，模型文件不入库）
    TTS_EDGE_TIMEOUT   在线合成超时秒数，默认 8
"""
from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import os
import re
import threading
import time
import urllib.parse
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

BASE = Path(__file__).resolve().parent
# /group/ 的根目录；可用环境变量 GROUP_ROOT 指到某个 PR 的 worktree 做演示
REPO_ROOT = Path(os.environ.get("GROUP_ROOT") or BASE.parents[1]).resolve()
CACHE_DIR = BASE / "cache"
AUDIO_DIR = BASE / "audio"
DEFAULT_PIPER_MODEL = BASE / "models" / "zh_CN-huayan-medium.onnx"
DEFAULT_VOICE = "zh-CN-XiaoxiaoNeural"
MAX_TEXT = 500
VOICE_RE = re.compile(r"^zh-CN-[A-Za-z]+Neural$")
INJECT_TAG = (
    '<script src="/speech-client.js" data-speech-auto="1" '
    'data-ad-speech-injected="1"></script>\n'
)

_piper_lock = threading.Lock()
_piper_state = {
    "model": (
        os.environ.get("PIPER_MODEL", "").strip()
        or (str(DEFAULT_PIPER_MODEL) if DEFAULT_PIPER_MODEL.is_file() else "")
    ),
    "voice": None,
    "error": None,
}


def normalize_text(text: str) -> str:
    """去掉首尾空白并压缩空白，避免同一句话因空格不同重复缓存。"""
    return re.sub(r"\s+", " ", (text or "").strip())


def text_key(text: str, voice: str) -> str:
    return hashlib.sha256(f"{voice}|{text}".encode("utf-8")).hexdigest()[:32]


def synth_edge(text: str, voice: str, out_path: Path) -> None:
    """调用 edge-tts 合成 mp3；失败或超时抛异常，由调用方决定兜底。"""
    import edge_tts

    timeout = float(os.environ.get("TTS_EDGE_TIMEOUT", "8"))

    async def _run() -> None:
        communicate = edge_tts.Communicate(text, voice)
        await communicate.save(str(out_path))

    asyncio.run(asyncio.wait_for(_run(), timeout=timeout))


def _load_piper():
    if _piper_state["voice"] is not None:
        return _piper_state["voice"]
    if _piper_state["error"]:
        return None
    model = _piper_state["model"]
    if not model or not Path(model).exists():
        _piper_state["error"] = "PIPER_MODEL 未设置或模型文件不存在"
        return None
    try:
        import piper_tts

        _piper_state["voice"] = piper_tts.PiperVoice.load(
            model, download_dir=str(BASE / "models")
        )
    except Exception as exc:  # noqa: BLE001 - 依赖可能未安装
        _piper_state["error"] = f"{type(exc).__name__}: {exc}"[:160]
    return _piper_state["voice"]


def synth_piper(text: str, out_path: Path) -> float:
    """本地 Piper 合成 wav，返回音频时长秒；失败抛异常。"""
    with _piper_lock:
        voice = _load_piper()
        if voice is None:
            raise RuntimeError(_piper_state["error"] or "Piper 不可用")
        chunks = list(voice.synthesize(text))
    if not chunks:
        raise RuntimeError("Piper 没有产生音频")
    first = chunks[0]
    with wave.open(str(out_path), "wb") as wav:
        wav.setnchannels(first.sample_channels)
        wav.setsampwidth(first.sample_width)
        wav.setframerate(first.sample_rate)
        for chunk in chunks:
            wav.writeframes(chunk.audio_int16_bytes)
    total = sum(len(chunk.audio_int16_array) for chunk in chunks)
    return total / first.sample_rate


def manifest_payload() -> dict:
    path = AUDIO_DIR / "manifest.json"
    if path.is_file():
        return json.loads(path.read_text(encoding="utf-8"))
    return {"voice": DEFAULT_VOICE, "generatedAt": None, "items": []}


class Handler(BaseHTTPRequestHandler):
    server_version = "speech-broadcast/1.0"

    def log_message(self, fmt, *args):  # noqa: A003 - 标准库签名
        print(f"[{time.strftime('%H:%M:%S')}] " + fmt % args, flush=True)

    def do_OPTIONS(self):  # noqa: N802
        self.send_response(204)
        self._cors()
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self):  # noqa: N802
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        query = urllib.parse.parse_qs(parsed.query)
        try:
            if path == "/api/speech/tts":
                self._handle_tts(query)
                return
            if path == "/api/speech/manifest":
                self._send_json(200, manifest_payload())
                return
            if path == "/api/speech/health":
                self._send_json(
                    200,
                    {
                        "edge": _has_module("edge_tts"),
                        "piper": _has_module("piper_tts"),
                        "piperModel": _piper_state["model"] or None,
                        "piperError": _piper_state["error"],
                        "defaultVoice": DEFAULT_VOICE,
                    },
                )
                return
            if path.startswith("/group/"):
                self._serve_group(path[len("/group/"):])
                return
            self._serve_static(path)
        except Exception as exc:  # noqa: BLE001 - 原型服务统一 500
            self._send_json(500, {"error": "INTERNAL_ERROR", "message": f"{type(exc).__name__}: {exc}"[:300]})

    def _handle_tts(self, query: dict) -> None:
        text = normalize_text(query.get("text", [""])[0])
        voice = (query.get("voice", [DEFAULT_VOICE])[0] or DEFAULT_VOICE).strip()
        engine = (query.get("engine", ["auto"])[0] or "auto").lower()
        if engine not in ("auto", "edge", "piper"):
            engine = "auto"
        if not text:
            self._send_json(400, {"error": "TEXT_REQUIRED", "message": "text 不能为空"})
            return
        if len(text) > MAX_TEXT:
            self._send_json(400, {"error": "TEXT_TOO_LONG", "message": f"text 超过 {MAX_TEXT} 字"})
            return
        if not VOICE_RE.match(voice):
            self._send_json(400, {"error": "VOICE_INVALID", "message": f"voice 需为 zh-CN-*-Neural：{voice}"})
            return

        started = time.perf_counter()
        key = text_key(text, voice)
        edge_path = CACHE_DIR / f"edge-{key}.mp3"
        piper_path = CACHE_DIR / f"piper-{key}.wav"
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        edge_error = None

        if engine in ("auto", "edge"):
            if edge_path.is_file():
                self._serve_audio(edge_path, "audio/mpeg", "edge", "hit", voice, started)
                return
            try:
                tmp = edge_path.with_suffix(".mp3.part")
                synth_edge(text, voice, tmp)
                tmp.replace(edge_path)
                self._serve_audio(edge_path, "audio/mpeg", "edge", "miss", voice, started)
                return
            except Exception as exc:  # noqa: BLE001
                edge_error = f"{type(exc).__name__}: {exc}"[:160]
                if engine == "edge":
                    self._send_json(503, {"error": "EDGE_UNAVAILABLE", "message": edge_error})
                    return

        if piper_path.is_file():
            self._serve_audio(piper_path, "audio/wav", "piper", "hit", voice, started, edge_error)
            return
        try:
            tmp = piper_path.with_suffix(".wav.part")
            synth_piper(text, tmp)
            tmp.replace(piper_path)
            self._serve_audio(piper_path, "audio/wav", "piper", "miss", voice, started, edge_error)
        except Exception as exc:  # noqa: BLE001
            piper_error = f"{type(exc).__name__}: {exc}"[:160]
            errors = {"EDGE_UNAVAILABLE": edge_error, "PIPER_UNAVAILABLE": piper_error}
            self._send_json(503, {"error": "TTS_UNAVAILABLE", "message": "在线与本地合成均不可用", "detail": errors})

    def _serve_audio(
        self,
        path: Path,
        ctype: str,
        source: str,
        cache: str,
        voice: str,
        started: float,
        edge_error: str | None = None,
    ) -> None:
        data = path.read_bytes()
        self.send_response(200)
        self._cors()
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-TTS-Source", source)
        self.send_header("X-TTS-Cache", cache)
        self.send_header("X-TTS-Voice", voice)
        self.send_header("X-TTS-Elapsed-Ms", str(int((time.perf_counter() - started) * 1000)))
        if edge_error:
            self.send_header("X-TTS-Fallback", "1")
            self.send_header("X-TTS-Edge-Error", edge_error.replace("\r", " ").replace("\n", " ")[:120])
        self.end_headers()
        self.wfile.write(data)

    def _serve_static(self, path: str) -> None:
        rel = path.lstrip("/") or "index.html"
        target = (BASE / rel).resolve()
        if not str(target).startswith(str(BASE.resolve())):
            self._send_json(403, {"error": "FORBIDDEN"})
            return
        if not target.is_file():
            self._send_json(404, {"error": "NOT_FOUND", "message": path})
            return
        ctype = {
            ".html": "text/html; charset=utf-8",
            ".json": "application/json; charset=utf-8",
            ".js": "text/javascript; charset=utf-8",
            ".css": "text/css; charset=utf-8",
            ".mp3": "audio/mpeg",
            ".wav": "audio/wav",
        }.get(target.suffix.lower(), "application/octet-stream")
        data = target.read_bytes()
        self.send_response(200)
        self._cors()
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _serve_group(self, rel_path: str) -> None:
        """提供仓库内既有页面，并在 HTML 返回前注入语音客户端（不改原文件）。"""
        rel = urllib.parse.unquote(rel_path).lstrip("/") or "index.html"
        target = (REPO_ROOT / rel).resolve()
        if not str(target).startswith(str(REPO_ROOT.resolve())):
            self._send_json(403, {"error": "FORBIDDEN"})
            return
        if not target.is_file():
            self._send_json(404, {"error": "NOT_FOUND", "message": rel_path})
            return
        ctype = {
            ".html": "text/html; charset=utf-8",
            ".json": "application/json; charset=utf-8",
            ".js": "text/javascript; charset=utf-8",
            ".css": "text/css; charset=utf-8",
            ".mp3": "audio/mpeg",
            ".wav": "audio/wav",
        }.get(target.suffix.lower(), "application/octet-stream")
        data = target.read_bytes()
        if target.suffix.lower() == ".html":
            html = data.decode("utf-8", errors="replace")
            if ("data-ad-speech-injected" not in html and "speech-client.js" not in html
                    and "</body>" in html):
                html = html.replace("</body>", INJECT_TAG + "</body>", 1)
            data = html.encode("utf-8")
        self.send_response(200)
        self._cors()
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _send_json(self, code: int, payload: dict) -> None:
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self._cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _cors(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Expose-Headers", "X-TTS-Source, X-TTS-Cache, X-TTS-Voice, X-TTS-Elapsed-Ms, X-TTS-Fallback")


def _has_module(name: str) -> bool:
    try:
        __import__(name)
    except Exception:  # noqa: BLE001
        return False
    return True


def main() -> None:
    parser = argparse.ArgumentParser(description="语音播报最小原型")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8787)
    args = parser.parse_args()
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    print(f"语音播报原型：http://{args.host}:{args.port}/", flush=True)
    print(f"  TTS:    /api/speech/tts?text=...&voice=...&engine=auto|edge|piper", flush=True)
    print(f"  列表:   /api/speech/manifest", flush=True)
    print(f"  健康:   /api/speech/health", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
