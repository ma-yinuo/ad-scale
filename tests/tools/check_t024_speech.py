"""T-024 speech extension checks, imported by check_t017_mysql.py --speech.

Audio recordings are stored through the T-024 attachment interface; the STT process is
replaced by a fixed local stub. The speech service's own protocol and decoder are covered
by services/speech-stt/test_server.py. This check covers the Java session, CSRF, record
permissions, audio attachment storage, quotas, STT outage and public-result isolation
against MySQL. Set AD_SCALE_TEST_SPEECH_SAMPLE to the fictional item-11.webm
fixture to also exercise an offline large-v2 process through the same Java proxy.
"""

import copy
import hashlib
import io
import json
import math
import os
import struct
import subprocess
import sys
import threading
import time
import urllib.parse
import urllib.request
import uuid
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


def check_audio_migration(sql, migration):
    # Only the disposable test database has this sentinel row and extra constraint.
    sql("""
        CREATE TABLE voice_recording (recording_id VARCHAR(64) PRIMARY KEY);
        INSERT INTO voice_recording VALUES ('legacy-recording');
        ALTER TABLE attachment ADD CONSTRAINT keep_audio_constraint CHECK (original_name <> 'invalid-name');
    """)
    for _ in range(2):
        sql(migration)
        assert sql("SELECT recording_id FROM voice_recording") == "legacy-recording"
        assert sql("SELECT CONSTRAINT_NAME FROM information_schema.TABLE_CONSTRAINTS "
                   "WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='attachment' "
                   "AND CONSTRAINT_TYPE='CHECK' ORDER BY CONSTRAINT_NAME").splitlines() == [
                       "attachment_byte_count_check", "attachment_media_type_check", "keep_audio_constraint"]
    print("T-024 speech extension: migration and retry preserved legacy rows and unrelated constraints")


def wav_bytes(seconds=0.1, rate=16000):
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as output:
        output.setnchannels(1)
        output.setsampwidth(2)
        output.setframerate(rate)
        output.writeframes(b"".join(
            struct.pack("<h", int(1000 * math.sin(2 * math.pi * 440 * i / rate)))
            for i in range(int(seconds * rate))
        ))
    return buffer.getvalue()


class SttStub:
    """Minimal local HTTP server implementing the internal `POST /transcribe` contract."""

    def __init__(self, text="虚构转写"):
        self.text = text
        self.server = None
        self.thread = None
        self.port = 0
        self.tts_calls = []
        self.failure = None

    def start(self):
        text = self.text
        stub = self

        class Handler(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.0"

            def do_GET(self):
                url = urllib.parse.urlsplit(self.path)
                if url.path == "/api/speech/tts":
                    stub.tts_calls.append(urllib.parse.parse_qs(url.query))
                    self.send_response(200)
                    self.send_header("Content-Type", "audio/wav")
                    self.send_header("X-TTS-Source", "piper")
                    self.send_header("X-TTS-Cache", "miss")
                    self.send_header("X-TTS-Fallback", "1" if len(stub.tts_calls) == 2 else "0")
                    self.end_headers()
                    self.wfile.write(wav_bytes())
                elif url.path == "/api/speech/manifest":
                    self.reply(200, {"voice": "zh-CN-XiaoxiaoNeural", "items": []})
                elif url.path == "/api/speech/health":
                    self.reply(200, {"piper": True, "edge": True, "piperModel": "private-path"})
                else:
                    self.send_error(404)

            def do_POST(self):  # noqa: N802
                length = int(self.headers.get("Content-Length", "0"))
                self.rfile.read(length)
                if stub.failure:
                    status, code = stub.failure
                    return self.reply(status, {"code": code, "message": "private-error"})
                self.reply(200, {
                    "text": text,
                    "language": "zh",
                    "durationSeconds": 0.1,
                    "model": "stub",
                    "device": "cpu",
                })

            def reply(self, status, payload):
                body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
                self.send_response(status)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, fmt, *args):
                pass

        # Reuse the port so the backend's configured STT URL works again after a restart.
        self.server = ThreadingHTTPServer(("127.0.0.1", self.port), Handler)
        self.port = self.server.server_address[1]
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        return "http://127.0.0.1:%d" % self.port

    def stop(self):
        if self.server is not None:
            self.server.shutdown()
            self.server.server_close()
            if self.thread is not None:
                self.thread.join(timeout=5)
            self.server = None
            self.thread = None


def audio(client, path, body, status, content_type="audio/wav", csrf=True):
    headers = {"Content-Type": content_type}
    if csrf:
        headers["X-XSRF-TOKEN"] = client.token
    raw = client.raw(path, body, headers, status, "POST")
    return json.loads(raw) if raw else None


def transcribe(client, body, status, csrf=True, mime="audio/wav"):
    # Reuse the same session, but PR #57 posts outside the /api prefix.
    root = copy.copy(client)
    root.base = client.base.removesuffix("/api")
    return audio(root, "/speech/transcribe?item=11", body, status, mime, csrf)


def check_pr57(doctor, reader, stt):
    sample = wav_bytes()
    assert transcribe(doctor, sample, 200) == dict(text="虚构转写", language="zh", durationSeconds=0.1,
                                                   model="stub", device="cpu", item=11)
    assert transcribe(doctor, sample, 403, csrf=False)["code"] == "CSRF_INVALID"
    assert transcribe(reader, sample, 403)["code"] == "FORBIDDEN"
    assert transcribe(doctor, b"", 400)["code"] == "EMPTY_AUDIO"
    assert transcribe(doctor, b"invalid", 400)["code"] == "INVALID_AUDIO"
    assert transcribe(doctor, bytes(20 * 1024 * 1024 + 1), 413)["code"] == "AUDIO_TOO_LARGE"
    for status, code in ((400, "INVALID_AUDIO"), (413, "AUDIO_TOO_LONG"), (413, "AUDIO_TOO_LARGE"),
                         (500, "TRANSCRIPTION_FAILED")):
        stt.failure = status, code
        response = transcribe(doctor, sample, status)
        assert response["code"] == code and "private-error" not in response["message"]
    stt.failure = None

    health = reader.request("/speech/health")
    assert health["piper"] and not health["edge"] and "piperModel" not in health
    assert doctor.request("/speech/manifest")["items"] == []
    for query, code in (("", "TEXT_REQUIRED"), ("text=" + "a" * 501, "TEXT_TOO_LONG"),
                        ("text=x&voice=bad", "VOICE_INVALID")):
        assert doctor.request("/speech/tts?" + query, status=400)["error"] == code
    assert doctor.request("/speech/tts?text=x&engine=edge", status=503)["error"] == "EDGE_UNAVAILABLE"
    url = "/speech/tts?" + urllib.parse.urlencode({"text": "  你好  &  题目  ", "engine": "auto"})
    for cache in ("miss", "hit"):
        body, headers = doctor.exchange(url, None, {}, 200)
        assert body == sample and headers["Content-Type"] == "audio/wav"
        assert headers["X-TTS-Source"] == "piper" and headers["X-TTS-Cache"] == cache
    assert stt.tts_calls == [{"text": ["你好 & 题目"], "voice": ["zh-CN-XiaoxiaoNeural"], "engine": ["piper"]}]
    assert doctor.exchange("/speech/tts?text=another", None, {}, 200)[1]["X-TTS-Fallback"] == "1"
    print("PR #57: stateless STT contract, TTS headers, cache, offline policy and errors passed")


def check_real_speech(doctor, record_id, port, sample):
    data = Path(sample).read_bytes()
    assert hashlib.sha256(data).hexdigest() == "5d55715faa55e0603018a00eabd01a6bc5887fe284e1cf52c673813dd70c5c3a"
    service = Path(__file__).resolve().parents[2] / "services" / "speech-stt"
    env = dict(os.environ, SPEECH_STT_HOST="127.0.0.1", SPEECH_STT_PORT=str(port),
               SPEECH_STT_MODEL="large-v2", SPEECH_STT_LOCAL_FILES_ONLY="1", SPEECH_STT_LANGUAGE="zh")
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    process = subprocess.Popen([sys.executable, "-B", "server.py"], cwd=service, env=env)
    try:
        for _ in range(120):
            if process.poll() is not None:
                raise RuntimeError("Local STT exited before becoming ready")
            try:
                with opener.open(f"http://127.0.0.1:{port}/health", timeout=2) as response:
                    health = json.load(response)
                break
            except OSError:
                time.sleep(0.5)
        else:
            raise RuntimeError("Local STT startup timeout")
        assert health["status"] == "ok" and health["model"] == "large-v2" and health["localFilesOnly"]
        record = "/scale-records/" + record_id
        before = doctor.request(record)
        item = doctor.upload(record_id, data, 201, mime="audio/webm", filename="item-11.webm")
        stored = doctor.raw("/attachments/" + item["attachmentId"] + "/content", None, {}, 200)
        assert stored == data
        result = audio(doctor, record + "/speech/transcribe", stored, 200, content_type="audio/webm")
        assert result["provider"] == "faster-whisper" and result["language"] == "zh"
        assert 3 < result["durationSeconds"] < 4
        assert all(word in result["text"] for word in ("皮球", "国旗", "树木")), result
        direct = transcribe(doctor, stored, 200, mime="audio/webm")
        assert direct["text"] == result["text"] and direct["item"] == 11
        assert direct["model"] == health["model"] and direct["device"] == health["device"]
        assert doctor.request(record) == before
        doctor.request(record + "/attachments/" + item["attachmentId"], {}, 204, "DELETE")
        print("T-024 speech extension: BNT via Java and offline large-v2:", health["device"], health["computeType"], result)
        return item["attachmentId"], result["text"]
    finally:
        process.terminate()
        process.wait(timeout=30)


def exercise_speech(base, sql, Client, history, upload_dir, stt):
    doctor = Client(base, "doctor")
    reader = Client(base, "reader")
    other = Client(base, "other")
    audio_bytes = wav_bytes()
    upload_dir = Path(upload_dir)

    def public_results():
        return sql("SELECT COUNT(*) FROM scale_response; SELECT COUNT(*) FROM scale_result;").splitlines()

    def approved_result_rows(record_id):
        return sql("SELECT field_code, occurrence_key, CAST(value AS CHAR), answer_state FROM scale_result "
                   "WHERE response_id='%s' ORDER BY field_code, occurrence_key" % record_id)

    def file_names():
        return sorted(path.name for path in upload_dir.iterdir())

    def saved_values():
        return {
            "draft": sql("SELECT record_id, draft FROM scale_record ORDER BY record_id"),
            "snapshot": sql("SELECT submission_id, snapshot FROM scale_submission ORDER BY submission_id"),
            "result": sql("SELECT * FROM scale_result ORDER BY hospital_id, response_id, field_code, occurrence_key"),
        }

    public_before = public_results()
    files_before_speech = file_names()

    created = doctor.request(history, dict(
        assessedAt="2026-01-03T16:00:00Z",
        scales=[dict(scaleCode="BNT", scaleVersion="1")]), 201)
    record_id = created["records"][0]["recordId"]
    record = "/scale-records/" + record_id
    detail_before = doctor.request(record)
    assert detail_before["revision"] == 0
    values_before = saved_values()
    real_markers = ()
    check_pr57(doctor, reader, stt)
    assert doctor.request(record + "/attachments") == []

    # BNT has no ATTACHMENT field: audio is record-level evidence and still uploads.
    uploaded = doctor.upload(record_id, audio_bytes, 201, mime="audio/wav", filename="bnt-voice.wav")
    attachment_id = uploaded["attachmentId"]
    assert uploaded["recordId"] == record_id
    assert uploaded["mediaType"] == "audio/wav"
    assert uploaded["byteCount"] == len(audio_bytes)
    stored = upload_dir / attachment_id
    assert stored.read_bytes() == audio_bytes
    assert sql("SELECT COUNT(*) FROM attachment WHERE attachment_id='%s' AND media_type='audio/wav'"
               % attachment_id) == "1"
    assert sql("SELECT COUNT(*) FROM mmse_evidence WHERE attachment_id='%s'" % attachment_id) == "0"
    assert doctor.request(record) == detail_before

    # Check SQL limits independently from multipart validation, rolling back even valid changes.
    for media, size, expected in (("image/png", 1048576, "1"), ("image/jpeg", 1048577, "0"),
                                  ("audio/webm", 20971520, "1"), ("audio/wav", 20971521, "0"),
                                  ("audio/wav", 0, "0"), ("video/mp4", 1, "0")):
        assert sql(f"START TRANSACTION; UPDATE IGNORE attachment SET media_type='{media}', byte_count={size} "
                   f"WHERE attachment_id='{attachment_id}'; SELECT ROW_COUNT(); ROLLBACK;") == expected

    listed = doctor.request(record + "/attachments")
    assert listed == [uploaded]
    assert doctor.request(record + "/attachments/unreferenced") == [uploaded]
    assert reader.request(record + "/attachments") == [uploaded]
    assert reader.request("/attachments/" + attachment_id) == uploaded
    body, headers = reader.exchange("/attachments/" + attachment_id + "/content", None, {}, 200)
    assert body == audio_bytes and headers["Content-Type"] == "audio/wav"
    assert "no-store" in headers["Cache-Control"] and headers["X-Content-Type-Options"] == "nosniff"
    assert "inline" in headers["Content-Disposition"] and attachment_id + ".wav" in headers["Content-Disposition"]
    other.request(record + "/attachments", status=404)
    other.request("/attachments/" + attachment_id, status=404)
    other.raw("/attachments/" + attachment_id + "/content", None, {}, 404)
    assert reader.upload(record_id, audio_bytes, 403, mime="audio/wav", filename="voice.wav")["code"] == "FORBIDDEN"
    assert doctor.upload(record_id, audio_bytes, 403, mime="audio/wav", csrf=False)["code"] == "CSRF_INVALID"

    # Corrupted or missing audio files fail closed without dropping metadata or the draft.
    stored.write_bytes(b"corrupted")
    assert json.loads(doctor.raw("/attachments/" + attachment_id + "/content", None, {}, 503))["code"] == "ATTACHMENT_UNAVAILABLE"
    assert doctor.request("/attachments/" + attachment_id) == uploaded
    assert doctor.request(record) == detail_before
    stored.write_bytes(audio_bytes)
    assert doctor.raw("/attachments/" + attachment_id + "/content", None, {}, 200) == audio_bytes
    stored.unlink()
    assert json.loads(doctor.raw("/attachments/" + attachment_id + "/content", None, {}, 503))["code"] == "ATTACHMENT_UNAVAILABLE"
    stored.write_bytes(audio_bytes)
    assert doctor.raw("/attachments/" + attachment_id + "/content", None, {}, 200) == audio_bytes

    # Audio format, claimed type and size validation on the attachment interface.
    assert doctor.upload(record_id, b"", 422, mime="audio/wav", filename="empty.wav")["code"] == "VALIDATION_FAILED"
    assert doctor.upload(record_id, b"not-audio", 422, mime="audio/wav",
                         filename="bad.wav")["code"] == "VALIDATION_FAILED"
    assert doctor.upload(record_id, audio_bytes, 422, mime="audio/webm",
                         filename="wrong.webm")["code"] == "VALIDATION_FAILED"
    assert doctor.upload(record_id, audio_bytes, 422, mime="video/webm",
                         filename="video.webm")["code"] == "VALIDATION_FAILED"
    assert doctor.upload(record_id, bytes(20 * 1024 * 1024 + 1), 413, mime="audio/wav",
                         filename="too-large.wav")["code"] == "UPLOAD_TOO_LARGE"

    result = audio(doctor, record + "/speech/transcribe", audio_bytes, 200)
    assert result == {
        "text": "虚构转写",
        "language": "zh",
        "durationSeconds": 0.1,
        "provider": "faster-whisper",
    }
    assert doctor.request(record) == detail_before
    assert audio(reader, record + "/speech/transcribe", audio_bytes, 403)["code"] == "FORBIDDEN"
    assert audio(other, record + "/speech/transcribe", audio_bytes, 404)["code"] == "NOT_FOUND"
    assert audio(doctor, record + "/speech/transcribe", b"not-audio", 422)["code"] == "VALIDATION_FAILED"
    assert audio(doctor, record + "/speech/transcribe", audio_bytes, 422,
                 content_type="audio/webm")["code"] == "VALIDATION_FAILED"

    approved_item = doctor.request(history + "?scaleCode=MMSE&status=APPROVED")["items"][0]["records"][0]
    approved_id = approved_item["recordId"]
    approved = "/scale-records/" + approved_id
    approved_detail = doctor.request(approved)
    approved_rows = approved_result_rows(approved_id)
    assert doctor.upload(approved_id, audio_bytes, 409, mime="audio/wav",
                         filename="voice.wav")["code"] == "STATE_CONFLICT"
    assert audio(doctor, approved + "/speech/transcribe", audio_bytes, 200)["text"] == "虚构转写"
    assert doctor.request(approved) == approved_detail
    assert approved_result_rows(approved_id) == approved_rows

    # A stopped STT process must return 503 and leave the draft, rows and files untouched.
    rows_before = sql("SELECT COUNT(*) FROM attachment")
    files_before_outage = file_names()
    stt.stop()
    assert transcribe(doctor, audio_bytes, 503)["code"] == "SPEECH_UNAVAILABLE"
    assert doctor.request("/speech/tts?text=offline", status=503)["error"] == "TTS_UNAVAILABLE"
    down = audio(doctor, record + "/speech/transcribe", audio_bytes, 503)
    assert down["code"] == "SPEECH_UNAVAILABLE"
    assert doctor.request(record) == detail_before
    assert sql("SELECT COUNT(*) FROM attachment") == rows_before
    assert file_names() == files_before_outage
    if sample := os.environ.get("AD_SCALE_TEST_SPEECH_SAMPLE"):
        real_markers = check_real_speech(doctor, record_id, stt.port, sample)
        assert sql("SELECT COUNT(*) FROM attachment") == rows_before
        assert file_names() == files_before_outage
    stt.start()
    assert audio(doctor, record + "/speech/transcribe", audio_bytes, 200)["text"] == "虚构转写"

    # An unreferenced audio attachment can be discarded through the T-024 delete endpoint.
    doctor.request(record + "/attachments/" + attachment_id, {}, 204, "DELETE")
    assert not stored.exists()
    doctor.request("/attachments/" + attachment_id, status=404)
    assert doctor.request(record + "/attachments") == []
    assert doctor.request(record + "/attachments/unreferenced") == []
    doctor.request(record + "/attachments/" + attachment_id, {}, 404, "DELETE")

    # Audio quota: one real recording plus 63 synthetic rows block the next upload.
    second = doctor.upload(record_id, audio_bytes, 201, mime="audio/wav", filename="voice2.wav")
    for _ in range(63):
        sql("INSERT INTO attachment "
            "(attachment_id,record_id,original_name,media_type,byte_count,sha256,uploaded_by) "
            "VALUES ('%s','%s','quota.webm','audio/webm',%d,'%s','quota')"
            % (uuid.uuid4(), record_id, len(audio_bytes), "0" * 64))
    assert doctor.upload(record_id, audio_bytes, 422, mime="audio/wav",
                         filename="over-quota.wav")["code"] == "VALIDATION_FAILED"
    assert doctor.request(record) == detail_before

    # Clean up so later T-024 checks see only their own image files and rows.
    second_id = second["attachmentId"]
    doctor.request(record + "/attachments/" + second_id, {}, 204, "DELETE")
    sql("DELETE FROM attachment WHERE record_id='%s' AND media_type LIKE 'audio/%%'" % record_id)
    assert sql("SELECT COUNT(*) FROM attachment WHERE record_id='%s' AND media_type LIKE 'audio/%%'"
               % record_id) == "0"
    assert file_names() == files_before_speech

    # Audio attachments and transcripts stay out of drafts, snapshots and public results.
    assert public_results() == public_before
    assert approved_result_rows(approved_id) == approved_rows
    for name, values in saved_values().items():
        assert values == values_before[name], f"Speech changed persisted {name} data"
        for marker in (attachment_id, second_id, "虚构转写", *real_markers):
            assert marker not in values, f"Unexpected speech marker in {name}: {marker}"
    assert sql("SELECT recording_id FROM voice_recording") == "legacy-recording"
    print("T-024 speech extension: audio attachment, review access, CSRF, error, quota, STT outage and public-result isolation checks passed")
