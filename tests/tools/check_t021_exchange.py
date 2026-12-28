"""UC-17/18/19. Run via check_t017_mysql.py --exchange in its disposable MySQL instance."""
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
import hashlib
import json
from pathlib import Path
import secrets
from threading import Barrier

FIXTURE = Path(__file__).resolve().parents[1] / "fixtures/exchange/04-hospital-B-scd-q9.json"


def upload(client, package, status=201, target="1", csrf=True):
    data = package if isinstance(package, bytes) else json.dumps(package).encode()
    boundary = secrets.token_hex(16)
    form = (f'--{boundary}\r\nContent-Disposition: form-data; name="targetHospitalId"\r\n\r\n'
            f'{target}\r\n--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="exchange.json"\r\n'
            'Content-Type: application/json\r\n\r\n').encode() + data + f'\r\n--{boundary}--\r\n'.encode()
    headers = {"Content-Type": f"multipart/form-data; boundary={boundary}"}
    if csrf:
        headers["X-XSRF-TOKEN"] = client.token
    result = json.loads(client.raw("/exchange/imports", form, headers, status, "POST"))
    assert ("batchId" in result) == (status == 201)
    return result


def counts(sql):
    return tuple(int(n) for n in sql("""
        SELECT COUNT(*) FROM patient WHERE hospital_id=1;
        SELECT COUNT(*) FROM assessment WHERE hospital_code='A';
        SELECT COUNT(*) FROM scale_record JOIN assessment USING(assessment_id)
            WHERE hospital_code='A' AND scale_code='SCD-Q9';
        SELECT COUNT(*) FROM scale_submission;
        SELECT COUNT(*) FROM scale_response;
        SELECT COUNT(*) FROM scale_result;
        SELECT COUNT(*) FROM exchange_identity;
    """).splitlines())


def exercise_exchange(base, sql, client):
    admin = client(base, "admin").request
    sample = json.loads(FIXTURE.read_text(encoding="utf-8"))
    profile, assessment, scale = sample["records"]

    def grant(account, hospital, role, actions, **extra):
        return admin("/access-grants", dict(accountId=account, hospitalId=hospital, role=role,
                                            actions=actions, **extra), 201)["grantId"]

    password = secrets.token_hex(16)

    def account(name, hospital, role, actions):
        key = admin("/admin/accounts", dict(username=name, displayName=name, password=password), 201)["accountId"]
        grant(key, hospital, role, actions)
        return client(base, name, password), key

    wang, _ = account("wang", "2", "STAFF", ["READ", "EDIT"])
    chen, _ = account("chen", "2", "DATA_MANAGER", ["READ", "EXPORT"])
    zhao, manager_id = account("zhao", "1", "DATA_MANAGER", ["READ", "IMPORT", "EXPORT"])
    doctor, _ = account("doctor_b", "2", "DOCTOR", ["READ", "EDIT", "SUBMIT", "REVIEW"])
    staff = client(base, "staff").request
    # 同名、同生日、同号档案已存在。不能复用或覆盖。
    original = staff("/patients", dict(profile["patient"], hospitalId="1"), 201)["patientId"]
    before = staff("/patients/" + original)
    patient = doctor.request("/patients", dict(profile["patient"], hospitalId="2", phone1="fictional-phone",
                                             idCard="fictional-card", address="fictional-address",
                                             phone2="fictional-alt", wechat="fictional-chat"), 201)["patientId"]
    created = doctor.request(f"/patients/{patient}/assessments", dict(assessedAt="2026-12-26T00:30:00+08:00",
                             scales=[dict(scaleCode=scale["scaleCode"], scaleVersion=scale["scaleVersion"])]), 201)
    rid = created["records"][0]["recordId"]
    path = "/scale-records/" + rid
    doctor.request(path + "/answers", dict(expectedRevision=0, changes=scale["answers"]), 200, "PATCH")
    sid = doctor.request(path + "/submissions", dict(expectedRevision=1), 201)["submissionId"]
    doctor.request(path + "/submissions/" + sid + "/review", dict(expectedRevision=2, decision="APPROVE"), 201)
    assert sql("SELECT COUNT(*) FROM scale_result WHERE hospital_id='B' AND response_id='" + rid + "'") == "10"

    url = "/exchange/export?hospitalId=2&format=json&recordId=" + rid
    denied, headers = wang.exchange(url, None, {}, 403)
    assert json.loads(denied)["code"] == "FORBIDDEN" and "Content-Disposition" not in headers
    assert b"B-P3" not in denied and rid.encode() not in denied
    chen.request(url.replace("hospitalId=2", "hospitalId=1"), status=404)
    zhao.request(url, status=404)
    print("UC-19: visible without EXPORT -> 403, no file; wrong hospital -> 404")

    raw, headers = chen.exchange(url, None, {}, 200)
    assert "attachment" in headers["Content-Disposition"] and "no-store" in headers["Cache-Control"]
    package = json.loads(raw)
    public_id = sql("SELECT public_patient_id FROM patient WHERE id=" + patient)
    profile["sourcePatientId"] = assessment["sourcePatientId"] = public_id
    assessment["sourceAssessmentId"] = scale["sourceAssessmentId"] = created["assessmentId"]
    scale["sourceRecordId"] = rid
    assert package == dict(sample, packageId=package["packageId"], exportedAt=package["exportedAt"]), package
    assert upload(wang, raw, 403)["code"] == "FORBIDDEN"
    assert upload(zhao, raw, 403)["code"] == "IMPORT_SCOPE_DENIED"
    grant(manager_id, "2", "DATA_MANAGER", ["IMPORT"], scaleScope=["FAQ"])
    assert upload(zhao, raw, 403)["code"] == "IMPORT_SCOPE_DENIED"
    source_grant = grant(manager_id, "2", "DATA_MANAGER", ["IMPORT"])
    assert upload(zhao, raw, 403, target="999")["code"] == "IMPORT_SCOPE_DENIED"
    assert upload(zhao, raw, 403, csrf=False)["code"] == "CSRF_INVALID"
    for bad in [b"{", raw + raw, dict(package, formatVersion="9"), dict(package, dictionaryVersion="9"),
                dict(package, records=[]), dict(package, exportedAt="2026-01-01")]:
        assert upload(zhao, bad, 422)["code"] == "PACKAGE_INVALID"
    assert sql("SELECT COUNT(*) FROM import_batch") == "0"

    baseline = counts(sql)
    first = upload(zhao, raw)
    assert first["created"] == 3 and not (first["duplicate"] or first["conflict"] or first["error"]), first
    local = [row["localId"] for row in first["rows"]]
    assert first["rows"][0]["warning"] == "POSSIBLE_SAME_PERSON" and local[0] != original
    assert first["rows"][2]["sourceStatus"] == "APPROVED" and first["rows"][2]["origin"] == "IMPORT"
    assert staff("/patients/" + original) == before
    assert counts(sql) == tuple(a + b for a, b in zip(baseline, (1, 1, 1, 0, 0, 0, 3)))
    assert sql("SELECT COUNT(*) FROM scale_submission WHERE record_id='" + local[2] + "'") == "0"
    assert sql("SELECT COUNT(*) FROM scale_response WHERE response_id='" + local[2] + "'") == "0"
    assert sql("SELECT assessment_date FROM assessment WHERE assessment_id='" + local[1] + "'") == "2026-12-26"
    history = staff(f"/patients/{local[0]}/assessments")["items"][0]
    assert history["assessmentId"] == local[1] and history["records"][0]["origin"] == "IMPORT"
    assert not history["records"][0]["latestSubmissionId"]
    detail = staff("/scale-records/" + local[2])
    assert detail["revision"] == 0 and detail["status"] == "DRAFT" and detail["scores"][0]["value"] == 5
    assert all(detail[key] == scale[key] for key in ("answers", "scaleVersion", "ruleVersion", "scaleCode"))
    chen.request("/scale-records/" + local[2], status=404)
    expected = [hashlib.sha256(json.dumps(row, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode())
                .hexdigest() for row in package["records"]]
    assert sql("SELECT content_hash FROM exchange_identity ORDER BY id").splitlines() == expected
    print("UC-17: source B APPROVED -> A DRAFT r0, 9 answers, total 5; counts", baseline, "->", counts(sql))

    stable = counts(sql)
    replay = upload(zhao, raw)
    assert replay["duplicate"] == 3 and replay["batchId"] != first["batchId"]
    assert [r["localId"] for r in replay["rows"]] == local and counts(sql) == stable
    assert sql("SELECT COUNT(*) FROM import_row_result WHERE result='DUPLICATE'") == "3"
    equivalent = deepcopy(package)
    equivalent["packageId"] = "another"
    equivalent["records"][1]["assessedAt"] = "2026-12-26T00:30:00+08:00"
    equivalent["records"][2]["answers"].reverse()
    equivalent["records"][2]["answers"][0].update(value="1", _note="ignored")
    assert upload(zhao, equivalent)["duplicate"] == 3
    print("UC-18: original bytes replayed, DUPLICATE x3, same local IDs and counts; normalized replay passed")

    changed = deepcopy(package)
    changed["records"][2]["answers"][0]["value"] = 2
    conflict = upload(zhao, changed)
    assert conflict["conflict"] == 1 and conflict["duplicate"] == 2
    cid = conflict["rows"][2]["conflictId"]
    assert upload(zhao, changed)["rows"][2]["conflictId"] == cid
    assert sql("""SELECT COUNT(*) FROM exchange_conflict c JOIN exchange_identity x ON c.identity_id=x.id
                   WHERE c.status='OPEN' AND c.existing_hash=x.content_hash AND c.incoming_hash<>x.content_hash
                   AND JSON_EXTRACT(x.source_snapshot,'$.answers[0].value')=1
                   AND JSON_EXTRACT(c.incoming_content,'$.answers[0].value')=2""") == "1"
    assert staff("/scale-records/" + local[2]) == detail and counts(sql) == stable

    bad = deepcopy(scale)
    bad["answers"][0]["value"] = 3
    invalid = [dict(scale, scaleVersion="9"), dict(scale, ruleVersion="other"), bad,
               dict(scale, answers=scale["answers"][:-1]), dict(scale, answers=scale["answers"] * 2),
               dict(profile, sourcePatientId="unrelated", patient=dict(profile["patient"], phone1="never-echo")),
               dict(scale, sourceRecordId="second-scale"),
               dict(scale, sourceRecordId="orphan", sourceAssessmentId="missing")]
    mixed = upload(zhao, dict(package, records=invalid + [scale]))
    assert mixed["error"] == len(invalid) and mixed["duplicate"] == 1 and "never-echo" not in str(mixed)
    assert [row["rowNo"] for row in mixed["rows"]] == list(range(1, len(invalid) + 2))
    assert mixed["rows"][0]["fieldErrors"][0]["code"] == "UNKNOWN_VERSION"
    assert mixed["rows"][-3]["fieldErrors"][0]["code"] == "DUPLICATE_SCALE"
    assert mixed["rows"][-2]["fieldErrors"][0]["code"] == "MISSING_PARENT"
    assert counts(sql) == stable and sql("SELECT COUNT(*) FROM exchange_conflict") == "1"
    print("Conflict replay: 1 OPEN, original=1 incoming=2; bad rows isolated, orphan claim rolled back")

    single = dict(package, records=[dict(assessment, sourceAssessmentId="race-visit"),
                  dict(scale, sourceAssessmentId="race-visit", sourceRecordId="race", status="DRAFT", answers=[])])
    peer = client(base, "zhao", password)
    with ThreadPoolExecutor(max_workers=2) as executor:
        results = list(executor.map(lambda user: upload(user, single)["rows"], [zhao, peer]))
    for pair in zip(*results):
        assert sorted(r["result"] for r in pair) == ["CREATED", "DUPLICATE"]
        assert pair[0]["localId"] == pair[1]["localId"]
    assert counts(sql) == tuple(a + b for a, b in zip(stable, (0, 1, 1, 0, 0, 0, 2)))
    check_parallel_batches(zhao, peer, sql, package)
    check_row_retry(zhao, sql, package)
    admin("/access-grants/" + source_grant + "/revoke", {})
    assert upload(zhao, raw, 403)["code"] == "IMPORT_SCOPE_DENIED"
    grant(manager_id, "2", "DATA_MANAGER", ["IMPORT"])
    print("Concurrent first import: each row 1 CREATED + 1 DUPLICATE; live revocation passed")
    retry = prepare_patient_conflict(zhao, package)
    return local, raw, detail, counts(sql), password, retry


def verify_restart(base, sql, client, imported):
    local, raw, detail, stable, password, retry = imported
    zhao = client(base, "zhao", password)
    path = "/scale-records/" + local[2]
    assert client(base, "staff").request(path) == detail
    manager_view = zhao.request(path)
    assert manager_view["answers"] == detail["answers"] and manager_view["effectiveActions"] == ["READ"]
    assert not manager_view["editableFieldIds"] and "profileSnapshot" not in manager_view
    assert upload(zhao, raw)["duplicate"] == 3 and counts(sql) == stable
    assert sql("SELECT COUNT(*) FROM exchange_conflict") == "2"
    # Replays compare accepted source snapshots, never the subsequently edited local draft.
    staff = client(base, "staff").request
    local_answer = dict(detail["answers"][0], value=2)
    staff(path + "/answers", dict(expectedRevision=0, changes=[local_answer]), 200, "PATCH")
    assert upload(zhao, raw)["duplicate"] == 3 and counts(sql) == stable
    edited = staff(path)
    assert edited["revision"] == 1 and edited["answers"][0] == local_answer
    relayed = zhao.request("/exchange/export?hospitalId=1&recordId=" + local[2])
    assert relayed["sourceHospital"]["code"] == "B" and relayed["records"] == json.loads(raw)["records"]
    check_patient_retry(zhao, sql, json.loads(raw), retry)
    check_parent_conflict(zhao, sql, json.loads(raw), local[0])
    check_invalid_reassignment(zhao, sql, json.loads(raw), local[0])
    check_blank_profile(zhao, sql, client(base, "wang", password), client(base, "chen", password))
    assert sql("""SELECT COUNT(*) FROM import_batch b WHERE b.expected_rows <>
                  (SELECT COUNT(*) FROM import_row_result r WHERE r.batch_id=b.batch_id)""") == "0"
    print("T-021 restart: draft recovered; replay preserved local edit; re-export used original B snapshots")


def check_parallel_batches(importer, peer, sql, package):
    _, visit, scale = package["records"]
    visits = [dict(visit, sourceAssessmentId=f"parallel-{i}") for i in range(32)]
    assert upload(importer, dict(package, records=visits))["created"] == 32
    stable = counts(sql)
    start = Barrier(2)

    def send(user, offset):
        rows = [dict(scale, sourceAssessmentId=visits[i]["sourceAssessmentId"], sourceRecordId=f"parallel-record-{i}")
                for i in range(offset, offset + 16)]
        start.wait(timeout=10)
        return upload(user, dict(package, packageId=f"parallel-batch-{offset}", records=rows))

    with ThreadPoolExecutor(max_workers=2) as executor:
        results = list(executor.map(send, [importer, peer], [0, 16]))
    for result in results:
        assert result["created"] == len(result["rows"]) == 16, result
        assert sql("SELECT COUNT(*) FROM import_row_result WHERE result='CREATED' AND batch_id='"
                   + result["batchId"] + "'") == "16"
    assert counts(sql) == tuple(a + b for a, b in zip(stable, (0, 0, 32, 0, 0, 0, 32)))
    assert sql("""SELECT COUNT(DISTINCT r.assessment_id) FROM scale_record r
                  JOIN exchange_identity a ON a.local_id=r.assessment_id AND a.record_type='assessment'
                  JOIN exchange_identity s ON s.local_id=r.record_id AND s.record_type='scaleRecord'
                  WHERE a.source_id LIKE 'parallel-%' AND s.source_snapshot->>'$.sourceAssessmentId'=a.source_id""") == "32"
    print("Parallel imports: 2 x 201, 16 CREATED per batch, 32 distinct assessments and records")


def check_row_retry(importer, sql, package):
    _, visit, scale = package["records"]
    transient = dict(visit, sourceAssessmentId="lock-once")
    persistent = dict(visit, sourceAssessmentId="lock-always")
    child = dict(scale, sourceAssessmentId="lock-always", sourceRecordId="lock-child")
    stable = counts(sql)
    # Inject MySQL 1213 after business writes. MEMORY keeps the attempt counts across rollbacks.
    sql("""
        CREATE TABLE retry_count (row_no INT PRIMARY KEY, attempts INT) ENGINE=MEMORY;
        DELIMITER //
        CREATE TRIGGER fail_row BEFORE INSERT ON import_row_result FOR EACH ROW
        BEGIN
            IF NEW.result='CREATED' AND NEW.row_no IN (1,2) THEN
                INSERT INTO retry_count VALUES (NEW.row_no,1) ON DUPLICATE KEY UPDATE attempts=attempts+1;
                IF NEW.row_no=2 OR (SELECT attempts FROM retry_count WHERE row_no=1)=1 THEN
                    SIGNAL SQLSTATE '40001' SET MYSQL_ERRNO=1213, MESSAGE_TEXT='Injected deadlock';
                END IF;
            END IF;
        END//
        DELIMITER ;
    """)
    try:
        rows = upload(importer, dict(package, records=[transient, persistent, child, scale]))["rows"]
        assert sql("SELECT attempts FROM retry_count ORDER BY row_no").splitlines() == ["2", "3"]
    finally:
        sql("DROP TRIGGER fail_row; DROP TABLE retry_count;")
    assert [r["result"] for r in rows] == ["CREATED", "ERROR", "ERROR", "DUPLICATE"], rows
    assert rows[1]["fieldErrors"][0]["code"] == "ROW_LOCK_CONFLICT" and "localId" not in rows[1]
    assert rows[2]["fieldErrors"][0]["code"] == "PARENT_NOT_ACCEPTED"
    assert counts(sql) == tuple(a + b for a, b in zip(stable, (0, 1, 0, 0, 0, 0, 1)))
    assert sql("SELECT local_id FROM exchange_identity WHERE source_id='lock-once'") == rows[0]["localId"]
    print("Row retry: single rollback recovered, persistent lock bounded, dependent blocked, independent row completed")


def prepare_patient_conflict(importer, package):
    profile, visit, scale = package["records"]
    patient = dict(profile, sourcePatientId="retry-patient", patient=dict(profile["patient"], name="Original"))
    visit = dict(visit, sourcePatientId="retry-patient", sourceAssessmentId="retry-visit")
    child = dict(scale, sourceAssessmentId="retry-visit", sourceRecordId="retry-child")
    changed = dict(patient, patient=dict(patient["patient"], name="Different", birthDate="1990-03-03"))
    first = upload(importer, dict(package, records=[patient, visit]))
    assert first["created"] == 2
    blocked = upload(importer, dict(package, records=[changed, visit, child]))
    assert [r["result"] for r in blocked["rows"]] == ["CONFLICT", "ERROR", "ERROR"], blocked
    assert all(r["fieldErrors"][0]["code"] == "PARENT_NOT_ACCEPTED" for r in blocked["rows"][1:])
    return patient, visit, child, changed, first["rows"][0]["localId"], blocked["rows"][0]["conflictId"]


def check_patient_retry(importer, sql, package, retry):
    patient, visit, child, changed, local_patient, conflict = retry

    def send(*rows):
        return upload(importer, dict(package, packageId=secrets.token_hex(8), records=rows))["rows"]

    # A visit with no conflict of its own must not hide its patient's dispute after restart.
    stable = counts(sql)
    unrelated = package["records"][2]
    for batch in [(child,), (changed, child), (child, patient), (patient, changed, child), (child, unrelated)]:
        rows = send(*batch)
        error = rows[batch.index(child)]
        assert error["result"] == "ERROR", rows
        assert error["fieldErrors"][0]["code"] == "PARENT_NOT_ACCEPTED"
        assert error["fieldErrors"][0]["path"] == "/sourcePatientId"
        if changed in batch:
            assert rows[batch.index(changed)]["conflictId"] == conflict
        if unrelated in batch:
            assert rows[-1]["result"] == "DUPLICATE"
    assert counts(sql) == stable
    assert sql("SELECT COUNT(*) FROM exchange_identity WHERE source_id='retry-child'") == "0"
    assert sql("SELECT COUNT(*) FROM scale_record r JOIN exchange_identity x ON r.assessment_id=x.local_id "
               "WHERE x.source_id='retry-visit'") == "0"
    # A matching snapshot confirms the patient only for this batch.
    assert send(patient)[0]["result"] == "DUPLICATE"
    assert send(child)[0]["result"] == "ERROR"
    corrected = send(patient, visit, child)
    assert [r["result"] for r in corrected] == ["DUPLICATE", "DUPLICATE", "CREATED"], corrected
    assert sql("SELECT a.patient_id FROM scale_record r JOIN assessment a USING(assessment_id) "
               "WHERE r.record_id='" + corrected[2]["localId"] + "'") == local_patient
    assert [r["result"] for r in send(patient, child)] == ["DUPLICATE", "DUPLICATE"]
    assert sql("SELECT status FROM exchange_conflict WHERE conflict_id='" + conflict + "'") == "OPEN"
    print("Patient conflict: cross-batch retries blocked after restart; confirmed retry and replay passed")


def check_parent_conflict(importer, sql, package, original_patient):
    profile, visit, scale = package["records"]

    def send(*rows):
        return upload(importer, dict(package, records=rows))["rows"]

    # A visit imported without scales can still receive a first scale later.
    accepted = dict(visit, sourceAssessmentId="prior-visit")
    prior = send(accepted)[0]
    assert prior["result"] == "CREATED"
    other = dict(profile, sourcePatientId="other", patient=dict(profile["patient"], name="Other", localNo="B-Other"))
    reassigned = dict(accepted, sourcePatientId="other")
    child = dict(scale, sourceAssessmentId="prior-visit", sourceRecordId="new-child")
    independent = dict(visit, sourceAssessmentId="independent")
    baseline = counts(sql)
    early = send(child, accepted)
    assert [r["result"] for r in early] == ["ERROR", "DUPLICATE"], early
    assert early[0]["fieldErrors"][0]["code"] == "PARENT_NOT_ACCEPTED"
    rows = send(other, reassigned, child, independent)
    assert [r["result"] for r in rows] == ["CREATED", "CONFLICT", "ERROR", "CREATED"], rows
    assert rows[1]["localId"] == prior["localId"] and rows[0]["localId"] != original_patient
    assert rows[2]["fieldErrors"][0]["code"] == "PARENT_NOT_ACCEPTED"
    assert rows[2]["fieldErrors"][0]["path"] == "/sourceAssessmentId"
    assert sql("SELECT patient_id FROM assessment WHERE assessment_id='" + prior["localId"] + "'") == original_patient
    assert counts(sql) == tuple(a + b for a, b in zip(baseline, (1, 1, 0, 0, 0, 0, 2)))
    # Reordering, replaying or omitting the ambiguous parent cannot attach the child to the old patient.
    for batch in [(reassigned, child), (child, reassigned), (child,), (accepted, reassigned, child)]:
        report = send(*batch)
        error = report[batch.index(child)]
        assert error["result"] == "ERROR" and error["fieldErrors"][0]["code"] == "PARENT_NOT_ACCEPTED"
        for item in report:
            if item["result"] == "CONFLICT":
                assert item["conflictId"] == rows[1]["conflictId"]
    assert sql("SELECT COUNT(*) FROM exchange_identity WHERE source_id='new-child'") == "0"
    assert sql("SELECT COUNT(*) FROM scale_record WHERE assessment_id='" + prior["localId"] + "'") == "0"
    # Failed patient rows also block an existing visit in this package and its new scale.
    invalid = dict(profile, patient=dict(profile["patient"], name=""))
    correct = dict(child, sourceAssessmentId="independent", sourceRecordId="independent-child")
    failed = send(invalid, independent, correct)
    assert [r["result"] for r in failed] == ["ERROR"] * 3
    assert [r["fieldErrors"][0]["path"] for r in failed[1:]] == ["/sourcePatientId", "/sourceAssessmentId"]
    assert send(correct)[0]["result"] == "CREATED"
    retry = send(accepted, child)
    assert [r["result"] for r in retry] == ["DUPLICATE", "CREATED"], retry
    assert sql("SELECT assessment_id FROM scale_record WHERE record_id='" + retry[1]["localId"] + "'") == prior["localId"]
    assert sql("SELECT status FROM exchange_conflict WHERE conflict_id='" + rows[1]["conflictId"] + "'") == "OPEN"
    # A reassignment to a missing patient cannot silently fall back to the previous patient on retry.
    known = dict(visit, sourceAssessmentId="known-visit")
    assert send(known)[0]["result"] == "CREATED"
    missing = dict(known, sourcePatientId="unknown-patient")
    late = dict(scale, sourceAssessmentId="known-visit", sourceRecordId="late-child")
    stable = counts(sql)
    rejected = send(missing, late)
    assert [r["result"] for r in rejected] == ["ERROR", "ERROR"], rejected
    assert rejected[0]["fieldErrors"][0]["code"] == "MISSING_PARENT"
    assert send(missing)[0]["conflictId"] == rejected[0]["conflictId"]
    blocked = send(late)[0]
    assert blocked["result"] == "ERROR" and blocked["fieldErrors"][0]["path"] == "/sourceAssessmentId"
    assert counts(sql) == stable
    assert [r["result"] for r in send(known, late)] == ["DUPLICATE", "CREATED"]
    print("Parent conflict: blocked misattribution, replay and out-of-order children; corrected retry passed")


def check_invalid_reassignment(importer, sql, package, original_patient):
    profile, visit, scale = package["records"]

    def send(*rows):
        return upload(importer, dict(package, packageId=secrets.token_hex(8), records=rows))["rows"]

    accepted = dict(visit, sourceAssessmentId="invalid-time-visit")
    other = dict(profile, sourcePatientId="invalid-time-other", patient=dict(profile["patient"], name="P4"))
    new_patient, new_visit = send(other, accepted)
    assert new_patient["result"] == new_visit["result"] == "CREATED"
    assert new_patient["localId"] != original_patient
    local = new_visit["localId"]
    child = dict(scale, sourceAssessmentId="invalid-time-visit", sourceRecordId="invalid-time-child")
    malformed = dict(accepted, assessedAt="2026-12-25T16:30:00")
    stable = counts(sql)
    # Invalid times alone, unknown visits and malformed IDs cannot create disputes.
    for row in [malformed, dict(malformed, sourceAssessmentId="unknown-visit"),
                dict(malformed, sourcePatientId=" other")]:
        error = send(row)[0]
        assert error["result"] == "ERROR" and "conflictId" not in error
    changed = dict(malformed, sourcePatientId=other["sourcePatientId"])
    rejected, dependent = send(changed, child)
    assert rejected["result"] == dependent["result"] == "ERROR"
    assert rejected["fieldErrors"][0]["path"] == "/assessedAt"
    assert dependent["fieldErrors"][0]["code"] == "PARENT_NOT_ACCEPTED"
    blocked = send(child)[0]
    assert blocked["result"] == "ERROR" and blocked["fieldErrors"][0]["code"] == "PARENT_NOT_ACCEPTED", blocked
    assert blocked["fieldErrors"][0]["path"] == "/sourceAssessmentId"
    assert send(dict(changed, _note="never-store"))[0]["conflictId"] == rejected["conflictId"]
    assert counts(sql) == stable
    assert sql("SELECT COUNT(*) FROM exchange_identity WHERE source_id IN ('invalid-time-child','unknown-visit')") == "0"
    assert sql("SELECT COUNT(*) FROM scale_record WHERE assessment_id='" + local + "'") == "0"
    assert sql("SELECT patient_id FROM assessment WHERE assessment_id='" + local + "'") == original_patient
    dispute = sql("""SELECT c.incoming_content FROM exchange_conflict c JOIN exchange_identity x ON x.id=c.identity_id
                     WHERE x.source_id='invalid-time-visit' AND c.status='OPEN'""")
    assert json.loads(dispute) == {key: changed[key] for key in ("sourceAssessmentId", "sourcePatientId")}
    assert send(accepted)[0]["result"] == "DUPLICATE"
    assert send(child)[0]["result"] == "ERROR"
    corrected = send(accepted, child)
    assert [r["result"] for r in corrected] == ["DUPLICATE", "CREATED"]
    assert sql("SELECT assessment_id FROM scale_record WHERE record_id='" + corrected[1]["localId"] + "'") == local
    print("Invalid reassignment: retained dispute, blocked standalone retries, confirmed same-batch retry")


def check_blank_profile(importer, sql, staff, exporter):
    patient = staff.request("/patients", dict(hospitalId="2", localNo="B-Blank", name="Blank",
                                             gender="", caseSource="   "), 201)["patientId"]
    visit = staff.request(f"/patients/{patient}/assessments", dict(assessedAt="2026-12-26T00:30:00+08:00",
                          scales=[dict(scaleCode="SCD-Q9", scaleVersion="1")]), 201)
    rid = visit["records"][0]["recordId"]
    raw, _ = exporter.exchange("/exchange/export?hospitalId=2&recordId=" + rid, None, {}, 200)
    package = json.loads(raw)
    profile = package["records"][0]["patient"]
    assert profile["gender"] is None and profile["caseSource"] is None, profile
    result = upload(importer, raw)
    assert result["created"] == 3, result
    local = result["rows"][0]["localId"]
    assert sql("SELECT gender IS NULL AND case_source IS NULL FROM patient WHERE id=" + local) == "1"
    stable = counts(sql)
    profile.update(gender=" ", caseSource="")
    assert upload(importer, package)["duplicate"] == 3
    del profile["gender"], profile["caseSource"]
    assert upload(importer, package)["duplicate"] == 3 and counts(sql) == stable
    print("Blank profile: optional strings round-tripped as null; blank and omitted replays matched")
