"""UC-17/18/19. Run via check_t017_mysql.py --exchange in its disposable MySQL instance."""
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
import hashlib
import json
from pathlib import Path
import secrets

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
               dict(profile, patient=dict(profile["patient"], phone1="never-echo")),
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
    admin("/access-grants/" + source_grant + "/revoke", {})
    assert upload(zhao, raw, 403)["code"] == "IMPORT_SCOPE_DENIED"
    grant(manager_id, "2", "DATA_MANAGER", ["IMPORT"])
    print("Concurrent first import: each row 1 CREATED + 1 DUPLICATE; live revocation passed")
    return local, raw, detail, counts(sql), password


def verify_restart(base, sql, client, imported):
    local, raw, detail, stable, password = imported
    zhao = client(base, "zhao", password)
    path = "/scale-records/" + local[2]
    assert client(base, "staff").request(path) == detail
    manager_view = zhao.request(path)
    assert manager_view["answers"] == detail["answers"] and manager_view["effectiveActions"] == ["READ"]
    assert not manager_view["editableFieldIds"] and "profileSnapshot" not in manager_view
    assert upload(zhao, raw)["duplicate"] == 3 and counts(sql) == stable
    assert sql("SELECT COUNT(*) FROM exchange_conflict") == "1"
    # Replays compare accepted source snapshots, never the subsequently edited local draft.
    staff = client(base, "staff").request
    local_answer = dict(detail["answers"][0], value=2)
    staff(path + "/answers", dict(expectedRevision=0, changes=[local_answer]), 200, "PATCH")
    assert upload(zhao, raw)["duplicate"] == 3 and counts(sql) == stable
    edited = staff(path)
    assert edited["revision"] == 1 and edited["answers"][0] == local_answer
    relayed = zhao.request("/exchange/export?hospitalId=1&recordId=" + local[2])
    assert relayed["sourceHospital"]["code"] == "B" and relayed["records"] == json.loads(raw)["records"]
    assert sql("""SELECT COUNT(*) FROM import_batch b WHERE b.expected_rows <>
                  (SELECT COUNT(*) FROM import_row_result r WHERE r.batch_id=b.batch_id)""") == "0"
    print("T-021 restart: draft recovered; replay preserved local edit; re-export used original B snapshots")
