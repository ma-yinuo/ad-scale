"""Run from any directory after backend/mvnw clean package. Uses only a disposable MySQL instance."""
import argparse
import hashlib
import http.cookiejar
import zipfile
from contextlib import contextmanager, ExitStack
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from http.cookies import SimpleCookie
import json
import os
from pathlib import Path
import secrets
import socket
import subprocess as sp
import tempfile
import time
import urllib.error
import urllib.request

BACKEND = Path(__file__).resolve().parents[2] / "backend"


def port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


class Client:
    def __init__(self, base, name, password="T017-demo"):
        self.base = base
        self.cookies = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.ProxyHandler({}),
                                                  urllib.request.HTTPCookieProcessor(self.cookies))
        self.token = self.request("/auth/csrf")["token"]
        self.request("/auth/login", {"username": name, "password": password})
        self.request("/auth/logout", {}, 403)
        self.token = self.request("/auth/csrf")["token"]

    def request(self, path, body=None, status=200, method=None):
        headers = {"Content-Type": "application/json"}
        if body is not None:
            headers["X-XSRF-TOKEN"] = self.token
        data = None if body is None else json.dumps(body).encode()
        raw, response_headers = self.exchange(path, data, headers, status, method)
        if path == "/auth/logout" and status == 200:
            cookies = response_headers.get_all("Set-Cookie", [])
            expired = SimpleCookie()
            for header in cookies:
                expired.load(header)
            session = expired["JSESSIONID"]
            assert session["path"] == "/"
            if session["max-age"]:
                assert int(session["max-age"]) <= 0
            else:
                assert parsedate_to_datetime(session["expires"]) < datetime.now(timezone.utc)
            assert not any(cookie.name == "JSESSIONID" for cookie in self.cookies)
        return json.loads(raw) if raw else None

    def exchange(self, path, data, headers, status, method=None):
        try:
            timeout = 130 if path.endswith("/speech/transcribe") else 12
            result = self.opener.open(urllib.request.Request(self.base + path, data, headers, method=method), timeout=timeout)
        except urllib.error.HTTPError as error:
            result = error
        raw = result.read()
        if result.code != status:
            raise AssertionError((path, result.code, status, raw[:300]))
        print(result.code, path, flush=True)
        return raw, result.headers

    def raw(self, path, data, headers, status, method=None):
        return self.exchange(path, data, headers, status, method)[0]

    def upload(self, record_id, image, status, mime="image/png", csrf=True, filename="evidence.png"):
        boundary = secrets.token_hex(16)
        form = (f'--{boundary}\r\nContent-Disposition: form-data; name="recordId"\r\n\r\n'
                f'{record_id}\r\n--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="{filename}"\r\n'
                f'Content-Type: {mime}\r\n\r\n').encode() + image + f'\r\n--{boundary}--\r\n'.encode()
        headers = {"Content-Type": f"multipart/form-data; boundary={boundary}"}
        if csrf:
            headers["X-XSRF-TOKEN"] = self.token
        return json.loads(self.raw("/attachments", form, headers, status, "POST"))


def exercise(base, sql, mmse, verify, speech=False, upload_dir=None, stt=None):
    admin = Client(base, "admin").request
    admin("/patients", status=403)
    assert admin("/admin/hospitals", {"code": "B", "name": "Hospital B"}, 201)["hospitalId"] == "2"
    assert admin("/admin/hospitals")["total"] == 2
    for name in ("staff", "family", "reader", "other", "manager"):
        admin("/admin/accounts", {"username": name, "displayName": name, "password": "T017-demo"}, 201)
    accounts = admin("/admin/accounts")
    assert accounts["total"] == 6 and "password" not in json.dumps(accounts).lower()
    assert sql("SELECT COUNT(*) FROM account WHERE password_hash LIKE '{bcrypt}$2%'") == "6"

    def grant(account, hospital, actions):
        admin("/access-grants", dict(accountId=account, hospitalId=hospital, role="STAFF", actions=actions), 201)

    grant("2", "1", ["READ", "EDIT", "GRANT"])
    grant("4", "1", ["READ"])
    grant("5", "2", ["READ", "EDIT", "GRANT"])
    admin("/access-grants", dict(accountId="6", hospitalId="1", role="DATA_MANAGER", actions=["READ"]), 201)
    staff_client = Client(base, "staff")
    staff = staff_client.request
    reader = Client(base, "reader").request
    other = Client(base, "other").request
    manager = Client(base, "manager").request
    staff("/admin/accounts", status=403)
    data = dict(hospitalId="1", localNo="P1", name="Demo", phone1="13800000001", idCard="110101200001011234")
    data.update(gender="1", birthDate="1958-01-02", caseSource="2")
    assert other("/patients", data, 404)["code"] == "NOT_FOUND"
    assert staff("/patients", dict(data, hospitalId="999"), 404)["code"] == "NOT_FOUND"
    assert reader("/patients", data, 403)["code"] == "FORBIDDEN"
    assert manager("/patients", data, 404)["code"] == "NOT_FOUND"
    assert sql("SELECT COUNT(*) FROM patient") == "0"
    created = staff("/patients", data, 201)
    assert created["patientId"] == "1" and created["revision"] == 0
    for key in ("hospitalId", "localNo", "name", "gender", "birthDate", "caseSource"):
        assert created[key] == data[key]
    assert datetime.fromisoformat(created["createdAt"].replace("Z", "+00:00")).tzinfo is not None
    assert set(created).isdisjoint({"idCard", "phone1", "phone2", "address", "wechat"})
    assert staff("/patients", data, 409)["code"] == "LOCAL_NO_CONFLICT"
    second = staff("/patients", dict(data, localNo="P2", name="Second"), 201)["patientId"]
    outside = other("/patients", dict(data, hospitalId="2"), 201)["patientId"]
    assert staff("/patients?keyword=Demo")["total"] == 1
    assert staff("/patients?size=1&page=2")["items"][0]["name"] == "Second"
    assert staff("/patients?hospitalId=2")["total"] == 0
    staff("/patients?size=101", status=400)
    path = "/patients/1"
    for row in (manager(path), manager("/patients")["items"][0]):
        assert row["idCard"] == "110101********1234"
        assert row["phone1"] == "138****0001"
    manager(path+"?reveal=true", status=403)
    manager("/patients/"+outside, status=404)
    other(path, status=404)
    other(path, {"expectedRevision": 0, "name": "no"}, 404, "PATCH")
    assert reader(path)["phone1"] == "138****0001"
    reader(path+"?reveal=true", status=403)
    reader(path, {"expectedRevision": 0, "name": "no"}, 403, "PATCH")
    assert staff(path+"?reveal=true")["idCard"] == data["idCard"]
    assert sql("SELECT COUNT(*) FROM sensitive_access_log") == "1"
    assert staff(path, {"expectedRevision": 0, "name": "Updated"}, 200, "PATCH")["revision"] == 1
    assert staff(path, {"expectedRevision": 0, "name": "Stale"}, 409, "PATCH")["code"] == "REVISION_CONFLICT"
    staff(path, {"expectedRevision": 1, "phone1": "138****0001"}, 422, "PATCH")
    staff(path, {"expectedRevision": 1, "hospitalId": "2"}, 400, "PATCH")
    staff(path, {"expectedRevision": 1, "localNo": "P2"}, 409, "PATCH")
    assert staff(path)["name"] == "Updated" and staff(path)["revision"] == 1
    assert staff(path+"?reveal=true")["phone1"] == data["phone1"]

    family_grant = dict(accountId="3", hospitalId="1", patientId="1", role="FAMILY",
                        actions=["READ", "EDIT"], scaleScope=["demographics.a2"])
    staff("/access-grants", dict(family_grant, role="DOCTOR"), 403)
    staff("/access-grants", dict(family_grant, patientId=outside), 404)
    staff("/access-grants", dict(family_grant, scaleScope=["demographics.phone_1"]), 422)
    grant_id = staff("/access-grants", family_grant, 201)["grantId"]
    assert staff("/access-grants")["items"][0]["actions"] == ["READ", "EDIT"]
    assert other("/access-grants")["total"] == 0
    # 限定到量表的授权不能作为整院患者管理或家属授权管理权限。
    family2_id = admin("/admin/accounts", dict(username="family2", displayName="Family2", password="T017-demo"), 201)["accountId"]
    h2_family = dict(accountId=family2_id, hospitalId="2", patientId=outside, role="FAMILY",
                     actions=["READ"], scaleScope=["LIFESTYLE"])
    h2_family_grant = admin("/access-grants", h2_family, 201)["grantId"]
    admin("/access-grants", dict(accountId="2", hospitalId="2", role="STAFF",
                                 actions=["READ", "EDIT", "GRANT"], scaleScope=["FAQ"]), 201)
    grant_list = staff("/access-grants")
    assert grant_list["total"] == 1 and all(item["hospitalId"] == "1" for item in grant_list["items"])
    assert sql("SELECT COUNT(*) FROM access_grant WHERE hospital_id=2 AND role='FAMILY'") == "1"
    staff("/access-grants", h2_family, 403)
    staff("/access-grants/" + h2_family_grant + "/revoke", {}, 404)
    staff("/patients", dict(data, hospitalId="2", localNo="LIMIT"), 403)
    staff("/patients/" + outside + "?reveal=true", status=403)
    staff("/patients/" + outside, {"expectedRevision": 0, "name": "no"}, 403, "PATCH")

    scoped_id = admin("/admin/accounts", dict(username="scoped", displayName="Scoped", password="T017-demo"), 201)["accountId"]
    admin("/access-grants", dict(accountId=scoped_id, hospitalId="1", role="STAFF",
                                 actions=["READ", "EDIT", "GRANT"], scaleScope=["FAQ"]), 201)
    scoped = Client(base, "scoped").request
    scoped("/access-grants", status=403)
    scoped("/access-grants", family_grant, 403)
    scoped("/access-grants/" + grant_id + "/revoke", {}, 403)
    scoped("/patients", dict(data, localNo="SCOPED"), 403)
    scoped("/patients/1?reveal=true", status=403)
    scoped("/patients/1", {"expectedRevision": 1, "name": "ScopedNo"}, 403, "PATCH")

    family = Client(base, "family").request
    listing = family("/patients")
    assert listing["total"] == 1 and listing["items"][0].get("idCard") is None
    assert family(path).get("idCard") is None
    family("/patients/"+second, status=404)
    family(path+"?reveal=true", status=403)
    family(path, {"expectedRevision": 1, "name": "no"}, 403, "PATCH")
    assert family("/patients", data, 404)["code"] == "NOT_FOUND"
    for alias in ("01", "+1", "9223372036854775808"):
        staff("/patients/" + alias, status=404)
        staff("/patients/" + alias + "/assessments", status=404)
        staff("/patients/" + alias, dict(expectedRevision=1, name="Invalid"), 404, "PATCH")
    history = path + "/assessments"
    assert staff(history, status=409)["code"] == "CONFIGURATION_UNAVAILABLE"
    doctor_id = admin("/admin/accounts", dict(username="doctor", displayName="Doctor", password="T017-demo"), 201)["accountId"]
    doctor_grant = admin("/access-grants", dict(accountId=doctor_id, hospitalId="1", role="DOCTOR",
                         actions=["READ", "EDIT", "ASSESS", "SUBMIT", "REVIEW"]), 201)["grantId"]
    doctor = Client(base, "doctor").request
    assert doctor("/auth/me")["grants"][0]["role"] == "DOCTOR"
    created = doctor("/patients", dict(data, localNo="D1", name="DoctorDemo"), 201)
    doctor_path = "/patients/" + created["patientId"]
    assert doctor(doctor_path)["name"] == "DoctorDemo"
    assert doctor(doctor_path + "?reveal=true")["idCard"] == data["idCard"]
    assert doctor(doctor_path, {"expectedRevision": 0, "name": "DoctorUpdated"}, 200, "PATCH")["revision"] == 1
    assert doctor(doctor_path)["name"] == "DoctorUpdated"
    assert doctor("/patients?keyword=DoctorUpdated")["total"] == 1
    assert other("/patients?keyword=DoctorUpdated")["total"] == 0
    other(doctor_path, status=404)
    doctor("/patients/" + outside, status=404)
    assert sql("SELECT COUNT(DISTINCT public_patient_id) FROM patient") == "4"
    print("DOCTOR login, creation, query and two-hospital isolation passed")
    if mmse:
        for name in ("001_assessment_mmse.sql", "002_scale_record_change.sql", "003_assessment_profile_and_evidence.sql",
                     "014_exchange.sql", "015_attachment.sql", "016_selected_rating.sql"):
            sql((BACKEND / "db/migrations" / name).read_text(encoding="utf-8"))
        sql("""
            INSERT INTO import_batch(batch_id,package_id,source_hospital_code,target_hospital_id,format_version,
                                     dictionary_version,exported_at,imported_by,expected_rows)
            SELECT 't026-legacy-batch','legacy','HOSP-LEGACY',h.id,'0.1-draft','ad-course-main-records-v1',
                   '2026-12-29T00:00:00Z',(SELECT MIN(id) FROM account),1 FROM hospital h ORDER BY h.id LIMIT 1;
            INSERT INTO exchange_identity(source_hospital_code,record_type,source_id,target_hospital_id,local_id,
                                          content_hash,source_snapshot,first_batch_id)
            SELECT 'HOSP-LEGACY','patient','legacy-p',h.id,NULL,REPEAT('a',64),
                   '{"recordType":"patient","sourcePatientId":"legacy-p","patient":{"localNo":"L","name":"Legacy"}}',
                   't026-legacy-batch' FROM hospital h ORDER BY h.id LIMIT 1;
            INSERT INTO exchange_conflict(conflict_id,identity_id,existing_hash,incoming_hash,incoming_content)
            SELECT 't026-legacy-conflict',id,content_hash,REPEAT('b',64),
                   '{"recordType":"patient","sourcePatientId":"legacy-in","patient":{"localNo":"L","name":"Incoming"}}'
            FROM exchange_identity WHERE source_id='legacy-p';
            """)
        sql((BACKEND / "db/migrations" / "017_exchange_resolution.sql").read_text(encoding="utf-8"))
        assert sql("""SELECT existing_content->>'$.sourcePatientId' FROM exchange_conflict
                      WHERE conflict_id='t026-legacy-conflict'""") == "legacy-p"
        sql("""
            DELETE FROM exchange_conflict WHERE conflict_id='t026-legacy-conflict';
            DELETE FROM exchange_identity WHERE source_id='legacy-p';
            DELETE FROM import_batch WHERE batch_id='t026-legacy-batch';
            """)
        for table in ("attachment", "mmse_evidence"):
            sql(f"GRANT DELETE ON ad_scale_test.{table} TO 'app'@'localhost'")
        migration = (BACKEND / "db/migrations" / "018_attachment_audio.sql").read_text(encoding="utf-8")
        if speech:
            from check_t024_speech import check_audio_migration
            check_audio_migration(sql, migration)
        else:
            sql(migration)
        exercise_mmse(base, sql, admin, doctor, doctor_grant, reader, other, family, history, verify, speech,
                      upload_dir, stt)
    else:
        print("T-018 integration not requested (use --mmse with the combined backend)")
    other(history, status=404)
    revoke = "/access-grants/" + grant_id + "/revoke"
    other(revoke, {}, 404)
    staff(revoke, {})
    family(history, status=404)
    family(path, status=404)
    assert not family("/auth/me")["grants"]
    admin("/admin/accounts", dict(accountId="4", enabled=False), 200, "PATCH")
    admin("/admin/accounts", dict(accountId="4", enabled=True), 200, "PATCH")
    reader("/auth/me", status=401)
    previous = next(c for c in staff_client.cookies if c.name == "JSESSIONID")
    staff("/auth/logout", {})
    staff("/auth/me", status=401)
    staff_client.cookies.set_cookie(previous)
    staff("/auth/me", status=401)


def exercise_mmse(base, sql, admin, doctor, doctor_grant, reader, other, family, history, verify, speech=False,
                  upload_dir=None, stt=None):
    def counts():
        return sql("SELECT COUNT(*) FROM scale_response; SELECT COUNT(*) FROM scale_result;").splitlines()

    def answer(field, state, value):
        return dict(fieldId=field, occurrenceKey="default", answerState=state, value=value)

    payload = dict(assessedAt="2026-01-01T16:00:00Z", scales=[dict(scaleCode="MMSE", scaleVersion="1")])
    assert doctor(history)["total"] == 0
    reader(history, payload, 403)
    other(history, payload, 404)
    family(history, payload, 404)
    doctor("/patients/01/assessments", payload, 404)
    first = doctor(history, payload, 201)
    second = doctor(history, dict(payload, assessedAt="2026-01-02T00:30:00+09:00"), 201)
    rid = first["records"][0]["recordId"]
    record = "/scale-records/" + rid
    assert sql("""SELECT COUNT(*) FROM assessment a JOIN patient p ON p.id=a.patient_id
                  WHERE a.hospital_code='A' AND a.public_patient_id=p.public_patient_id""") == "2"
    assert doctor(history)["items"][0]["assessmentId"] == first["assessmentId"]
    assert doctor(history + "?size=1&page=2")["items"][0]["assessmentId"] == second["assessmentId"]
    assert doctor(history + "?from=2026-01-02&to=2026-01-02")["total"] == 1
    assert sql("SELECT assessment_date FROM assessment ORDER BY assessment_date").splitlines() == [
        "2026-01-01", "2026-01-02"]
    assert family(history)["total"] == 0
    family(record, status=404)
    other(record, status=404)
    config = doctor(record + "/configuration")
    assert len(config["fields"]) == 67 and len(config["editableFieldIds"]) == 63
    assert "mmse.total_score" not in config["editableFieldIds"]

    def score(i):
        return dict(fieldId=f"mmse.item_{i:02}.score", occurrenceKey="default",
                    answerState="UNABLE_TO_COMPLETE" if i == 2 else "ANSWERED",
                    value=None if i == 2 else int(i != 1))

    patch = dict(expectedRevision=0, scoreChanges=[score(1)])
    assert reader(record)["editableFieldIds"] == []
    reader(record + "/answers", patch, 403, "PATCH")
    scoped = dict(accountId="4", hospitalId="1", role="STAFF", actions=["READ", "ASSESS"])
    admin("/access-grants", dict(scoped, scaleScope=["FAQ"]), 201)
    reader(record + "/answers", patch, 403, "PATCH")
    field = "mmse.item_01.score"
    admin("/access-grants", dict(scoped, scaleScope=["mmse.total_score"]), 422)
    grant = admin("/access-grants", dict(scoped, scaleScope=[field]), 201)["grantId"]
    assert reader(record + "/configuration")["editableFieldIds"] == [field]
    assert reader(record)["effectiveActions"] == ["READ", "ASSESS"]
    reader(record + "/answers", dict(expectedRevision=0, scoreChanges=[score(1),score(3)]), 403, "PATCH")
    assert reader(record)["revision"] == 0
    reader(record + "/answers", patch, 200, "PATCH")
    assert reader(record)["scores"][0]["value"] == 0
    admin("/access-grants/" + grant + "/revoke", {})
    # A real T-017 grant for only the retry field must expose its control field without widening access.
    retries_record = "/scale-records/" + second["records"][0]["recordId"]
    retrier_id = admin("/admin/accounts", dict(username="retrier", displayName="Retrier",
                                               password="T017-demo"), 201)["accountId"]
    retry_grant = admin("/access-grants", dict(accountId=retrier_id, hospitalId="1", role="STAFF",
                                              actions=["READ", "ASSESS"],
                                              scaleScope=["mmse.item_11.retries"]), 201)["grantId"]
    retrier = Client(base, "retrier").request
    retry_config = retrier(retries_record + "/configuration")
    assert [field["fieldId"] for field in retry_config["fields"]] == [
        "mmse.item_11.repeat_presented", "mmse.item_11.retries"]
    assert retry_config["editableFieldIds"] == ["mmse.item_11.repeat_presented"]
    assert retrier(retries_record)["editableFieldIds"] == ["mmse.item_11.repeat_presented"]
    control = answer("mmse.item_11.repeat_presented", "ANSWERED", True)
    retrier(retries_record + "/answers", dict(expectedRevision=0, changes=[control]), 200, "PATCH")
    retry_config = retrier(retries_record + "/configuration")
    assert retry_config["editableFieldIds"] == [
        "mmse.item_11.repeat_presented", "mmse.item_11.retries"]
    retry = answer("mmse.item_11.retries", "ANSWERED", ["虚构复述"])
    retrier(retries_record + "/answers", dict(expectedRevision=1, changes=[retry]), 200, "PATCH")
    saved = retrier(retries_record)
    assert saved["answers"][0]["fieldId"] == "mmse.item_11.repeat_presented"
    assert saved["answers"][0]["value"] is True
    assert saved["answers"][1]["fieldId"] == "mmse.item_11.retries"
    assert saved["answers"][1]["value"] == ["虚构复述"]
    retrier(retries_record + "/answers", dict(expectedRevision=2, scoreChanges=[score(1)]), 403, "PATCH")
    admin("/access-grants/" + retry_grant + "/revoke", {})
    retrier(retries_record, status=404)
    remaining = dict(expectedRevision=1, scoreChanges=[score(i) for i in range(2, 31)])
    reader(record + "/answers", remaining, 403, "PATCH")
    doctor(record + "/answers", remaining, 200, "PATCH")
    submission = doctor(record + "/submissions", dict(expectedRevision=2), 201)
    original = record + "/submissions/" + submission["submissionId"]
    # Mismatched historical identity must be invisible even with a known record ID.
    sql("UPDATE assessment SET public_patient_id='mismatch' WHERE assessment_id IN "
        "(SELECT assessment_id FROM scale_record WHERE status='PENDING_REVIEW')")
    try:
        assert doctor(history)["total"] == 1
        doctor(record, status=404)
        doctor(record + "/configuration", status=404)
        doctor(record + "/answers", patch, 404, "PATCH")
        doctor(record + "/submissions", dict(expectedRevision=2), 404)
        doctor(original, status=404)
        doctor(original + "/review", dict(expectedRevision=3, decision="APPROVE"), 404)
        assert counts() == ["0", "0"]
    finally:
        sql("UPDATE assessment SET public_patient_id=(SELECT public_patient_id FROM patient WHERE id=1) "
            "WHERE public_patient_id='mismatch'")
    entry = doctor(history + "?status=PENDING_REVIEW")["items"][0]["records"][0]
    assert entry["latestSubmissionId"] == submission["submissionId"] and entry["revision"] == 3
    assert (entry["scaleVersion"], entry["ruleVersion"]) == ("1","ad-course-mmse-v1")
    returned = doctor(original + "/review", dict(expectedRevision=3, decision="RETURN", reason="Check"), 201)
    assert returned["revision"] == 4 and doctor(record)["status"] == "RETURNED"
    assert counts() == ["0","0"]
    doctor(record + "/answers", dict(expectedRevision=4, scoreChanges=[dict(score(3),value=0)]), 200, "PATCH")
    revised = doctor(record + "/submissions", dict(expectedRevision=5), 201)
    assert revised["submissionId"] != submission["submissionId"]
    # A fresh session can discover the current submission from patient history.
    doctor = Client(base, "doctor").request
    latest = doctor(history + "?status=PENDING_REVIEW")["items"][0]["records"][0]
    assert latest["latestSubmissionId"] == revised["submissionId"] and latest["revision"] == 6
    review = record + "/submissions/" + latest["latestSubmissionId"] + "/review"
    approve = dict(expectedRevision=latest["revision"], decision="APPROVE")
    assert doctor(original)["review"]["decision"] == "RETURN"
    assert doctor(original)["scores"][2]["value"] == 1
    doctor(original + "/review", approve, 409)
    reader(review, approve, 403)
    assert counts() == ["0", "0"]
    # Force the detail write to fail after review and header writes in this disposable database.
    sql("ALTER TABLE scale_result ADD CONSTRAINT t017_fail CHECK (field_code <> 'score_02')")
    try:
        doctor(review, approve, 500)
        assert counts() == ["0", "0"]
        pending = doctor(record)
        assert pending["status"] == "PENDING_REVIEW" and pending["revision"] == 6
        assert sql("SELECT COUNT(*) FROM scale_submission WHERE decision='APPROVE'") == "0"
        assert sql("SELECT COUNT(*) FROM scale_record_change WHERE operation='APPROVE'") == "0"
    finally:
        sql("ALTER TABLE scale_result DROP CHECK t017_fail")
    accepted = doctor(review, approve, 201)
    assert doctor(review, approve) == accepted
    assert counts() == ["1", "30"]
    assert sql("SELECT response_id FROM scale_response WHERE hospital_id='A' AND revision=1") == rid
    assert sql("SELECT assessment_date FROM scale_response") == "2026-01-02"
    assert sql(f"SELECT operation FROM scale_record_change WHERE record_id='{rid}' "
               "ORDER BY revision").splitlines() == [
        "SAVE", "SAVE", "SUBMIT", "RETURN", "SAVE", "SUBMIT", "APPROVE"]
    assert sql("""SELECT COUNT(*) FROM scale_result
                  WHERE (field_code='score_01' AND JSON_TYPE(value)='INTEGER' AND value=0)
                     OR (field_code='score_02' AND answer_state='unable' AND value IS NULL)""") == "2"
    assert sql("SELECT COUNT(*) FROM scale_result WHERE field_code='score_03' AND value=0") == "1"
    assert sql("SELECT COUNT(*) FROM scale_response s JOIN patient p ON s.patient_id=p.public_patient_id"
               " WHERE p.id=1 AND s.hospital_id='A'") == "1"
    result = doctor(history + "?scaleCode=MMSE&status=APPROVED")
    assert result["total"] == 1 and result["items"][0]["statusCounts"] == {"APPROVED": 1}
    assert result["items"][0]["records"][0]["recordId"] == rid
    # A non-MMSE record in the same assessment must not expose the MMSE count to family.
    sql("""INSERT INTO scale_record
           (record_id,assessment_id,scale_code,scale_version,rule_version,status,draft,updated_by)
           SELECT 'dem-1',assessment_id,'DEMOGRAPHICS','1','fixture','DRAFT',JSON_ARRAY(),'fixture'
           FROM scale_record WHERE status='APPROVED'""")
    visible = family(history)
    assert visible["total"] == 1 and visible["items"][0]["statusCounts"] == {"DRAFT": 1}
    assert "MMSE" not in json.dumps(visible)
    exercise_representative(base, sql, admin, doctor, other, family)
    exercise_scoring_batch(base, sql, admin, doctor, family)
    exercise_batch3(base, sql, admin, doctor, family)
    exercise_batch4(base, sql, admin, doctor, family)
    exercise_batch5(base, sql, admin, doctor, family)
    if speech:
        from check_t024_speech import exercise_speech
        exercise_speech(base, sql, Client, history, upload_dir, stt)
    admin("/access-grants/" + doctor_grant + "/revoke", {})
    doctor(record, status=404)
    doctor(history, status=404)
    print("MMSE with real sessions: approval replay, scope, history and revocation passed; public rows 1/30")
    if verify:
        issues = sql(verify.decode("utf-8"))
        assert not issues, issues
        print("v1.0.0 verify-mysql.sql: independent connection, 0 issues")
    else:
        print("External verify-mysql.sql not requested")


def exercise_representative(base, sql, admin, doctor, other, family):
    def entry(field, value):
        return dict(fieldId=field, occurrenceKey="default", answerState="ANSWERED", value=value)

    def answer_map(record):
        return {field["fieldId"]: field for field in record["answers"]}

    def write(path, revision, changes=(), scores=(), status=200):
        return doctor(path + "/answers", dict(expectedRevision=revision, changes=list(changes),
                                               scoreChanges=list(scores)), status, "PATCH")

    def approve(path, revision):
        submission = doctor(path + "/submissions", dict(expectedRevision=revision), 201)
        url = path + "/submissions/" + submission["submissionId"]
        approval = dict(expectedRevision=revision + 1, decision="APPROVE")
        accepted = doctor(url + "/review", approval, 201)
        assert doctor(url + "/review", approval) == accepted
        return doctor(url)

    def patient_assessment(code, version="1"):
        return dict(scaleCode=code, scaleVersion=version)

    def paths(result):
        return {record["scaleCode"]: "/scale-records/" + record["recordId"] for record in result["records"]}

    history = "/patients/1/assessments"
    base_scales = [patient_assessment(code) for code in ("DEMOGRAPHICS", "MEDICAL-HISTORY", "SCD-Q9", "FAQ")]
    doctor(history, dict(assessedAt="2026-01-03T08:00:00+08:00",
                         scales=[patient_assessment("SCD-Q9", "99")]), 422)
    records = paths(doctor(history, dict(assessedAt="2026-01-03T08:00:00+08:00",
                          scales=base_scales + [patient_assessment("MMSE", "2")],
                          confirmedProfileFields=["birthDate", "age"]), 201))
    demographics = records["DEMOGRAPHICS"]
    history_record = records["MEDICAL-HISTORY"]
    scd, faq, mmse = (records[code] for code in ("SCD-Q9", "FAQ", "MMSE"))
    demographics_id = demographics.rsplit("/", 1)[-1]

    assert doctor(demographics)["profileSnapshot"]["birthDate"]["value"] == "1958-01-02"
    assert answer_map(doctor(demographics))["demographics.a2"]["value"] == 68
    family_grant = admin("/access-grants", dict(accountId="3", hospitalId="1", patientId="1", role="FAMILY",
                                            actions=["READ", "EDIT"], scaleScope=["demographics.a4"]), 201)["grantId"]
    family_detail = family(demographics)
    assert family_detail["editableFieldIds"] == ["demographics.a2", "demographics.a4"]
    assert "profileSnapshot" not in family_detail and set(answer_map(family_detail)) == {"demographics.a2"}
    family(demographics + "/answers", dict(expectedRevision=0, changes=[entry("demographics.a4", 172)]), 200, "PATCH")
    family(demographics + "/submissions", dict(expectedRevision=1), 403)
    write(demographics, 1, [entry("demographics.a6", 12), entry("demographics.a7", 5),
                            entry("demographics.a7_other", "虚构职业")])
    approve(demographics, 2)
    assert sql("SELECT COUNT(*) FROM scale_response WHERE scale_code='baseline_profile'") == "0"

    write(history_record, 0, [entry("history.b2", 1), entry("history.b2_1", 69)], status=422)
    write(history_record, 0, [entry("history.b2", 1), entry("history.b2_1", 3),
                               entry("history.b12", 2), entry("history.b12_1", "虚构说明")])
    write(history_record, 1, [entry("history.b12", 1)])
    assert answer_map(doctor(history_record))["history.b12_1"]["answerState"] == "NOT_APPLICABLE"
    write(history_record, 2, [entry("history.b12", 2)])
    assert answer_map(doctor(history_record))["history.b12_1"]["answerState"] == "UNANSWERED"
    doctor(history_record + "/submissions", dict(expectedRevision=3), 422)
    write(history_record, 3, [entry("history.b12", 1)])
    approve(history_record, 4)
    assert sql("SELECT response_id FROM scale_response WHERE scale_code='baseline_profile'") == demographics_id
    assert sql("SELECT COUNT(*) FROM scale_result WHERE response_id="
               f"'{demographics_id}' AND field_code IN ('a2','b2_1','b12')") == "3"
    assert sql("SELECT COUNT(*) FROM scale_result WHERE response_id="
               f"'{demographics_id}' AND field_code IN ('a3','b12_details')") == "0"

    write(scd, 0, [entry("scdq9.item_01.answer", 3)], status=422)
    doctor(scd + "/submissions", dict(expectedRevision=0), 422)
    write(scd, 0, [entry(f"scdq9.item_{i:02}.answer", 3 if i in (5, 7) else 2) for i in range(1, 10)])
    assert approve(scd, 1)["scores"][0]["value"] == 0.5
    assert sql("SELECT CAST(value AS CHAR) FROM scale_result r JOIN scale_response s USING(hospital_id,response_id)"
               " WHERE s.scale_code='scd_q9' AND r.field_code='total'") == "0.5"

    write(faq, 0, [entry(f"faq.item_{i:02}.answer", "NA" if i == 1 else 0) for i in range(1, 11)]
          + [entry("faq.respondent_source", "知情者"), entry("faq.informant_present", 1),
             entry("faq.informant_relation", 3)])
    doctor(faq + "/submissions", dict(expectedRevision=1), 422)
    write(faq, 1, [entry("faq.informant_relation_detail", "虚构关系说明")])
    assert approve(faq, 2)["scores"] == []
    assert sql("SELECT COUNT(*) FROM scale_result r JOIN scale_response s USING(hospital_id,response_id)"
               " WHERE s.scale_code='faq' AND r.field_code='q1' AND r.answer_state='na'"
               " AND r.value IS NULL AND r.option_code='NA'") == "1"
    assert sql("SELECT COUNT(*) FROM scale_result r JOIN scale_response s USING(hospital_id,response_id)"
               " WHERE s.scale_code='faq' AND r.field_code='q2' AND JSON_UNQUOTE(r.value)='0'") == "1"

    doctor_client = Client(base, "doctor")
    mmse_id = mmse.rsplit("/", 1)[-1]
    Client(base, "other").upload(mmse_id, fake_evidence_png(), 404)
    doctor_client.upload(mmse_id, b"not an image", 422)
    image = fake_evidence_png()
    attached = doctor_client.upload(mmse_id, image, 201)["attachmentId"]
    attachment_path = "/attachments/" + attached
    assert doctor(attachment_path)["recordId"] == mmse_id
    assert doctor_client.raw(attachment_path + "/content", None, {}, 200) == image
    other(attachment_path, status=404)
    family(attachment_path, status=404)
    other(attachment_path + "/content", status=404)
    family(attachment_path + "/content", status=404)
    write(mmse, 0, [entry("mmse.item_30.evidence", attached)],
          [entry(f"mmse.item_{i:02}.score", 0) for i in range(1, 31)])
    assert answer_map(approve(mmse, 1))["mmse.item_30.evidence"]["value"] == attached
    assert sql("SELECT COUNT(*) FROM scale_result WHERE field_code LIKE '%evidence%'") == "0"

    profile_revision = doctor("/patients/1")["revision"]
    doctor("/patients/1", dict(expectedRevision=profile_revision, birthDate="1960-01-02"), 200, "PATCH")
    assert doctor(demographics)["profileSnapshot"]["birthDate"]["value"] == "1958-01-02"
    later = paths(doctor(history, dict(assessedAt="2026-01-04T08:00:00+08:00",
                        scales=[patient_assessment("DEMOGRAPHICS"), patient_assessment("MMSE", "2")],
                        confirmedProfileFields=["birthDate", "age"],
                        reusedFields=[dict(sourceRecordId=demographics_id, fieldId="demographics.a4")]), 201))
    fresh = doctor(later["DEMOGRAPHICS"])
    assert fresh["profileSnapshot"]["birthDate"]["value"] == "1960-01-02"
    assert answer_map(fresh)["demographics.a2"]["value"] == 66
    assert answer_map(fresh)["demographics.a4"]["value"] == 172
    assert fresh["reuseSources"]["demographics.a4"]["recordId"] == demographics_id
    assert "demographics.a6" not in answer_map(fresh)
    assert answer_map(doctor(later["MMSE"])) == {}
    write(later["MMSE"], 0, [entry("mmse.item_30.evidence", attached)], status=422)
    remaining = paths(doctor(history, dict(assessedAt="2026-01-05T08:00:00+08:00",
                               scales=[patient_assessment("MEDICAL-HISTORY"), patient_assessment("FAQ")]), 201))
    isolated_history = remaining["MEDICAL-HISTORY"]
    zero_faq = remaining["FAQ"]
    write(isolated_history, 0, [entry("history.b2", 2), entry("history.b12", 1)])
    approve(isolated_history, 1)
    assert sql("SELECT COUNT(*) FROM scale_response WHERE scale_code='baseline_profile'") == "1"
    write(zero_faq, 0, [entry(f"faq.item_{i:02}.answer", 0) for i in range(1, 11)]
          + [entry("faq.respondent_source", "受试者")])
    assert approve(zero_faq, 1)["scores"][0]["value"] == 0
    assert sql("SELECT COUNT(*) FROM scale_result r JOIN scale_response s USING(hospital_id,response_id)"
               " WHERE s.scale_code='faq' AND r.field_code='total' AND JSON_UNQUOTE(r.value)='0'") == "1"
    admin("/access-grants/" + family_grant + "/revoke", {})
    print("T-018 representatives: SCD-Q9, FAQ, A/B rules, profile snapshot, reuse and MMSE evidence passed")

    # T-023: coexistence of the two profile versions on the same real server.
    old_demographics = doctor(demographics)
    old_history = doctor(history_record)
    assert len(doctor(demographics + "/configuration")["fields"]) == 6
    assert len(doctor(history_record + "/configuration")["fields"]) == 4
    v2 = paths(doctor(history, dict(assessedAt="2026-01-06T08:00:00+08:00",
                     scales=[patient_assessment(code, "2") for code in ("DEMOGRAPHICS", "MEDICAL-HISTORY")],
                     confirmedProfileFields=["birthDate", "age"]), 201))
    demo2, history2 = v2["DEMOGRAPHICS"], v2["MEDICAL-HISTORY"]
    demo_id = demo2.rsplit("/", 1)[-1]
    demo_config = doctor(demo2 + "/configuration")
    history_config = doctor(history2 + "/configuration")
    assert demo_config["scaleVersion"] == history_config["scaleVersion"] == "2"
    assert len(demo_config["fields"]) == 16 and len(history_config["fields"]) == 54
    assert set(answer_map(doctor(demo2))) == {"demographics.a1", "demographics.a2", "demographics.a3", "demographics.a10"}
    assert "demographics.a1" not in demo_config["editableFieldIds"]
    assert not any(f["fieldId"].startswith(("demographics.phone_", "demographics.wechat"))
                   for f in demo_config["fields"])
    scope = admin("/access-grants", dict(accountId="3", hospitalId="1", patientId="1",
                  role="FAMILY", actions=["READ", "EDIT"], scaleScope=["demographics.a5", "demographics.a9_2"]), 201)
    family_fields = {f["fieldId"] for f in family(demo2 + "/configuration")["fields"]}
    assert family_fields == {"demographics.a2", "demographics.a5", "demographics.a9_2"}
    family(history2, status=404)
    other(history2, status=404)
    write(demo2, 0, [entry("demographics.a1", 2)], status=403)
    write(demo2, 0, [entry("demographics.phone_1", "13800000000")], status=403)
    family(demo2 + "/answers", dict(expectedRevision=0, changes=[entry("demographics.a7", 5)]), 403, "PATCH")
    family(demo2 + "/submissions", dict(expectedRevision=0), 403)
    for invalid in ([1, 6], [2, 1], [1, 1], ["6"], "NA"):
        write(demo2, 0, [entry("demographics.a9_2", invalid)], status=422)
    family(demo2 + "/answers", dict(expectedRevision=0, changes=[entry("demographics.a5", 62.5),
           entry("demographics.a9_2", [6])]), 200, "PATCH")
    write(demo2, 1, [entry("demographics.a7", 5), entry("demographics.a7_other", "虚构职业")])
    write(demo2, 2, [entry("demographics.a7", 1)])
    assert answer_map(doctor(demo2))["demographics.a7_other"]["answerState"] == "NOT_APPLICABLE"
    write(demo2, 3, [entry("demographics.a7_other", "隐藏值")], status=422)
    required = {"a4": 173, "a6": 0, "a7_1": 1, "a8": 1,
                "a9_1": 1, "a9_3": 1, "a9_4": 1, "a9_5": 1}
    write(demo2, 3, [entry("demographics." + k, value) for k, value in required.items()])
    approve(demo2, 4)
    write(history2, 0, [entry("history.b1_1", "01")], status=422)
    write(history2, 0, [entry("history.b3", 1), entry("history.b3_1", 98)], status=422)
    write(history2, 0, [entry("history.b2", 1), entry("history.b2_2.systolic", 80),
                        entry("history.b2_2.diastolic", 90)], status=422)
    write(history2, 0, [entry("history.b12", 2), entry("history.b12_1", "虚构 MRI 说明")])
    write(history2, 1, [entry("history.b12", 1)])
    assert answer_map(doctor(history2))["history.b12_1"]["answerState"] == "NOT_APPLICABLE"
    write(history2, 2, [entry("history.b12", 2)])
    assert answer_map(doctor(history2))["history.b12_1"]["answerState"] == "UNANSWERED"
    write(history2, 3, [entry("history.b1", 1), entry("history.b1_1", "01")]
          + [entry(f"history.b1_{i}", 1) for i in range(2, 6)]
          + [entry(f"history.b{i}", 2) for i in range(2, 12)]
          + [entry("history.b12", 1)])
    accepted = approve(history2, 4)
    assert answer_map(accepted)["history.b1_1"]["value"] == "01"
    assert answer_map(doctor(demographics)) == answer_map(old_demographics)
    assert answer_map(doctor(history_record)) == answer_map(old_history)
    assert doctor(demographics)["scaleVersion"] == doctor(history_record)["scaleVersion"] == "1"
    assert sql(f"SELECT JSON_TYPE(value), JSON_UNQUOTE(value) FROM scale_result WHERE response_id='{demo_id}' "
               "AND field_code IN ('a5','a6','b1_1') ORDER BY field_code").splitlines() == [
                   "DOUBLE	62.5", "INTEGER	0", "INTEGER	1"]
    assert sql(f"SELECT JSON_UNQUOTE(JSON_EXTRACT(value, '$[0]')) FROM scale_result WHERE response_id='{demo_id}' "
               "AND field_code='a9_2' AND value_type='choices'") == "6"
    assert sql(f"SELECT COUNT(*) FROM scale_result WHERE response_id='{demo_id}' "
               "AND field_code IN ('a3','a7_other','b12_details','phone_1','phone_2','wechat')") == "0"
    admin("/access-grants/" + scope["grantId"] + "/revoke", {})
    print("T-023: A/B v1 readback, v2 branches, permissions, choices, decimal and public projection passed")


def exercise_scoring_batch(base, sql, admin, doctor, family):
    history = "/patients/1/assessments"
    requested = ("GDS", "HAMA", "HAMD", "ESS")
    assessment = doctor(history, dict(assessedAt="2026-01-08T08:00:00+08:00", scales=[
        dict(scaleCode=code, scaleVersion="1") for code in requested
    ]), 201)
    records = {record["scaleCode"]: "/scale-records/" + record["recordId"]
               for record in assessment["records"]}
    staff = Client(base, "staff").request
    for code, count in zip(requested, (16, 15, 36, 9)):
        path = records[code]
        field_config = doctor(path + "/configuration")
        assert field_config["scaleVersion"] == "1" and len(field_config["fields"]) == count
        family(path, status=404)

    def inputs(code, grades, occurrence="default"):
        field_type = "rating" if code in ("HAMA", "HAMD") else "answer"
        return [dict(fieldId=f"{code.lower()}.item_{item:02}.{field_type}", occurrenceKey=occurrence,
                     answerState="ANSWERED", value=grade) for item, grade in enumerate(grades, 1)]

    def save(client, code, rev, changes, status=200):
        group = "scoreChanges" if code in ("HAMA", "HAMD") else "changes"
        return client(records[code] + "/answers", {"expectedRevision": rev, group: changes}, status, "PATCH")

    def totals(response):
        return {entry["occurrenceKey"]: entry["value"] for entry in response["scores"]
                if entry["fieldId"].endswith(".total_score")}

    def submit(code, rev, status=201):
        return doctor(records[code] + "/submissions", {"expectedRevision": rev}, status)

    def review(code, submission, rev, status=201, **payload):
        path = records[code] + "/submissions/" + submission["submissionId"]
        return doctor(path + "/review", dict(expectedRevision=rev, decision="APPROVE", **payload), status)

    reverse = {1, 5, 7, 11, 13}
    zero_gds = [int(item in reverse) for item in range(1, 16)]
    assert totals(save(doctor, "GDS", 0, inputs("GDS", zero_gds[:1]))) == {}
    submit("GDS", 1, 422)
    save(doctor, "GDS", 1, inputs("GDS", [2]), 422)
    assert totals(save(doctor, "GDS", 1, inputs("GDS", zero_gds))) == {"default": 0}
    assert totals(doctor(records["GDS"])) == {"default": 0}
    assert totals(save(doctor, "GDS", 2, inputs("GDS", [1 - grade for grade in zero_gds]))) == {"default": 15}
    review("GDS", submit("GDS", 3), 4)

    partial = save(doctor, "ESS", 0, inputs("ESS", [0]))
    assert partial["answers"][0]["value"] == 0 and totals(partial) == {}
    assert totals(save(doctor, "ESS", 1, inputs("ESS", [0, 1, 2, 3, 0, 1, 2, 3]))) == {"default": 12}
    assert totals(doctor(records["ESS"])) == {"default": 12}
    review("ESS", submit("ESS", 2), 3)

    save(staff, "HAMA", 0, inputs("HAMA", [0]), 403)
    save(doctor, "HAMA", 0, inputs("HAMA", [5]), 422)
    six = save(doctor, "HAMA", 0, inputs("HAMA", [4, 2] + [0] * 12))
    assert totals(six) == {"default": 6} and not six["scoreReference"]["meetsMinimum"]
    seven = save(doctor, "HAMA", 1, inputs("HAMA", [4, 3]))
    assert totals(seven) == {"default": 7} and seven["scoreReference"] == {
        "minimumInclusive": 7, "meetsMinimum": True}
    assert totals(doctor(records["HAMA"])) == {"default": 7}
    review("HAMA", submit("HAMA", 2), 3)

    second_id = admin("/admin/accounts", dict(username="batch2rater", displayName="Rater 2",
                                              password="T017-demo"), 201)["accountId"]
    admin("/access-grants", dict(accountId=second_id, hospitalId="1", role="STAFF",
                                actions=["READ", "ASSESS"], scaleScope=["HAMD"]), 201)
    second = Client(base, "batch2rater").request
    save(doctor, "HAMD", 0, inputs("HAMD", [0]), 422)
    save(doctor, "HAMD", 0, inputs("HAMD", [0, 0, 0, 3], "rater-1"), 422)
    assert totals(save(doctor, "HAMD", 0, inputs("HAMD", [0] * 17, "rater-1"))) == {"rater-1": 0}
    submit("HAMD", 1, 422)
    save(doctor, "HAMD", 1, inputs("HAMD", [1], "rater-2"), 403)
    save(second, "HAMD", 1, inputs("HAMD", [1], "rater-1"), 403)
    assert "EDIT" not in second(records["HAMD"])["effectiveActions"]
    assert totals(save(second, "HAMD", 1, inputs("HAMD", [1] * 17, "rater-2"))) == {"rater-2": 17}
    assert totals(doctor(records["HAMD"])) == {"rater-1": 0, "rater-2": 17}
    submission = submit("HAMD", 2)
    review("HAMD", submission, 3, 422)
    review("HAMD", submission, 3, 422, selectedOccurrenceKey="rater-2")
    accepted = review("HAMD", submission, 3, selectedOccurrenceKey="rater-2", reason="虚构复核依据")
    assert review("HAMD", submission, 3, 200, selectedOccurrenceKey="rater-2", reason="虚构复核依据") == accepted
    snapshot = doctor(records["HAMD"] + "/submissions/" + submission["submissionId"])
    assert totals(snapshot) == {"rater-1": 0, "rater-2": 17}
    assert snapshot["review"]["selectedOccurrenceKey"] == "rater-2"
    assert snapshot["review"]["reason"] == "虚构复核依据"
    assert len({entry["ratedBy"] for entry in snapshot["scores"] if "ratedBy" in entry}) == 2

    def public(code, field):
        response = records[code].rsplit("/", 1)[-1]
        return sql(f"SELECT purpose, value_type, JSON_UNQUOTE(value) FROM scale_result "
                   f"WHERE response_id='{response}' AND field_code='{field}'")

    assert public("GDS", "q1") == "response\tchoice\t0"
    assert public("GDS", "q1_score") == "derived\tnumber\t1"
    assert public("GDS", "total") == "derived\tnumber\t15"
    assert public("ESS", "situations[q1].response") == "response\tchoice\t0"
    assert public("ESS", "total") == ""
    assert public("HAMA", "total") == "rating\tnumber\t7"
    assert public("HAMD", "score_01") == "rating\tnumber\t1"
    assert public("HAMD", "total") == "derived\tnumber\t17"
    print("T-023 batch 2: GDS, HAMA, HAMD, ESS save, scoring, readback and publication passed")


def exercise_batch3(base, sql, admin, doctor, family):
    history = "/patients/1/assessments"
    staff = Client(base, "staff").request

    a1 = doctor(history, dict(assessedAt="2026-01-09T08:00:00+08:00", scales=[
        dict(scaleCode=code, scaleVersion="1") for code in ("ECOG", "RBDSQ", "SCENARIO")
    ]), 201)
    a2 = doctor(history, dict(assessedAt="2026-01-09T09:00:00+08:00", scales=[
        dict(scaleCode=code, scaleVersion="1") for code in ("HANDEDNESS", "NPI", "PSQI")
    ]), 201)
    records = {r["scaleCode"]: "/scale-records/" + r["recordId"] for r in a1["records"] + a2["records"]}

    for code, count in (("ECOG", 19), ("RBDSQ", 16), ("SCENARIO", 6), ("HANDEDNESS", 21), ("NPI", 64), ("PSQI", 34)):
        cfg = doctor(records[code] + "/configuration")
        assert cfg["scaleVersion"] == "1" and len(cfg["fields"]) == count
        family(records[code], status=404)

    def patch(client, code, rev, changes=None, scores=None, status=200):
        body = {"expectedRevision": rev}
        if changes is not None:
            body["changes"] = changes
        if scores is not None:
            body["scoreChanges"] = scores
        return client(records[code] + "/answers", body, status, "PATCH")

    def entry(fid, val, state="ANSWERED"):
        return dict(fieldId=fid, occurrenceKey="default", answerState=state, value=val)

    def score_map(resp):
        return {e["fieldId"]: e["value"] for e in resp["scores"] if e["answerState"] == "ANSWERED"}

    def submit_and_approve(code, rev):
        sub = doctor(records[code] + "/submissions", {"expectedRevision": rev}, 201)
        return doctor(records[code] + "/submissions/" + sub["submissionId"] + "/review",
                      {"expectedRevision": rev + 1, "decision": "APPROVE"}, 201)

    # 1. ECOG: NA vs complete numeric mean & informant cascade
    ecog_na = [entry("ecog.informant_present", 1), entry("ecog.informant_relation", 3),
               entry("ecog.item_01.answer", "NA")] + [
        entry(f"ecog.item_{i:02}.answer", 2) for i in range(2, 13)]
    res = patch(staff, "ECOG", 0, ecog_na)
    assert score_map(res) == {"ecog.valid_count": 11}
    doctor(records["ECOG"] + "/submissions", {"expectedRevision": 1}, 422)  # missing relation detail
    res2 = patch(staff, "ECOG", 1, [entry("ecog.informant_relation_detail", "邻居"),
                                    entry("ecog.item_01.answer", 3)])
    sm = score_map(res2)
    assert sm["ecog.valid_count"] == 12 and sm["ecog.score_sum"] == 25 and "ecog.total_score" not in sm
    assert abs(sm["ecog.mean_score"] - 2.08) < 1e-9
    patch(doctor, "ECOG", 2, [entry("ecog.total_score", 26)])
    assert any(a["fieldId"] == "ecog.total_score" and a["value"] == 26 for a in doctor(records["ECOG"])["answers"])
    submit_and_approve("ECOG", 3)

    # 2. RBDSQ: item_06=0 with item_06_1=1 allowed + manual total 0..13
    rbdsq_ids = [f"rbdsq.item_{i:02}.answer" for i in range(1, 7)] + [
        f"rbdsq.item_06_{j}.answer" for j in range(1, 5)] + [f"rbdsq.item_{i:02}.answer" for i in range(7, 11)]
    rbdsq_vals = [entry("rbdsq.respondent_source", "共同提供")] + [
        entry(fid, 1 if fid == "rbdsq.item_06_1.answer" else 0) for fid in rbdsq_ids] + [
        entry("rbdsq.total_score", 1)]
    patch(staff, "RBDSQ", 0, [entry("rbdsq.total_score", 14)], status=422)
    patch(staff, "RBDSQ", 0, rbdsq_vals)
    submit_and_approve("RBDSQ", 1)

    # 3. SCENARIO: 6 existing items (no cog_02)
    scen_ids = ("scenario.cog_01.answer", "scenario.cog_03.answer", "scenario.cog_04.answer",
                "scenario.emo_01.answer", "scenario.emo_02.answer", "scenario.emo_03.answer")
    patch(staff, "SCENARIO", 0, [entry(fid, i) for i, fid in enumerate(scen_ids[:5], 1)])
    doctor(records["SCENARIO"] + "/submissions", {"expectedRevision": 1}, 422)
    patch(staff, "SCENARIO", 1, [entry("scenario.emo_03.answer", 5)])
    submit_and_approve("SCENARIO", 2)

    # 4. HANDEDNESS: requires ASSESS, validates pair sum=2, -40/+40 ambidextrous
    patch(staff, "HANDEDNESS", 0, scores=[entry("handedness.item_01.left_score", 2)], status=403)
    patch(doctor, "HANDEDNESS", 0, scores=[
        entry("handedness.item_01.left_score", 2), entry("handedness.item_01.right_score", 1)], status=422)
    nine_pairs = []
    for i in range(1, 10):
        l, r = (2, 0) if i <= 7 else (0, 2)
        nine_pairs += [entry(f"handedness.item_{i:02}.left_score", l), entry(f"handedness.item_{i:02}.right_score", r)]
    partial_hand = patch(doctor, "HANDEDNESS", 0, scores=nine_pairs)
    assert "handedness.laterality_score" not in score_map(partial_hand)
    assert partial_hand["scoreNotes"]["handedness.laterality_score"] == "分项未完成"
    ten_hand = patch(doctor, "HANDEDNESS", 1, scores=[
        entry("handedness.item_10.left_score", 0), entry("handedness.item_10.right_score", 2)])
    assert score_map(ten_hand)["handedness.laterality_score"] == -40
    assert ten_hand["scoreNotes"]["handedness.laterality_score"] == "双利手"
    submit_and_approve("HANDEDNESS", 2)

    # 5. NPI: requires ASSESS, independent totals, UNABLE_TO_COMPLETE distress
    patch(staff, "NPI", 0, [entry("npi.informant_relation", 1)], status=403)
    npi_changes = [entry("npi.informant_relation", 3), entry("npi.informant_relation_text", "护工")] + [
        entry(f"npi.domain_{i:02}.present", 1 if i == 1 else 0) for i in range(1, 13)] + [
        entry("npi.domain_01.frequency", 2), entry("npi.domain_01.severity", 3)]
    npi_unable = patch(doctor, "NPI", 0, npi_changes, [entry("npi.domain_01.distress_rating", None, "UNABLE_TO_COMPLETE")])
    assert score_map(npi_unable)["npi.patient_total"] == 6
    assert "npi.distress_total" not in score_map(npi_unable)
    assert npi_unable["scoreNotes"]["npi.distress_total"] == "资料不足，无法汇总"
    npi_zero = patch(doctor, "NPI", 1, scores=[entry("npi.domain_01.distress_rating", 0)])
    assert score_map(npi_zero)["npi.distress_total"] == 0
    submit_and_approve("NPI", 2)

    # 6. PSQI: IN conditions, boundaries, cross-midnight & time anomaly
    psqi_base = [
        entry("psqi.q01", "23:00"), entry("psqi.q02", 60), entry("psqi.q03", "07:00"), entry("psqi.q04", 6.8),
        entry("psqi.q06", 1), entry("psqi.q07", 1), entry("psqi.q08", 1), entry("psqi.q09", 1), entry("psqi.q10", 2),
        entry("psqi.q10e", 3), entry("psqi.q10e_detail", "翻身"),
    ] + [entry(f"psqi.q05{s}", 1) for s in "abcdefghij"]
    psqi_ok = patch(staff, "PSQI", 0, psqi_base)
    psqi_scores = score_map(psqi_ok)
    assert psqi_scores["psqi.component_b"] == 1 and psqi_scores["psqi.component_c"] == 1
    assert psqi_scores["psqi.component_d"] == 0 and psqi_scores["psqi.total_score"] == 2
    psqi_bad = patch(staff, "PSQI", 1, [entry("psqi.q04", 8.1)])
    assert "psqi.component_d" not in score_map(psqi_bad) and "psqi.total_score" not in score_map(psqi_bad)
    assert psqi_bad["scoreNotes"]["psqi.component_d"] == "时间数据异常"
    # Switch q10 back to 1 -> q10e & q10e_detail cascade to NOT_APPLICABLE; fix q04 to 6.0 (75% -> D=1)
    psqi_fixed = patch(staff, "PSQI", 2, [entry("psqi.q10", 1), entry("psqi.q04", 6)])
    assert any(a["fieldId"] == "psqi.q10e_detail" and a["answerState"] == "NOT_APPLICABLE" for a in psqi_fixed["answers"])
    assert score_map(psqi_fixed)["psqi.component_d"] == 1 and score_map(psqi_fixed)["psqi.total_score"] == 3
    submit_and_approve("PSQI", 3)

    def public(code, field):
        response = records[code].rsplit("/", 1)[-1]
        return sql(f"SELECT purpose, value_type, COALESCE(CAST(value AS CHAR), ''), answer_state FROM scale_result "
                   f"WHERE response_id='{response}' AND field_code='{field}'")

    assert public("ECOG", "q1") == "response\tchoice\t\"3\"\tanswered"
    assert public("ECOG", "item_sum") == "derived\tnumber\t25\tanswered"
    assert public("RBDSQ", "q6_1") == "response\tchoice\t\"1\"\tanswered"
    assert public("RBDSQ", "total_score") == "rating\tnumber\t1\tanswered"
    assert public("SCENARIO", "cognitive_1.severity") == "response\tchoice\t\"1\"\tanswered"
    assert public("HANDEDNESS", "movements[write].hand") == "response\tchoice\t\"2/0\"\tanswered"
    assert public("HANDEDNESS", "laterality_index") == "derived\tnumber\t-40\tanswered"
    assert public("NPI", "symptoms[q1].product") == "derived\tnumber\t6\tanswered"
    assert public("NPI", "distress_total") == "derived\tnumber\t0\tanswered"
    assert public("PSQI", "q1") == "response\ttime\t\"23:00\"\tanswered"
    assert public("PSQI", "q4") == "response\tduration\t21600\tanswered"
    assert public("PSQI", "total_score") == "rating\tnumber\t3\tanswered"
    print("T-023 batch 3: ECOG, RBDSQ, SCENARIO, HANDEDNESS, NPI, PSQI rules, readback and publication passed")


def exercise_batch4(base, sql, admin, doctor, family):
    history = "/patients/1/assessments"
    staff = Client(base, "staff").request

    a1 = doctor(history, dict(assessedAt="2026-01-10T08:00:00+08:00", scales=[
        dict(scaleCode=code, scaleVersion="1")
        for code in ("LIFESTYLE", "MAIN-COVER", "SCD-INTERVIEW-PAT", "SCD-INTERVIEW-INF", "CURRENT-HISTORY")
    ]), 201)
    a2 = doctor(history, dict(assessedAt="2026-01-10T09:00:00+08:00", scales=[
        dict(scaleCode=code, scaleVersion="1")
        for code in ("LABS", "BIOMARKERS", "DIAGNOSIS", "FOLLOWUP")
    ]), 201)
    records = {r["scaleCode"]: "/scale-records/" + r["recordId"] for r in a1["records"] + a2["records"]}

    def patch(client, code, rev, changes, status=200):
        return client(records[code] + "/answers", {"expectedRevision": rev, "changes": changes}, status, "PATCH")

    def entry(fid, val, state="ANSWERED"):
        return dict(fieldId=fid, occurrenceKey="default", answerState=state, value=val)

    def submit_and_approve(code, rev):
        sub = doctor(records[code] + "/submissions", {"expectedRevision": rev}, 201)
        return doctor(records[code] + "/submissions/" + sub["submissionId"] + "/review",
                      {"expectedRevision": rev + 1, "decision": "APPROVE"}, 201)

    # 1. LIFESTYLE: family whitelist READ+EDIT, cannot SUBMIT; c1_1 <= age rejected
    lifestyle_grant = admin("/access-grants", dict(accountId="3", hospitalId="1", role="FAMILY", patientId="1",
                                                   actions=["READ", "EDIT"], scaleScope=["LIFESTYLE"]), 201)["grantId"]
    patch(family, "LIFESTYLE", 0, [entry("lifestyle.c1", 1), entry("lifestyle.c1_1", 100)], status=422)
    patch(family, "LIFESTYLE", 0, [
        entry("lifestyle.c1", 1), entry("lifestyle.c1_1", 5), entry("lifestyle.c1_2", 10),
        entry("lifestyle.c1_3", 2), entry("lifestyle.c2", 2), entry("lifestyle.c3_1", 3),
        entry("lifestyle.c3_2", 2), entry("lifestyle.c3_3", 2), entry("lifestyle.c3_4", 2), entry("lifestyle.c3_5", 2),
    ])
    family(records["LIFESTYLE"] + "/submissions", {"expectedRevision": 1}, 403)
    submit_and_approve("LIFESTYLE", 1)

    # 2. MAIN-COVER: readOnly printed fields & doctorOnly diagnosis_text
    patch(staff, "MAIN-COVER", 0, [entry("cover.institution_printed", "篡改")], status=403)
    patch(staff, "MAIN-COVER", 0, [entry("cover.diagnosis_text", "SCD")], status=403)
    patch(staff, "MAIN-COVER", 0, [
        entry("cover.study_no", "AD-001"), entry("cover.start_date", "2026-01-10"),
        entry("cover.patient_name", "示例患者甲"), entry("cover.id_card", "11010119600101123X"),
    ])
    patch(doctor, "MAIN-COVER", 1, [entry("cover.diagnosis_text", "主观认知下降")])
    submit_and_approve("MAIN-COVER", 2)

    # 3. SCD-INTERVIEW-PAT: INTEGER_OR_NA ("NA" vs NOT_APPLICABLE) & public structured_interview
    pat_changes = [entry(f"scd_interview.init_{i}", 1 if i == 1 else 0) for i in range(1, 6)] + [
        entry("scd_interview.p1", 1), entry("scd_interview.p1.worry", 1),
        entry("scd_interview.p1.onset", 2), entry("scd_interview.p1.peer_worse", 0),
        entry("scd_interview.p1.saw_doctor", 0), entry("scd_interview.p1.first_told_months", "NA"),
        entry("scd_interview.p2", 0), entry("scd_interview.p3", 0),
        entry("scd_interview.p4", 0), entry("scd_interview.p5", 0),
    ]
    patch(staff, "SCD-INTERVIEW-PAT", 0, pat_changes)
    submit_and_approve("SCD-INTERVIEW-PAT", 1)

    # 4. SCD-INTERVIEW-INF: null-status exception -> block -> reopen
    inf_open = patch(staff, "SCD-INTERVIEW-INF", 0, [
        entry("scd_informant.relation", 1), entry("scd_informant.q1", 1), entry("scd_informant.q1.onset", 2),
        entry("scd_informant.q2", 0), entry("scd_informant.q3", 0), entry("scd_informant.q4", 0),
        entry("scd_informant.q5", 0), entry("scd_informant.q6", 0),
        entry("scd_informant.extra_1", 0), entry("scd_informant.extra_2", 0),
        entry("scd_informant.extra_3", 3), entry("scd_informant.extra_4", 3),
    ])
    assert any(a["fieldId"] == "scd_informant.q1.onset" and a["value"] == 2 for a in inf_open["answers"])
    inf_blocked = patch(staff, "SCD-INTERVIEW-INF", 1, [entry("scd_informant.status", 1)])
    assert any(a["fieldId"] == "scd_informant.q1.onset" and a["answerState"] == "NOT_APPLICABLE"
               for a in inf_blocked["answers"])
    submit_and_approve("SCD-INTERVIEW-INF", 2)

    # 5. CURRENT-HISTORY: present_illness public mapping
    patch(staff, "CURRENT-HISTORY", 0, [
        entry("current_history.chief_complaint", "记忆力下降1年"),
        entry("current_history.present_illness", "近1年渐进性记忆减退"),
        entry("current_history.cognitive_symptoms", "偶忘近期事件"),
        entry("current_history.bpsd", "无明显精神行为症状"),
    ])
    submit_and_approve("CURRENT-HISTORY", 1)

    # 6. LABS + BIOMARKERS + DIAGNOSIS + FOLLOWUP -> merged exam_diagnosis
    patch(staff, "LABS", 0, [entry("labs.g1", None, "NOT_CHECKED")] + [
        entry(f"labs.g{i}", 2) for i in range(2, 7)])
    submit_and_approve("LABS", 1)

    patch(staff, "BIOMARKERS", 0, [
        entry("biomarkers.i1", 1), entry("biomarkers.i1_1", 1),
        entry("biomarkers.i1_1_2", 1), entry("biomarkers.i1_1_3", 3),
        entry("biomarkers.i1_2_2", 2), entry("biomarkers.i1_2_3", 2),
        entry("biomarkers.i2", 2), entry("biomarkers.i3", 2),
        entry("biomarkers.i4", 2), entry("biomarkers.i5", 2),
        entry("biomarkers.i6", 1), entry("biomarkers.i6_1", "E3/E4"),
        entry("biomarkers.i7", 2),
    ])
    bio_closed = patch(staff, "BIOMARKERS", 1, [entry("biomarkers.i1", 2)])
    assert any(a["fieldId"] == "biomarkers.i1_1_2" and a["answerState"] == "NOT_APPLICABLE"
               for a in bio_closed["answers"])
    submit_and_approve("BIOMARKERS", 2)

    patch(staff, "FOLLOWUP", 0, [entry("followup.k_date", "2026-07-10"), entry("followup.k_signer", "张医生")])
    submit_and_approve("FOLLOWUP", 1)

    patch(staff, "DIAGNOSIS", 0, [entry("diagnosis.j", 1)], status=403)
    patch(doctor, "DIAGNOSIS", 0, [entry("diagnosis.j", 1)])
    submit_and_approve("DIAGNOSIS", 1)

    def pub(code, field):
        response = records[code].rsplit("/", 1)[-1]
        return sql(f"SELECT purpose, value_type, COALESCE(CAST(value AS CHAR), ''), answer_state, COALESCE(option_code, '-') "
                   f"FROM scale_result WHERE response_id='{response}' AND field_code='{field}'")

    assert pub("SCD-INTERVIEW-PAT", "initial_memory") == "response\tchoice\t\"1\"\tanswered\t-"
    assert pub("SCD-INTERVIEW-PAT", "patient_memory.months") == "response\tnumber\t\tna\t-"
    assert pub("CURRENT-HISTORY", "chief_complaint") == "response\ttext\t\"记忆力下降1年\"\tanswered\t-"
    assert pub("DIAGNOSIS", "g1") == "clinical\tchoice\t\tnot_checked\t3"
    assert pub("DIAGNOSIS", "j") == "diagnosis\tchoice\t\"1\"\tanswered\t-"
    assert pub("DIAGNOSIS", "k_date") == "follow_up\tdate\t\"2026-07-10\"\tanswered\t-"
    admin(f"/access-grants/{lifestyle_grant}/revoke", {})
    print("T-023 batch 4: 9 clinical/interview/lifestyle modules, cascade, roles and publication passed")


def exercise_batch5(base, sql, admin, doctor, family):
    history = "/patients/1/assessments"
    staff = Client(base, "staff").request

    a1 = doctor(history, dict(assessedAt="2026-01-11T08:00:00+08:00", scales=[
        dict(scaleCode=code, scaleVersion="1")
        for code in ("VFT", "STT", "ADAS-Cog", "CDR", "LOGICAL-MEMORY")
    ]), 201)
    a2 = doctor(history, dict(assessedAt="2026-01-11T09:00:00+08:00", scales=[
        dict(scaleCode=code, scaleVersion="1")
        for code in ("MOCA-B", "AVLT", "BNT", "MES")
    ]), 201)
    records = {r["scaleCode"]: "/scale-records/" + r["recordId"] for r in a1["records"] + a2["records"]}

    for code, count in (("VFT", 5), ("STT", 14), ("ADAS-Cog", 88), ("CDR", 37),
                        ("LOGICAL-MEMORY", 75), ("MOCA-B", 105), ("AVLT", 110), ("BNT", 181), ("MES", 151)):
        cfg = doctor(records[code] + "/configuration")
        assert cfg["scaleVersion"] == "1" and len(cfg["fields"]) == count

    def patch(client, code, rev, changes, status=200):
        return client(records[code] + "/answers", {"expectedRevision": rev, "changes": changes}, status, "PATCH")

    def entry(fid, val, occ="default", state="ANSWERED"):
        return dict(fieldId=fid, occurrenceKey=occ, answerState=state, value=val)

    def submit_and_approve(code, rev):
        sub = doctor(records[code] + "/submissions", {"expectedRevision": rev}, 201)
        return doctor(records[code] + "/submissions/" + sub["submissionId"] + "/review",
                      {"expectedRevision": rev + 1, "decision": "APPROVE"}, 201)

    # P1-03: staff (READ/EDIT/GRANT, no ASSESS) cannot write requiresAssess fields
    patch(staff, "MES", 0, [entry("mes.total_score", 82)], status=403)
    patch(staff, "ADAS-Cog", 0, [entry("adas.word_recall", 1.333333)], status=403)
    patch(staff, "CDR", 0, [entry("cdr.global", "0.5")], status=403)
    assert doctor(records["MES"])["revision"] == 0
    assert doctor(records["ADAS-Cog"])["revision"] == 0
    assert doctor(records["CDR"])["revision"] == 0
    assert "ASSESS" not in staff(records["MES"])["effectiveActions"]
    assert "ASSESS" not in staff(records["ADAS-Cog"])["effectiveActions"]

    # 1. VFT: ordered texts (including empty []) + rating total + public publication
    patch(doctor, "VFT", 0, [
        entry("vft.period_1.words", ["猫", "狗", "猫"]),
        entry("vft.period_2.words", ["马"]),
        entry("vft.period_3.words", []),
        entry("vft.period_4.words", []),
        entry("vft.total_score", 3),
    ])
    submit_and_approve("VFT", 1)

    # 2. STT: boolean control fields + seconds duration + UNABLE_TO_COMPLETE + public publication
    patch(doctor, "STT", 0, [entry("stt.a.practice.elapsed_seconds", 12)], status=422)
    patch(doctor, "STT", 0, [
        entry("stt.a.practice.administered", True),
        entry("stt.a.practice.elapsed_seconds", 12),
        entry("stt.a.test.administered", True),
        entry("stt.a.test.elapsed_seconds", 45),
        entry("stt.b.practice.administered", True),
        entry("stt.b.practice.elapsed_seconds", 18),
        entry("stt.b.test.administered", True),
        entry("stt.b.test.elapsed_seconds", 95),
        entry("stt.b.test.prompt_count", 0),
        entry("stt.b.test.observation", None, state="UNABLE_TO_COMPLETE"),
    ])
    submit_and_approve("STT", 1)

    # 3. ADAS-Cog: 12 items + Q1/Q7 trial errors + 2-decimal HALF_UP total & reference_total
    adas_vals = [
        entry("adas.word_recall", 1.333333),
        entry("adas.word_recognition", 1.333333),
        entry("adas.word_recall.trial_errors", 1, occ="trial-1"),
        entry("adas.word_recall.trial_errors", 1, occ="trial-2"),
        entry("adas.word_recall.trial_errors", 2, occ="trial-3"),
        entry("adas.word_recognition.trial_errors", 1, occ="trial-1"),
        entry("adas.word_recognition.trial_errors", 1, occ="trial-2"),
        entry("adas.word_recognition.trial_errors", 2, occ="trial-3"),
    ] + [entry(f"adas.{name}", 0) for name in (
        "naming", "commands", "construction", "ideational", "orientation",
        "recall_instructions", "spoken_language", "word_finding", "comprehension", "attention")]
    adas_res = patch(doctor, "ADAS-Cog", 0, adas_vals)
    assert any(s["fieldId"] == "adas.total" and abs(s["value"] - 2.67) < 1e-9 for s in adas_res["scores"])
    assert any(s["fieldId"] == "adas.reference_total" and abs(s["value"] - 2.67) < 1e-9 for s in adas_res["scores"])
    submit_and_approve("ADAS-Cog", 1)

    # 4. CDR: 26 required original fields + 3 independent trials on name_address_repeat + [] + cdr.sb
    cdr_cfg = doctor(records["CDR"] + "/configuration")["fields"]
    cdr_domains = [
        entry("cdr.subj.name_address_repeat", [], occ="trial-1"),
        entry("cdr.subj.name_address_repeat", ["1", "2"], occ="trial-2"),
        entry("cdr.subj.name_address_recall", []),
        entry("cdr.global", "0.5"),
        entry("cdr.domain.memory", "0.5"),
        entry("cdr.domain.orientation", "0"),
        entry("cdr.domain.judgment", "0.5"),
        entry("cdr.domain.social", "0"),
        entry("cdr.domain.home_hobby", "0.5"),
        entry("cdr.domain.selfcare", "0"),
    ]
    cdr_res = patch(doctor, "CDR", 0, cdr_domains)
    assert any(s["fieldId"] == "cdr.sb" and abs(s["value"] - 1.5) < 1e-9 for s in cdr_res["scores"])
    # P2-5: CDR ascending order and 1000-char limit
    patch(staff, "CDR", 1, [entry("cdr.subj.name_address_repeat", ["2", "1"], occ="trial-3")], status=422)
    patch(staff, "CDR", 1, [entry("cdr.inf.memory_record", "x" * 1001)], status=422)
    missing_cdr = doctor(records["CDR"] + "/submissions", {"expectedRevision": 1}, 422)
    missing_cdr_ids = {e["fieldId"] for e in missing_cdr["fieldErrors"]}
    assert {"cdr.inf.memory_record", "cdr.subj.orientation_date"} <= missing_cdr_ids

    # Staff (EDIT only, no ASSESS) can fill the 26 non-requiresAssess original CDR fields
    cdr_originals = []
    for f in cdr_cfg:
        fid = f["fieldId"]
        if f.get("requiredOnSubmit") and (fid.startswith("cdr.inf.") or fid.startswith("cdr.subj.")):
            if f["type"] == "TEXT":
                cdr_originals.append(entry(fid, "正常"))
            elif f["type"] == "CHOICE":
                cdr_originals.append(entry(fid, next(iter(f["options"].keys()))))
            elif f["type"] == "CHOICES":
                cdr_originals.append(entry(fid, []))
    assert len(cdr_originals) == 26
    patch(staff, "CDR", 1, cdr_originals)
    submit_and_approve("CDR", 2)

    # 5. LOGICAL-MEMORY, MOCA-B, AVLT, BNT, MES: save & approve (with 105 conditional control fields)
    patch(doctor, "LOGICAL-MEMORY", 0, [
        entry("logical_memory.delayed.administered", True),
        entry("logical_memory.delayed.spoken", "看电视"),
        entry("logical_memory.reported_score", 12),
    ])
    submit_and_approve("LOGICAL-MEMORY", 1)

    # MOCA-B v1 配置含 80 个 required 源字段（含按 when 适用的条件字段）：
    # 按 /configuration 逐轮补填当前适用的必填字段与阶段控制项（BOOLEAN administered）。
    # 自由回忆标记取首个选项「正确」，未回忆出的词提示控制项保持不适用。
    def moca_sample(f):
        kind = f["type"]
        if kind == "TEXT":
            return entry(f["fieldId"], "正常")
        if kind == "TEXTS":
            return entry(f["fieldId"], ["正常"])
        if kind == "TIME":
            return entry(f["fieldId"], "09:00")
        if kind == "INTEGER":
            return entry(f["fieldId"], f.get("minimum", 0))
        if kind == "CHOICE":
            return entry(f["fieldId"], next(iter(f.get("options") or {"正确": "正确"})))
        if kind == "CHOICES":
            return entry(f["fieldId"], [f["options"][0]["value"]])
        if kind == "BOOLEAN":
            return entry(f["fieldId"], True)
        raise AssertionError(("unsupported MOCA-B field type", f))

    moca_rev = 0
    moca_filled = set()
    for _ in range(8):
        moca_cfg = doctor(records["MOCA-B"] + "/configuration")["fields"]
        todo = [f for f in moca_cfg
                if f.get("applicable") and f["fieldId"] not in moca_filled
                and (f.get("requiredOnSubmit") or f["type"] == "BOOLEAN")]
        if not todo:
            break
        patch(doctor, "MOCA-B", moca_rev, [moca_sample(f) for f in todo])
        moca_rev += 1
        moca_filled.update(f["fieldId"] for f in todo)
    assert "moca_b.recall.immediate_1.word_01.mark" in moca_filled, moca_filled
    assert "moca_b.recall.category.word_01.mark" not in moca_filled, moca_filled
    submit_and_approve("MOCA-B", moca_rev)

    patch(doctor, "AVLT", 0, [entry("avlt.n1.spoken", ["大衣", "司机"]), entry("avlt.n1.score", 2)])
    submit_and_approve("AVLT", 1)

    # BNT: writing cue_attempts without cue_needed=true -> 422; toggling cue_needed=false -> NOT_APPLICABLE
    patch(doctor, "BNT", 0, [
        entry("bnt.item_14.cue_attempts", [{"type": "语义", "answer": "植物"}]),
    ], status=422)
    bnt_open = patch(doctor, "BNT", 0, [
        entry("bnt.item_14.initial_answer", "树"),
        entry("bnt.item_14.cue_needed", True),
        entry("bnt.item_14.cue_attempts", [{"type": "语义", "answer": "植物"}]),
    ])
    assert any(a["fieldId"] == "bnt.item_14.cue_attempts" and a["answerState"] == "ANSWERED" for a in bnt_open["answers"])
    bnt_closed = patch(doctor, "BNT", 1, [entry("bnt.item_14.cue_needed", False)])
    assert any(a["fieldId"] == "bnt.item_14.cue_attempts" and a["answerState"] == "NOT_APPLICABLE" for a in bnt_closed["answers"])
    submit_and_approve("BNT", 2)

    patch(doctor, "MES", 0, [
        entry("mes.recall_1.score", 8),
        entry("mes.total_score", 82),
    ])
    submit_and_approve("MES", 1)

    def pub(code, field):
        response = records[code].rsplit("/", 1)[-1]
        return sql(f"SELECT purpose, value_type, COALESCE(CAST(value AS CHAR), ''), answer_state "
                   f"FROM scale_result WHERE response_id='{response}' AND field_code='{field}'")

    assert pub("VFT", "animals[seconds_01_15].words") == 'response\ttexts\t["猫", "狗", "猫"]\tanswered'
    assert pub("VFT", "correct_count") == "rating\tnumber\t3\tanswered"
    assert pub("STT", "a_test_elapsed") == "response\tduration\t45\tanswered"
    assert pub("STT", "b_test_elapsed") == "response\tduration\t95\tanswered"
    print("T-023 batch 5: VFT, STT, ADAS-Cog, CDR, LOGICAL-MEMORY, MOCA-B, AVLT, BNT, MES passed")
    exercise_p1_fixes(base, sql, doctor, staff)


def exercise_p1_fixes(base, sql, doctor, staff):
    def entry(fid, val, occ="default", state="ANSWERED"):
        return dict(fieldId=fid, occurrenceKey=occ, answerState=state, value=val)

    # P1-01: DEMOGRAPHICS v2 requires valid gender/caseSource on patient profile at create,
    # and backfills missing profileSnapshot fields on submit for legacy incomplete drafts.
    p1 = staff("/patients", dict(hospitalId="1", localNo="P-P1", name="IncompleteProfile",
                                 phone1="13800000011"), 201)["patientId"]
    err = doctor(f"/patients/{p1}/assessments", dict(
        assessedAt="2026-01-12T08:00:00+08:00",
        scales=[dict(scaleCode="DEMOGRAPHICS", scaleVersion="2")]), 422)
    assert {e["fieldId"] for e in err["fieldErrors"]} == {"demographics.a1", "demographics.a10"}

    staff(f"/patients/{p1}", dict(expectedRevision=0, gender="9", caseSource="2"), 200, "PATCH")
    err_invalid = doctor(f"/patients/{p1}/assessments", dict(
        assessedAt="2026-01-12T08:00:00+08:00",
        scales=[dict(scaleCode="DEMOGRAPHICS", scaleVersion="2")]), 422)
    assert {e["fieldId"] for e in err_invalid["fieldErrors"]} == {"demographics.a1"}

    staff(f"/patients/{p1}", dict(expectedRevision=1, gender="1"), 200, "PATCH")
    created_demo = doctor(f"/patients/{p1}/assessments", dict(
        assessedAt="2026-01-12T08:00:00+08:00",
        scales=[dict(scaleCode="DEMOGRAPHICS", scaleVersion="2")]), 201)
    demo_rec = "/scale-records/" + created_demo["records"][0]["recordId"]
    demo_req = dict(a2=65, a3="1961-01-01", a4=173, a5=62.5, a6=0, a7=1, a7_1=1, a8=1,
                    a9_1=1, a9_2=[1], a9_3=1, a9_4=1, a9_5=1)
    staff(demo_rec + "/answers", dict(expectedRevision=0, changes=[
        entry("demographics." + k, v) for k, v in demo_req.items()]), 200, "PATCH")

    # Simulate a legacy incomplete draft created before profile completion
    legacy_id = created_demo["records"][0]["recordId"]
    draft_json = json.loads(sql(f"SELECT draft FROM scale_record WHERE record_id = '{legacy_id}'"))
    filtered_draft = json.dumps([e for e in draft_json if e["fieldId"] != "demographics.a1"], ensure_ascii=False)
    sql("UPDATE scale_record SET draft = '" + filtered_draft.replace("'", "''") + f"' WHERE record_id = '{legacy_id}'")
    # If profile is still missing gender, submit must reject (422)
    sql(f"UPDATE patient SET gender = NULL WHERE id = {p1}")
    doctor(demo_rec + "/submissions", dict(expectedRevision=1), 422)
    # Completing profile allows submit() to backfill demographics.a1 without touching earlier snapshots
    sql(f"UPDATE patient SET gender = '2' WHERE id = {p1}")
    sub_demo = doctor(demo_rec + "/submissions", dict(expectedRevision=1), 201)
    snap_demo = doctor(demo_rec + "/submissions/" + sub_demo["submissionId"])
    assert any(a["fieldId"] == "demographics.a1" and a["value"] == 2 for a in snap_demo["answers"])
    # P2-1: backfill also persists to record draft & reuseSources
    demo_detail = doctor(demo_rec)
    assert any(a["fieldId"] == "demographics.a1" and a["value"] == 2 for a in demo_detail["answers"])
    assert demo_detail["reuseSources"]["demographics.a1"]["source"] == "PATIENT_PROFILE"

    # P1-B: exam_diagnosis public result is independent of approval order (DIAGNOSIS first, LABS later)
    a_diag = doctor(f"/patients/{p1}/assessments", dict(
        assessedAt="2026-01-12T08:30:00+08:00",
        scales=[dict(scaleCode="DIAGNOSIS", scaleVersion="1"),
                dict(scaleCode="LABS", scaleVersion="1")]), 201)
    diag_recs = {r["scaleCode"]: "/scale-records/" + r["recordId"] for r in a_diag["records"]}
    diag_id = diag_recs["DIAGNOSIS"].rsplit("/", 1)[-1]
    doctor(diag_recs["DIAGNOSIS"] + "/answers", dict(expectedRevision=0, changes=[
        entry("diagnosis.j", 1)]), 200, "PATCH")
    d_sub = doctor(diag_recs["DIAGNOSIS"] + "/submissions", dict(expectedRevision=1), 201)
    doctor(diag_recs["DIAGNOSIS"] + "/submissions/" + d_sub["submissionId"] + "/review",
           dict(expectedRevision=2, decision="APPROVE"), 201)
    staff(diag_recs["LABS"] + "/answers", dict(expectedRevision=0, changes=[
        entry(f"labs.g{i}", 2) for i in range(1, 7)]), 200, "PATCH")
    l_sub = doctor(diag_recs["LABS"] + "/submissions", dict(expectedRevision=1), 201)
    doctor(diag_recs["LABS"] + "/submissions/" + l_sub["submissionId"] + "/review",
           dict(expectedRevision=2, decision="APPROVE"), 201)
    assert sql(f"SELECT COUNT(*) FROM scale_result WHERE response_id='{diag_id}' AND field_code='g1'") == "1"

    # P1-02: MEDICAL-HISTORY v2 duration validation uses demographics.a2 / a3 when birthDate is null
    p2 = staff("/patients", dict(hospitalId="1", localNo="P-P2", name="NoBirthDate",
                                 gender="1", caseSource="2", phone1="13800000012"), 201)["patientId"]
    a_p2 = doctor(f"/patients/{p2}/assessments", dict(
        assessedAt="2026-01-12T09:00:00+08:00",
        scales=[dict(scaleCode="DEMOGRAPHICS", scaleVersion="2"),
                dict(scaleCode="MEDICAL-HISTORY", scaleVersion="2"),
                dict(scaleCode="MAIN-COVER", scaleVersion="1")]), 201)
    p2_recs = {r["scaleCode"]: "/scale-records/" + r["recordId"] for r in a_p2["records"]}
    staff(p2_recs["DEMOGRAPHICS"] + "/answers", dict(expectedRevision=0, changes=[
        entry("demographics.a2", 60), entry("demographics.a3", "1966-01-02")]), 200, "PATCH")
    # P2-5: cover.start_date must not be earlier than birthDate
    err_cover = staff(p2_recs["MAIN-COVER"] + "/answers", dict(expectedRevision=0, changes=[
        entry("cover.start_date", "1960-01-01")]), 422, "PATCH")
    assert err_cover["fieldErrors"][0]["fieldId"] == "cover.start_date"
    err_dur = staff(p2_recs["MEDICAL-HISTORY"] + "/answers", dict(expectedRevision=0, changes=[
        entry("history.b3", 1), entry("history.b3_1", 98)]), 422, "PATCH")
    assert err_dur["fieldErrors"][0]["fieldId"] == "history.b3_1"
    assert doctor(p2_recs["MEDICAL-HISTORY"])["revision"] == 0
    staff(p2_recs["MEDICAL-HISTORY"] + "/answers", dict(expectedRevision=0, changes=[
        entry("history.b3", 1), entry("history.b3_1", 60), entry("history.b1", 1), entry("history.b1_1", "60")]), 200, "PATCH")
    print("T-023 P1 fixes: demographics a1/a10, medical-history age fallback, requiresAssess, ADAS-Cog & CDR passed")


def fake_evidence_png():
    import struct
    import zlib

    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(b"\x00\x00\x00\x00")) + chunk(b"IEND", b""))


@contextmanager
def application(work, db_port, password, stt_url=None, *, jar=None):
    web = port()
    base = f"http://127.0.0.1:{web}/api"
    log = work / "app.log"
    environment = dict(os.environ, AD_SCALE_DB_HOST="127.0.0.1", AD_SCALE_DB_PORT=str(db_port),
                       AD_SCALE_UPLOAD_DIR=str(work / "private evidence"),
                       AD_SCALE_DB_USER="app", AD_SCALE_DB_PASSWORD=password, AD_SCALE_DB_NAME="ad_scale_test")
    if stt_url:
        environment["AD_SCALE_STT_URL"] = stt_url
        environment["AD_SCALE_TTS_PORT"] = stt_url.rsplit(":", 1)[1]
        environment["AD_SCALE_TTS_ALLOW_EDGE"] = "false"
        environment["AD_SCALE_SPEECH_PER_MINUTE"] = "60"
    with log.open("w") as out:
        app = sp.Popen(["java", "-jar", str(jar or BACKEND / "target/ad-scale-0.1.0-SNAPSHOT.jar"),
                        "--server.address=127.0.0.1", f"--server.port={web}"], stdout=out, stderr=out, cwd=work,
                        env=environment)
        try:
            for _ in range(90):
                time.sleep(1)
                if app.poll() is not None:
                    raise RuntimeError("Application exited")
                if "Database check passed" in log.read_text(errors="replace"):
                    break
            else:
                raise RuntimeError("Application startup timeout")
            yield base
        except Exception:
            print(log.read_text(errors="replace")[-12000:])
            raise
        finally:
            app.terminate()
            app.wait(timeout=30)


@contextmanager
def disposable_mysql(work):
    db_port = port()
    password = secrets.token_hex(24)
    # Independent datadir and random password. No commands target the workstation's MySQL service.
    args = ["mysqld", "--no-defaults", "--datadir=" + str(work / "data"), "--console"]
    sp.run(args + ["--initialize-insecure"], check=True, timeout=90)
    init = work / "init.sql"
    init.write_text(f"ALTER USER 'root'@'localhost' IDENTIFIED BY '{password}';\n"
                    "CREATE DATABASE ad_scale_test CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;\n"
                    f"CREATE USER 'app'@'localhost' IDENTIFIED BY '{password}';\n"
                    "GRANT SELECT,INSERT,UPDATE ON ad_scale_test.* TO 'app'@'localhost';\n", encoding="ascii")
    db = sp.Popen(args + ["--bind-address=127.0.0.1", f"--port={db_port}", "--mysqlx=OFF",
                          "--init-file=" + str(init)])

    def sql(statement):
        cmd = ["mysql", "--no-defaults", "--connect-timeout=2", "-h127.0.0.1", f"-P{db_port}",
               "-uroot", "-BN", "--default-character-set=utf8mb4", "ad_scale_test"]
        def execute(text):
            return sp.check_output(cmd, input=text.encode(), env=dict(os.environ, MYSQL_PWD=password),
                                   timeout=15).decode().strip()

        # On Windows mysql.exe can exit successfully with no stdout even for SELECT 1.
        # Distinguish a valid empty result from lost output. Never replay a write.
        query = statement.strip().removesuffix(";")
        if not all(part.lstrip().upper().startswith("SELECT ") for part in query.split(";")):
            return execute(statement)
        marker = "__query_complete__"
        batch = f"{query};\nSELECT '{marker}';"
        output = execute(batch)
        if not output:
            print("mysql: missing SELECT output, retrying read once", flush=True)
            output = execute(batch)
        rows = output.splitlines(keepends=True)
        if not rows or rows[-1] != marker:
            raise RuntimeError("Incomplete mysql SELECT output")
        return "".join(rows[:-1]).strip()

    ready = False
    try:
        for _ in range(30):
            time.sleep(1)
            if db.poll() is not None:
                raise RuntimeError("MySQL exited")
            try:
                sql("SELECT 1")
                ready = True
                break
            except sp.CalledProcessError:
                continue
        if not ready:
            raise RuntimeError("MySQL startup timeout")
        yield db_port, password, sql
    finally:
        if db.poll() is None:
            if ready:
                sql("SHUTDOWN")
            else:
                db.terminate()
            db.wait(timeout=30)


def run(work, mmse, verify, exchange=False, reports=False, speech=False, jar=None):
    with disposable_mysql(work) as (db_port, password, sql), ExitStack() as cleanup:
        for name in ("010_accounts_patients.sql", "011_account_session_version.sql", "012_patient_public_id.sql",
                     "013_public_results_v1_0_0.sql"):
            source = (BACKEND / "db/migrations" / name).read_bytes()
            if name.startswith("013"):
                assert hashlib.sha256(source).hexdigest() == "d4112f700bff31eec9573e28098a46a9da459eb9752c405e9957ec49a54a3373"
            sql(source.decode("utf-8"))
        example = (Path(__file__).resolve().parents[1] / "fixtures/results-v1.0.0/example.sql").read_bytes()
        assert hashlib.sha256(example).hexdigest() == "fedec7fe076ac7f534008b01515750bd494ffcf959007c111d90618e9c8dfa51"
        output = sql(example.decode("utf-8")).splitlines()
        assert [line.split("\t")[-1] for line in output] == ["4", "2", "5", "2", "5", "7"], output
        assert sql("SELECT COUNT(*) FROM scale_response; SELECT COUNT(*) FROM scale_result;").splitlines() == ["0", "0"]
        print("v1.0.0 example.sql: 4/2/5 -> 2/5 (7 details), rollback: 0/0")
        sql("""
            INSERT INTO hospital(code,name) VALUES('A','Hospital A');
            INSERT INTO account(username,display_name,password_hash)
            VALUES('admin','Admin','{bcrypt}$2b$12$.j0MRklGs1XQ3Lg9bmPyrubnzK6sKXiJzPSgI9wFFTgNIVmYG/Z0u');
            INSERT INTO access_grant(account_id,hospital_id,role,actions) VALUES(1,1,'SYS_ADMIN','["GRANT"]');
        """)
        stt = stt_url = None
        if speech:
            from check_t024_speech import SttStub
            stt = SttStub()
            cleanup.callback(stt.stop)
            stt_url = stt.start()
        with application(work, db_port, password, stt_url, jar=jar) as base:
            exercise(base, sql, mmse, verify, speech, work / "private evidence", stt)
            if exchange:
                from check_t021_exchange import exercise_exchange, verify_restart
                imported = exercise_exchange(base, sql, Client)
                if verify:
                    assert not sql(verify.decode("utf-8"))
                    print("T-021 v1.0.0 verify-mysql.sql: 0 issues after exchange")
        with application(work, db_port, password, stt_url, jar=jar) as base:
            staff = Client(base, "staff").request
            assert staff("/patients/1")["name"] == "Updated"
            if mmse:
                result = staff("/patients/1/assessments?scaleCode=MMSE&status=APPROVED")
                assert result["total"] == 2
                approved = [item["records"][0] for item in result["items"]]
                assert {record["scaleVersion"] for record in approved} == {"1", "2"}
                for record in approved:
                    assert staff("/scale-records/" + record["recordId"])["status"] == "APPROVED"
            if exchange:
                verify_restart(base, sql, Client, imported)
                from check_t026_exchange import exercise_batch
                exercise_batch(base, sql, Client, imported[4])
            if mmse:
                from check_t024_attachments import exercise_attachments
                exercise_attachments(base, sql, Client, work / "private evidence", fake_evidence_png())
            if reports:
                from check_t025_reports import exercise_reports
                exercise_reports(base, sql, Client, imported[0])
        print("T-017 HTTP/MySQL checks passed including application restart")


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run without -O to enable assertions")
    parser = argparse.ArgumentParser()
    parser.add_argument("--mmse", action="store_true", help="Require T-018 migration and APIs in the built backend")
    parser.add_argument("--exchange", action="store_true", help="Include T-018 and T-021 two-hospital JSON exchange")
    parser.add_argument("--reports", action="store_true", help="Include T-021 and T-025 history and statistics")
    parser.add_argument("--speech", action="store_true", help="Include T-024 audio attachment and speech proxy checks (stub STT)")
    parser.add_argument("--results-zip", type=Path, help="Run verify-mysql.sql from the v1.0.0 package after MMSE approval")
    parser.add_argument("--backend", type=Path, help="Use an isolated combined backend build")
    parser.add_argument("--jar", type=Path, help="Run the checks against a packaged same-origin candidate")
    options = parser.parse_args()
    options.exchange = options.exchange or options.reports
    options.mmse = options.mmse or options.exchange or options.speech
    if options.backend:
        BACKEND = options.backend.resolve()
    verify = None
    if options.results_zip:
        if not options.mmse:
            parser.error("--results-zip requires --mmse")
        with zipfile.ZipFile(options.results_zip) as archive:
            verify = archive.read("verify-mysql.sql")
        assert hashlib.sha256(verify).hexdigest() == "3e50d8f865bfe6a1a228b17f5c299efb804a7ae16f05c9ecbca6cde54a569f9e"
    runtime = BACKEND / "runtime"
    runtime.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=runtime) as directory:
        run(Path(directory), options.mmse, verify, options.exchange, options.reports, options.speech,
            options.jar.resolve(strict=True) if options.jar else None)
