"""speech-stt 服务的接口与解码测试（不加载真实模型，使用桩识别器）。

运行（在 services/speech-stt 目录）：
    python -m unittest test_server -v
真实模型冒烟见 README.md 的“验证”一节。
"""

import io
import json
import math
import os
import struct
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
import wave

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import server as stt  # noqa: E402


def make_wav(seconds=1.0, rate=16000):
    buf = io.BytesIO()
    with wave.open(buf, 'wb') as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(rate)
        frames = b''.join(
            struct.pack('<h', int(2000 * math.sin(2 * math.pi * 440 * i / rate)))
            for i in range(int(seconds * rate))
        )
        wav.writeframes(frames)
    return buf.getvalue()


class StubTranscriber:
    model_name = 'stub-model'
    device = 'cpu'
    compute_type = 'int8'

    def __init__(self, text='皮球、国旗、树木', error=None):
        self.text = text
        self.error = error
        self.calls = []

    def describe(self):
        return {
            'model': self.model_name,
            'device': self.device,
            'computeType': self.compute_type,
            'language': 'zh',
        }

    def transcribe(self, audio):
        self.calls.append(audio)
        if self.error is not None:
            raise self.error
        return {
            'text': self.text,
            'language': 'zh',
            'durationSeconds': round(len(audio) / 16000.0, 2),
        }


class SpeechServerTestCase(unittest.TestCase):
    def start_server(self, transcriber, **config_overrides):
        config = stt.Config(host='127.0.0.1', port=0, **config_overrides)
        server = stt.create_server(config, transcriber, log=lambda _msg: None)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(self._stop_server, server, thread)
        return 'http://127.0.0.1:%d' % server.server_address[1]

    @staticmethod
    def _stop_server(server, thread):
        server.shutdown()
        server.server_close()
        thread.join(timeout=5)

    def request(self, base, method, path, body=None, headers=None):
        req = urllib.request.Request(
            base + path, data=body, method=method, headers=headers or {}
        )
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                return resp.status, json.loads(resp.read().decode('utf-8'))
        except urllib.error.HTTPError as err:
            return err.code, json.loads(err.read().decode('utf-8'))

    def test_decode_wav(self):
        audio = stt.decode_audio(make_wav(1.0))
        self.assertEqual(audio.shape, (16000,))
        self.assertEqual(audio.dtype.name, 'float32')
        self.assertGreater(float(abs(audio).max()), 0.0)
        self.assertLessEqual(float(abs(audio).max()), 1.0)

    def test_decode_rejects_invalid_audio(self):
        with self.assertRaises(stt.AudioDecodeError):
            stt.decode_audio(b'not an audio file')
        with self.assertRaises(stt.AudioDecodeError):
            stt.decode_audio(b'')

    def test_resolve_model_source_prefers_local_models_dir(self):
        with tempfile.TemporaryDirectory() as tmp:
            model_dir = os.path.join(tmp, 'faster-whisper-large-v2')
            os.makedirs(model_dir)
            with open(os.path.join(model_dir, 'model.bin'), 'wb'):
                pass
            original = stt.LOCAL_MODELS_DIR
            stt.LOCAL_MODELS_DIR = tmp
            try:
                self.assertEqual(
                    stt.resolve_model_source('large-v2'), model_dir
                )
                self.assertEqual(stt.resolve_model_source('small'), 'small')
                self.assertEqual(stt.resolve_model_source(model_dir), model_dir)
                self.assertEqual(
                    stt.resolve_model_source('/some/path/model'),
                    '/some/path/model',
                )
            finally:
                stt.LOCAL_MODELS_DIR = original

    def test_config_offline_by_default(self):
        old = os.environ.pop('SPEECH_STT_LOCAL_FILES_ONLY', None)
        try:
            self.assertTrue(stt.Config.from_env().local_files_only)
            os.environ['SPEECH_STT_LOCAL_FILES_ONLY'] = '0'
            self.assertFalse(stt.Config.from_env().local_files_only)
            os.environ['SPEECH_STT_LOCAL_FILES_ONLY'] = '1'
            self.assertTrue(stt.Config.from_env().local_files_only)
        finally:
            if old is None:
                os.environ.pop('SPEECH_STT_LOCAL_FILES_ONLY', None)
            else:
                os.environ['SPEECH_STT_LOCAL_FILES_ONLY'] = old

    def test_health(self):
        base = self.start_server(StubTranscriber())
        for path in ('/health', '/speech/health'):
            status, data = self.request(base, 'GET', path)
            self.assertEqual(status, 200)
            self.assertEqual(data['status'], 'ok')
            self.assertEqual(data['model'], 'stub-model')
            self.assertEqual(data['device'], 'cpu')

    def test_transcribe_through_proxy_path(self):
        stub = StubTranscriber()
        base = self.start_server(stub)
        wav = make_wav(1.0)
        status, data = self.request(
            base,
            'POST',
            '/speech/transcribe?item=11',
            body=wav,
            headers={'Content-Type': 'audio/wav'},
        )
        self.assertEqual(status, 200, data)
        self.assertEqual(data['text'], '皮球、国旗、树木')
        self.assertEqual(data['item'], 11)
        self.assertEqual(data['model'], 'stub-model')
        self.assertAlmostEqual(data['durationSeconds'], 1.0, places=2)
        self.assertEqual(len(stub.calls), 1)
        self.assertEqual(stub.calls[0].shape, (16000,))

    def test_transcribe_direct_path(self):
        base = self.start_server(StubTranscriber())
        status, data = self.request(
            base, 'POST', '/transcribe', body=make_wav(0.5)
        )
        self.assertEqual(status, 200, data)
        self.assertEqual(data['text'], '皮球、国旗、树木')

    def test_empty_audio_rejected(self):
        base = self.start_server(StubTranscriber())
        status, data = self.request(
            base, 'POST', '/speech/transcribe', body=b'', headers={}
        )
        self.assertEqual(status, 400)
        self.assertEqual(data['code'], 'EMPTY_AUDIO')

    def test_invalid_audio_rejected(self):
        base = self.start_server(StubTranscriber())
        status, data = self.request(
            base, 'POST', '/speech/transcribe', body=b'not-audio'
        )
        self.assertEqual(status, 400)
        self.assertEqual(data['code'], 'INVALID_AUDIO')

    def test_too_large_rejected(self):
        base = self.start_server(StubTranscriber(), max_bytes=200)
        status, data = self.request(
            base, 'POST', '/speech/transcribe', body=make_wav(1.0)
        )
        self.assertEqual(status, 413)
        self.assertEqual(data['code'], 'AUDIO_TOO_LARGE')

    def test_too_long_rejected(self):
        base = self.start_server(StubTranscriber(), max_bytes=1024 * 1024, max_audio_seconds=0.1)
        status, data = self.request(
            base, 'POST', '/speech/transcribe', body=make_wav(1.0)
        )
        self.assertEqual(status, 413)
        self.assertEqual(data['code'], 'AUDIO_TOO_LONG')

    def test_transcription_failure_returns_500(self):
        base = self.start_server(StubTranscriber(error=RuntimeError('boom')))
        status, data = self.request(
            base, 'POST', '/speech/transcribe', body=make_wav(0.5)
        )
        self.assertEqual(status, 500)
        self.assertEqual(data['code'], 'TRANSCRIPTION_FAILED')
        self.assertIn('boom', data['message'])

    def test_method_and_not_found(self):
        base = self.start_server(StubTranscriber())
        status, data = self.request(base, 'GET', '/speech/transcribe')
        self.assertEqual(status, 405)
        self.assertEqual(data['code'], 'METHOD_NOT_ALLOWED')
        status, data = self.request(base, 'POST', '/health', body=b'x')
        self.assertEqual(status, 405)
        status, data = self.request(base, 'GET', '/unknown')
        self.assertEqual(status, 404)
        self.assertEqual(data['code'], 'NOT_FOUND')


if __name__ == '__main__':
    unittest.main()
