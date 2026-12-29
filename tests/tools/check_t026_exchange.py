"""T-026. Called after T-021 restart in the disposable MySQL runner."""
import csv
import io
import json
import zipfile
from copy import deepcopy
from check_t021_exchange import FIXTURE, upload


def exercise_batch(base, sql, client, password):
    manager = client(base, "zhao", password)
    admin = client(base, "admin").request
    reviewer = admin("/admin/accounts", dict(username="t026doctor", displayName="T026", password=password), 201)
    admin("/access-grants", dict(accountId=reviewer["accountId"], hospitalId="1", role="DOCTOR",
                                 actions=["READ", "EDIT", "SUBMIT", "REVIEW"]), 201)
    doctor = client(base, "t026doctor", password).request
    account = sql("SELECT id FROM account WHERE username='zhao'")
    sql("INSERT INTO hospital(code,name) VALUES ('HOSP-A','Test A'),('HOSP-B','Test B')")
    for hospital in sql("SELECT id FROM hospital WHERE code IN ('HOSP-A','HOSP-B')").splitlines():
        admin("/access-grants", dict(accountId=account, hospitalId=hospital, role="DATA_MANAGER",
                                     actions=["IMPORT"]), 201)

    def fixture(number):
        return json.loads(next(FIXTURE.parent.glob(number + "-*.json")).read_text(encoding="utf-8"))

    first, second, mixed = map(fixture, ["01", "02", "03"])
    a = upload(manager, first)
    assert a["created"] == 6, a
    b = upload(manager, second)
    assert b["created"] == 3 and b["rows"][0]["warning"] == "POSSIBLE_SAME_PERSON", b
    assert a["rows"][0]["localId"] != b["rows"][0]["localId"]
    assert upload(manager, first)["duplicate"] == 6
    rows = upload(manager, mixed)["rows"]
    assert [r["result"] for r in rows] == ["DUPLICATE", "CONFLICT", "ERROR", "ERROR", "DUPLICATE"], rows
    assert rows[2]["fieldErrors"][0]["fieldId"] == "labs.g1"
    assert rows[3]["fieldErrors"][0]["code"] == "MISSING_SOURCE_ID"
    print("T-026: fixtures 01-03, two independent patients, replay and bad-row locations passed")

    listing = "/exchange/conflicts"
    doctor(listing, status=403)
    cid = rows[1]["conflictId"]
    item = next(c for c in manager.request(listing + "?status=OPEN")["items"] if c["conflictId"] == cid)
    assert item["revision"] == 0 and item["existingContent"] != item["incomingContent"]

    def resolve(key, decision="ACCEPT_INCOMING", status=200, revision=0, reason="verified"):
        return manager.request(listing + "/" + key + "/resolution",
                               dict(decision=decision, reason=reason, expectedRevision=revision), status)

    assert resolve(cid, status=409, revision=1)["code"] == "REVISION_CONFLICT"
    assert resolve(cid, status=422, reason=" ")["fieldErrors"][0]["path"] == "/reason"
    assert resolve(cid)["revision"] == 1
    assert resolve(cid, status=409)["code"] == "STATE_CONFLICT"
    assert upload(manager, dict(mixed, records=mixed["records"][1:2]))["duplicate"] == 1
    closed = next(c for c in manager.request(listing + "?status=RESOLVED")["items"] if c["conflictId"] == cid)
    assert closed["existingContent"] == item["existingContent"] and closed["resolvedBy"] == account
    assert closed["reason"] == "verified" and closed["revision"] == 1
    local = item["localId"]
    path = "/scale-records/" + local
    assert next(e for e in doctor(path)["answers"] if e["fieldId"] == "history.b2_1")["value"] == 10
    assert sql(f"SELECT COUNT(*) FROM scale_record_change WHERE record_id='{local}' AND operation='SAVE'") == "1"
    incoming = dict(mixed["records"][1], status="RETURNED", answers=[])
    package = dict(first, records=[incoming])
    cid = upload(manager, package)["rows"][0]["conflictId"]
    assert resolve(cid, revision=1)["sourceStatus"] == "RETURNED"
    assert upload(manager, package)["duplicate"] == 1
    fields = {r["fieldId"]: r for r in doctor(path)["answers"]}
    assert fields["history.b2"]["answerState"] == "UNANSWERED"
    assert fields["history.b2_1"]["answerState"] == "NOT_APPLICABLE"
    assert manager.request("/exchange/export?recordId=" + local)["records"][2]["status"] == "RETURNED"

    patient, visit = deepcopy(first["records"][:2])
    patient["patient"]["name"] = "Other"
    visit["assessedAt"] = "2026-01-01T10:00:00Z"
    for row in (patient, visit):
        cid = upload(manager, dict(first, records=[row]))["rows"][0]["conflictId"]
        assert resolve(cid, status=422)["fieldErrors"][0]["path"] == "/decision"
        assert resolve(cid, "KEEP_EXISTING")["status"] == "RESOLVED"
    print("UC-32: both snapshots retained, revision checked, omitted answers replaced, parent decisions passed")

    labs = deepcopy(first["records"][-1])
    bad = dict(labs, sourceRecordId="bad-version", ruleVersion="no-such-rule")
    good = dict(visit, sourceAssessmentId="new-visit")
    report = upload(manager, dict(first, records=[bad, good]))
    assert report["created"] == report["error"] == 1
    assert report["rows"][0]["fieldErrors"][0]["code"] == "UNKNOWN_VERSION"
    assert sql("SELECT COUNT(*) FROM exchange_identity WHERE source_id='bad-version'") == "0"
    labs["answers"][0]["value"] = 1
    cid = upload(manager, dict(first, records=[labs]))["rows"][0]["conflictId"]
    path = "/scale-records/" + a["rows"][-1]["localId"]
    sub = doctor(path + "/submissions", dict(expectedRevision=0), 201)["submissionId"]
    assert resolve(cid, status=409, revision=1)["code"] == "STATE_CONFLICT"
    doctor(path + "/submissions/" + sub + "/review", dict(expectedRevision=1, decision="APPROVE"), 201)
    before = doctor(path)
    assert resolve(cid, status=409, revision=2)["code"] == "STATE_CONFLICT"
    assert doctor(path) == before
    print("UC-27/30: pending/approved protected and unknown rule isolated")

    url = "/exchange/export?hospitalId=1&scaleCode=MEDICAL-HISTORY&status=DRAFT"
    data, headers = manager.exchange(url + "&format=csv", None, {}, 200)
    assert "text/csv" in headers["Content-Type"]
    table = list(csv.DictReader(io.StringIO(data.decode("utf-8-sig"))))
    line = next(r for r in table if r["recordId"] == local)
    assert line["sourceStatus"] == "RETURNED" and line["history.b2_1.answerState"] == "NOT_APPLICABLE"
    assert line["status"] == "DRAFT" and line["sourceHospitalCode"] == "HOSP-A"
    # T-017 intentionally creates dem-1 with a synthetic rule to test family visibility.
    export = "/exchange/export?hospitalId=1"
    assert manager.request(export, status=409)["code"] == "CONFIGURATION_UNAVAILABLE"
    sql("UPDATE scale_record SET rule_version='ad-course-main-records-v1' WHERE record_id='dem-1'")
    try:
        data, headers = manager.exchange(export, None, {}, 200)
    finally:
        sql("UPDATE scale_record SET rule_version='fixture' WHERE record_id='dem-1'")
    assert "application/zip" in headers["Content-Type"]
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        parts = [json.loads(archive.read(name)) for name in archive.namelist()]
    assert {"HOSP-A", "HOSP-B", "A", "B"} <= {p["sourceHospital"]["code"] for p in parts}
    for part in parts:
        assert 0 < len(part["records"]) <= 100
        assert "cover.id_card" not in str(part) and "demographics.wechat" not in str(part)
        if part["sourceHospital"]["code"] in ("HOSP-A", "HOSP-B"):
            assert upload(manager, part)["duplicate"] == len(part["records"])
    print("T-026: authorized CSV and independent JSON packages round-tripped")
