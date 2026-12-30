#!/usr/bin/env python3
"""AD 量表本地语音识别服务（faster-whisper，T-024 扩展）。

Java 后端通过已鉴权的 `/api/scale-records/{recordId}/speech/transcribe` 代理调用本服务：
  GET  /health                服务与模型状态
  GET  /speech/health         同上（兼容 PR #57 的 Vite `/speech` 开发代理）
  POST /transcribe            请求体为音频字节（webm/opus、wav 等），返回 JSON
  POST /speech/transcribe     同上
本服务不持久化录音或转写文本，也不做会话、CSRF 或记录权限校验；因此必须只监听本机
127.0.0.1，由 Java 后端对外提供正式接口，不得直接暴露到公网。

模型默认 faster-whisper large-v2，且默认离线（local_files_only=True）：优先读取
services/speech-stt/models/ 下的本地模型目录，其次读本机 Hugging Face 缓存，不联网下载。
检测到 CUDA 时用 float16，否则回退 CPU int8。
配置见 README.md 的环境变量。
"""

from __future__ import annotations

import os
import sys

# Windows + Anaconda：numpy（MKL）与 ctranslate2 各自加载一份 libiomp5md.dll，
# 需在导入它们之前允许重复加载，否则进程会因 OpenMP 冲突直接退出。
if sys.platform == 'win32':
    os.environ.setdefault('KMP_DUPLICATE_LIB_OK', 'TRUE')

import io
import json
import re
import threading
import time
from dataclasses import dataclass
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Callable
from urllib.parse import parse_qs, urlparse

TARGET_SAMPLE_RATE = 16000
SERVICE_NAME = 'speech-stt'
# 离线模型目录：services/speech-stt/models/（权重文件不入库）。
# 把 CTranslate2 格式的 faster-whisper 模型放在 models/faster-whisper-large-v2/ 即自动离线加载。
LOCAL_MODELS_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'models')


def _env_int(name: str, default: int) -> int:
    raw = os.environ.get(name)
    if raw is None or not raw.strip():
        return default
    try:
        return int(raw.strip())
    except ValueError:
        raise SystemExit('环境变量 %s 需为整数，当前为 %r' % (name, raw))


def _env_float(name: str, default: float) -> float:
    raw = os.environ.get(name)
    if raw is None or not raw.strip():
        return default
    try:
        return float(raw.strip())
    except ValueError:
        raise SystemExit('环境变量 %s 需为数值，当前为 %r' % (name, raw))


def _env_bool(name: str, default: bool) -> bool:
    raw = os.environ.get(name)
    if raw is None or not raw.strip():
        return default
    return raw.strip().lower() not in ('0', 'false', 'no', 'off')


@dataclass
class Config:
    host: str = '127.0.0.1'
    port: int = 8090
    model: str = 'large-v2'
    device: str = 'auto'
    compute_type: str = 'auto'
    language: str = 'zh'
    beam_size: int = 5
    initial_prompt: str = '以下是普通话的句子。'
    max_bytes: int = 20 * 1024 * 1024
    max_audio_seconds: float = 120.0
    # 默认离线：只读本地模型目录／本机 Hugging Face 缓存，不访问网络下载模型
    local_files_only: bool = True

    @classmethod
    def from_env(cls) -> 'Config':
        return cls(
            host=os.environ.get('SPEECH_STT_HOST', cls.host).strip() or cls.host,
            port=_env_int('SPEECH_STT_PORT', cls.port),
            model=os.environ.get('SPEECH_STT_MODEL', cls.model).strip() or cls.model,
            device=(
                os.environ.get('SPEECH_STT_DEVICE', cls.device).strip().lower()
                or cls.device
            ),
            compute_type=(
                os.environ.get('SPEECH_STT_COMPUTE_TYPE', cls.compute_type)
                .strip()
                .lower()
                or cls.compute_type
            ),
            language=os.environ.get('SPEECH_STT_LANGUAGE', cls.language).strip(),
            beam_size=_env_int('SPEECH_STT_BEAM_SIZE', cls.beam_size),
            initial_prompt=os.environ.get(
                'SPEECH_STT_INITIAL_PROMPT', cls.initial_prompt
            ),
            max_bytes=_env_int('SPEECH_STT_MAX_BYTES', cls.max_bytes),
            max_audio_seconds=_env_float(
                'SPEECH_STT_MAX_AUDIO_SECONDS', cls.max_audio_seconds
            ),
            local_files_only=_env_bool(
                'SPEECH_STT_LOCAL_FILES_ONLY', cls.local_files_only
            ),
        )


def resolve_model_source(model: str) -> str:
    """离线优先解析模型来源。

    - `model` 为已存在的本地目录：直接使用；
    - 模型短名（如 `large-v2`）：优先匹配 `models/faster-whisper-<name>/` 或 `models/<name>/`
      （目录内需有 `model.bin`）；找不到时原样返回，交给 faster-whisper 在本机缓存中查找
      （`local_files_only=True` 时不会联网）。
    """
    if os.path.isdir(model):
        return model
    if os.sep not in model and '/' not in model:
        for name in ('faster-whisper-' + model, model):
            candidate = os.path.join(LOCAL_MODELS_DIR, name)
            if os.path.isfile(os.path.join(candidate, 'model.bin')):
                return candidate
    return model


class AudioDecodeError(ValueError):
    """音频字节无法解码为 16 kHz 单声道波形。"""


def decode_audio(data: bytes):
    """把浏览器录制的音频（webm/opus、wav、ogg 等）解码为 16 kHz 单声道 float32。

    不直接使用 faster_whisper.audio.decode_audio：它向 av.open 传入 metadata_errors，
    当前 PyAV 19 不接受该参数。这里自行用 PyAV 解码并重采样。
    """
    import av
    import numpy as np

    if not data:
        raise AudioDecodeError('音频为空')
    try:
        container = av.open(io.BytesIO(data), mode='r')
    except Exception as exc:
        raise AudioDecodeError('无法解析音频：%s' % exc) from exc

    chunks = []
    try:
        with container:
            if not container.streams.audio:
                raise AudioDecodeError('音频不包含音轨')
            resampler = av.audio.resampler.AudioResampler(
                format='s16', layout='mono', rate=TARGET_SAMPLE_RATE
            )
            stream = container.streams.audio[0]
            for frame in container.decode(stream):
                for out in resampler.resample(frame) or []:
                    chunks.append(out.to_ndarray().reshape(-1))
            for out in resampler.resample(None) or []:
                chunks.append(out.to_ndarray().reshape(-1))
    except AudioDecodeError:
        raise
    except Exception as exc:
        raise AudioDecodeError('无法解码音频：%s' % exc) from exc

    if not chunks:
        return np.zeros(0, dtype=np.float32)
    return np.concatenate(chunks).astype(np.float32) / 32768.0


class WhisperTranscriber:
    """持有 faster-whisper 模型，串行处理识别请求。"""

    def __init__(
        self, config: Config, log: Callable[[str], None] = print
    ) -> None:
        self.config = config
        self.model_name = config.model
        self.model_source = resolve_model_source(config.model)
        self.device = ''
        self.compute_type = ''
        self.model = None
        self._lock = threading.Lock()
        self._load(log)

    def _candidates(self) -> list:
        if self.config.device == 'auto':
            candidates = []
            try:
                import ctranslate2

                if ctranslate2.get_cuda_device_count() > 0:
                    compute = self.config.compute_type
                    if compute == 'auto':
                        compute = 'float16'
                    candidates.append(('cuda', compute))
            except Exception as exc:
                print('检测 CUDA 失败，使用 CPU：%s' % exc)
            compute = self.config.compute_type
            if compute == 'auto':
                compute = 'int8'
            candidates.append(('cpu', compute))
            return candidates
        compute = self.config.compute_type
        if compute == 'auto':
            compute = 'float16' if self.config.device == 'cuda' else 'int8'
        return [(self.config.device, compute)]

    def _load(self, log: Callable[[str], None]) -> None:
        from faster_whisper import WhisperModel

        errors = []
        for device, compute_type in self._candidates():
            started = time.time()
            try:
                model = WhisperModel(
                    self.model_source,
                    device=device,
                    compute_type=compute_type,
                    local_files_only=self.config.local_files_only,
                )
            except Exception as exc:
                errors.append('%s/%s：%s' % (device, compute_type, exc))
                log('模型加载失败（%s/%s）：%s' % (device, compute_type, exc))
                continue
            self.model = model
            self.device = device
            self.compute_type = compute_type
            log(
                '已加载 faster-whisper 模型 %s（来源 %s，%s/%s，%.1fs，%s）'
                % (
                    self.config.model,
                    self.model_source,
                    device,
                    compute_type,
                    time.time() - started,
                    '离线' if self.config.local_files_only else '允许联网',
                )
            )
            return
        hint = (
            '；当前为离线模式，请确认 services/speech-stt/models/ 下有本地模型目录'
            '或本机已有缓存（也可设置 SPEECH_STT_LOCAL_FILES_ONLY=0 允许联网下载）'
            if self.config.local_files_only
            else ''
        )
        raise RuntimeError(
            '无法加载 faster-whisper 模型 %s：%s%s'
            % (self.config.model, '；'.join(errors), hint)
        )

    def describe(self) -> dict:
        return {
            'model': self.model_name,
            'device': self.device,
            'computeType': self.compute_type,
            'language': self.config.language,
            'localFilesOnly': self.config.local_files_only,
        }

    def transcribe(self, audio) -> dict:
        if self.model is None:
            raise RuntimeError('语音识别模型未加载')
        with self._lock:
            segments, info = self.model.transcribe(
                audio,
                language=self.config.language or None,
                beam_size=self.config.beam_size,
                vad_filter=True,
                condition_on_previous_text=False,
                initial_prompt=self.config.initial_prompt or None,
            )
            parts = [segment.text.strip() for segment in segments]
        text = re.sub(r'\s+', ' ', ''.join(parts)).strip()
        duration = getattr(info, 'duration', 0.0) or 0.0
        return {
            'text': text,
            'language': getattr(info, 'language', None)
            or self.config.language,
            'durationSeconds': round(float(duration), 2),
        }


class SpeechHTTPServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True
    config: Config
    transcriber: object
    log: Callable[[str], None]


class SpeechRequestHandler(BaseHTTPRequestHandler):
    server_version = 'AdScaleSpeechSTT/1.0'
    protocol_version = 'HTTP/1.1'

    def log_message(self, fmt: str, *args) -> None:
        self.server.log('%s - %s' % (self.address_string(), fmt % args))

    def _send_json(self, status: int, payload: dict) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(body)

    def _error(self, status: int, code: str, message: str) -> None:
        self._send_json(status, {'code': code, 'message': message})

    def _path(self) -> str:
        return urlparse(self.path).path.rstrip('/') or '/'

    def do_GET(self) -> None:  # noqa: N802
        path = self._path()
        if path in ('/health', '/speech/health'):
            payload = {'status': 'ok', 'service': SERVICE_NAME}
            payload.update(self.server.transcriber.describe())
            return self._send_json(200, payload)
        if path in ('/transcribe', '/speech/transcribe'):
            return self._error(405, 'METHOD_NOT_ALLOWED', '请使用 POST 上传音频')
        return self._error(404, 'NOT_FOUND', '未找到接口。')

    def do_POST(self) -> None:  # noqa: N802
        path = self._path()
        if path in ('/health', '/speech/health'):
            return self._error(405, 'METHOD_NOT_ALLOWED', '请使用 GET 查询状态')
        if path not in ('/transcribe', '/speech/transcribe'):
            return self._error(404, 'NOT_FOUND', '未找到接口。')

        config = self.server.config
        length_header = self.headers.get('Content-Length')
        if length_header is None:
            return self._error(411, 'LENGTH_REQUIRED', '缺少 Content-Length')
        try:
            length = int(length_header)
        except ValueError:
            return self._error(400, 'INVALID_REQUEST', 'Content-Length 无效')
        if length <= 0:
            return self._error(400, 'EMPTY_AUDIO', '请求体为空，请上传音频数据')
        if length > config.max_bytes:
            self.close_connection = True
            return self._error(
                413,
                'AUDIO_TOO_LARGE',
                '音频超过大小上限（%d 字节）' % config.max_bytes,
            )
        body = self.rfile.read(length)
        if len(body) < length:
            return self._error(400, 'INVALID_REQUEST', '请求体未完整发送')

        try:
            audio = decode_audio(body)
        except AudioDecodeError as exc:
            return self._error(400, 'INVALID_AUDIO', str(exc))

        duration = len(audio) / float(TARGET_SAMPLE_RATE)
        if duration > config.max_audio_seconds:
            return self._error(
                413,
                'AUDIO_TOO_LONG',
                '音频时长超过上限（%.0f 秒）' % config.max_audio_seconds,
            )

        try:
            result = self.server.transcriber.transcribe(audio)
        except Exception as exc:  # 模型推理失败：返回可读错误，不中断服务
            self.server.log('语音识别失败：%s' % exc)
            return self._error(500, 'TRANSCRIPTION_FAILED', '语音识别失败：%s' % exc)

        payload = {
            'text': result.get('text', ''),
            'language': result.get('language', config.language),
            'durationSeconds': result.get(
                'durationSeconds', round(duration, 2)
            ),
            'model': self.server.transcriber.model_name,
            'device': self.server.transcriber.device,
        }
        item = parse_qs(urlparse(self.path).query).get('item', [None])[0]
        if item:
            payload['item'] = int(item) if item.isdigit() else item
        return self._send_json(200, payload)


def create_server(
    config: Config,
    transcriber: object,
    log: Callable[[str], None] = print,
) -> SpeechHTTPServer:
    server = SpeechHTTPServer((config.host, config.port), SpeechRequestHandler)
    server.config = config
    server.transcriber = transcriber
    server.log = log
    return server


def main() -> int:
    config = Config.from_env()

    def log(message: str) -> None:
        print(
            '[speech-stt %s] %s' % (time.strftime('%H:%M:%S'), message),
            flush=True,
        )

    log(
        '加载 faster-whisper 模型 %s（device=%s，compute_type=%s）…'
        % (config.model, config.device, config.compute_type)
    )
    try:
        transcriber = WhisperTranscriber(config, log)
    except Exception as exc:
        print('[speech-stt] %s' % exc, file=sys.stderr)
        return 1
    try:
        server = create_server(config, transcriber, log)
    except OSError as exc:
        print(
            '[speech-stt] 无法监听 %s:%d：%s'
            % (config.host, config.port, exc),
            file=sys.stderr,
        )
        return 1
    log(
        '语音识别服务已启动：http://%s:%d（POST /speech/transcribe）'
        % (config.host, config.port)
    )
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        log('收到中断，正在停止…')
    finally:
        server.server_close()
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
