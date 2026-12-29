"""UC-26. Run with check_t017_mysql.py --reports on its disposable MySQL instance."""
import json
from pathlib import Path

RECORDS = "/reports/records?"
STATS = "/reports/stats?"
DAY = "from=2026-06-16&to=2026-06-16"


def exercise_reports(base, sql, client, imported):
    admin = client(base, "admin").request

    def grant(account, hospital, actions, role="STAFF", **scope):
        return admin("/access-grants", dict(accountId=account, hospitalId=hospital, role=role,
                                            actions=actions, **scope), 201)["grantId"]

    staff = client(base, "staff").request
    other = client(base, "other").request
    manager = client(base, "manager").request
    family = client(base, "family").request
    grant("3", "1", ["READ"], "FAMILY", patientId="1", scaleScope=["DEMOGRAPHICS"])
    for endpoint in (RECORDS, STATS):
        family(endpoint, status=403)
        admin(endpoint, status=403)
        staff(endpoint, status=403)
    # READ and STAT on distinct grants must not combine.
    grant("2", "1", ["STAT"])
    staff(STATS, status=403)
    grant("2", "1", ["READ", "QUERY", "SUBMIT"])
    staff(STATS, status=403)
    grant("2", "1", ["READ", "STAT"])
    grant("6", "1", ["READ", "QUERY", "STAT"], "DATA_MANAGER")
    second = grant("6", "2", ["READ", "QUERY", "STAT"], "DATA_MANAGER")
    patient_b = sql("SELECT id FROM patient WHERE hospital_id=2 AND local_no='P1'")
    for endpoint in (RECORDS, STATS):
        # T-017 granted access to B's FAQ but no QUERY or STAT there.
        for query in ("hospitalId=2", "patientId=" + patient_b):
            assert staff(endpoint + query, status=403)["code"] == "FORBIDDEN"
        for query in ("hospitalId=999", "hospitalId=2&patientId=1", "hospitalId=2&scaleCode=MMSE"):
            assert staff(endpoint + query, status=404)["code"] == "NOT_FOUND"

    def create(request, hospital, at, codes):
        patient = request("/patients", dict(hospitalId=hospital, localNo="T025", name="Demo25",
                                            birthDate="1958-01-02", gender="1", caseSource="2"), 201)["patientId"]
        created = request(f"/patients/{patient}/assessments", dict(assessedAt=at, scales=[
            dict(scaleCode=code, scaleVersion="1") for code in codes]), 201)
        return patient, {row["scaleCode"]: row["recordId"] for row in created["records"]}

    patient, ids = create(staff, "1", "2026-06-15T16:00:00Z", ["MEDICAL-HISTORY", "SCD-Q9"])
    outside, other_ids = create(other, "2", "2026-06-16T23:59:59.999+08:00", ["SCD-Q9"])
    history = "/scale-records/" + ids["MEDICAL-HISTORY"]
    scd = "/scale-records/" + ids["SCD-Q9"]
    sample = Path(__file__).resolve().parents[1] / "fixtures/exchange/04-hospital-B-scd-q9.json"
    answers = json.loads(sample.read_text(encoding="utf-8"))["records"][2]["answers"]
    staff(scd + "/answers", dict(expectedRevision=0, changes=answers), 200, "PATCH")
    sid = staff(scd + "/submissions", dict(expectedRevision=1), 201)["submissionId"]

    def entry(field, value):
        return dict(fieldId=field, occurrenceKey="default", answerState="ANSWERED", value=value)

    staff(history + "/answers", dict(expectedRevision=0, changes=[
        entry("history.b2", 1), entry("history.b2_1", 0)]), 200, "PATCH")

    def groups(stats):
        rows = stats["missingGroups"]
        result = {row["fieldId"]: row for row in rows}
        assert len(rows) == len(result) and list(result) == sorted(result)
        for row in rows:
            assert row["applicableCount"] == sum(row[k] for k in (
                "answered", "unanswered", "notChecked", "unableToComplete")) > 0
        return result

    first = staff(RECORDS + DAY + "&size=1")
    second_page = staff(RECORDS + DAY + "&page=2&size=1")
    assert first["total"] == second_page["total"] == 2
    assert [page["items"][0]["recordId"] for page in (first, second_page)] == sorted(ids.values())
    assert staff(RECORDS + DAY + "&page=3&size=1")["items"] == []
    stats = staff(STATS + DAY)
    assert (stats["recordCount"], stats["submittedCount"], stats["submittedRate"]) == (2, 1, 0.5)
    assert groups(stats)["history.b2_1"]["answered"] == groups(stats)["history.b12"]["unanswered"] == 1
    both = manager(RECORDS + DAY)
    assert both["total"] == 3 and both["items"][0]["recordId"] == other_ids["SCD-Q9"]
    assert {row["patientId"] for row in both["items"]} == {patient, outside}
    combined = manager(STATS + DAY)
    assert (combined["recordCount"], combined["submittedCount"], combined["submittedRate"]) == (3, 1, 1/3)
    item = groups(combined)["scdq9.item_01.answer"]
    assert item["unanswered"] == item["answered"] == 1
    query = DAY + f"&patientId={patient}&hospitalId=1&scaleCode=SCD-Q9&status=PENDING_REVIEW"
    page = manager(RECORDS + query)
    assert page["total"] == manager(STATS + query)["submittedRate"] == 1
    row = page["items"][0]
    assert row["recordId"] == ids["SCD-Q9"] and row["submittedAt"] and row["revision"] == 2
    assert row["origin"] == "LOCAL" and row["sourceStatus"] is None and "draft" not in row
    assert staff("/scale-records/" + row["recordId"])["status"] == row["status"]
    staff(history + "/answers", dict(expectedRevision=1, changes=[entry("history.b2", 2)]), 200, "PATCH")
    assert "history.b2_1" not in groups(staff(STATS + DAY))
    admin("/access-grants/" + second + "/revoke", {})
    assert manager(STATS + DAY) == staff(STATS + DAY)
    assert manager(RECORDS + DAY)["total"] == 2
    manager(STATS + "hospitalId=2", status=404)
    grant("6", "1", ["READ", "REVIEW"], "DOCTOR")
    manager(scd + "/submissions/" + sid + "/review", dict(expectedRevision=2, decision="RETURN",
                                                          reason="T025"), 201)
    assert staff(RECORDS + DAY + "&status=RETURNED")["items"][0]["submittedAt"] == row["submittedAt"]
    assert staff(STATS + DAY)["submittedRate"] == 0
    print("UC-26: A 1/2, A+B 1/3, revoked B, returned 0/2; pagination and applicability passed")

    scoped = grant("5", "1", ["READ", "QUERY", "STAT"], scaleScope=["SCD-Q9"])
    assert other(RECORDS + DAY)["total"] == other(STATS + DAY)["recordCount"] == 1
    assert all(key.startswith("scdq9.") for key in groups(other(STATS + DAY)))
    other(STATS + DAY + "&hospitalId=1&scaleCode=MEDICAL-HISTORY", status=404)
    admin("/access-grants/" + scoped + "/revoke", {})
    other(STATS + DAY, status=403)
    adas_grant = grant("5", "1", ["READ", "QUERY", "STAT"], scaleScope=["ADAS-Cog"])
    adas = "patientId=1&scaleCode=ADAS-Cog&status=APPROVED"
    assert other(RECORDS + adas)["total"] == 1
    assert groups(other(STATS + adas))["adas.word_recall.trial_errors"]["answered"] == 3
    other(STATS + "hospitalId=1&scaleCode=ADAS-COG", status=404)
    admin("/access-grants/" + adas_grant + "/revoke", {})
    hamd = groups(staff(STATS + "patientId=1&scaleCode=HAMD&status=APPROVED"))
    assert hamd["hamd.item_01.rating"]["answered"] == hamd["hamd.total_score"]["answered"] == 2
    demo = groups(staff(STATS + "scaleCode=DEMOGRAPHICS&from=2026-01-12"))
    assert "demographics.a1" in demo
    assert demo.keys().isdisjoint({"demographics.wechat", "demographics.phone_1", "demographics.phone_2"})
    imported_query = f"patientId={imported[0]}&status=DRAFT"
    imported_row = staff(RECORDS + imported_query)["items"][0]
    assert imported_row["sourceStatus"] == "APPROVED" and imported_row["origin"] == "IMPORT"
    assert imported_row["submittedAt"] is None and staff(STATS + imported_query)["submittedCount"] == 0
    mmse = "patientId=1&scaleCode=MMSE&status=APPROVED"
    scores = groups(staff(STATS + mmse))
    assert scores["mmse.item_01.score"]["answered"] == 2
    assert scores["mmse.item_02.score"]["unableToComplete"] == 1
    assert scores["mmse.item_30.evidence"]["applicableCount"] == 1
    assert "mmse.item_30.evidence" not in groups(manager(STATS + mmse))
    faq = groups(manager(STATS + "patientId=1&scaleCode=FAQ&status=APPROVED"))
    assert faq["faq.item_01.answer"]["answered"] == faq["faq.item_02.answer"]["answered"] == 2
    # T-017 inserted dem-1 with an intentionally unavailable rule version.
    assert staff(STATS + "patientId=1&scaleCode=DEMOGRAPHICS&to=2026-01-02", status=409)[
        "code"] == "CONFIGURATION_UNAVAILABLE"
    empty = "from=2025-01-01&to=2025-01-01"
    assert staff(STATS + empty) == dict(recordCount=0, submittedCount=0, submittedRate=None, missingGroups=[])
    assert staff(RECORDS + empty) == dict(total=0, items=[], page=1, size=20)
    for endpoint, query in [(STATS, "page=1"), (STATS, "size="), (RECORDS, "page=0"),
                            (RECORDS, "size=101"), (STATS, "status=INVALID"), (RECORDS, "patientId=01"),
                            (STATS, "from=2026-02-29"), (RECORDS, "from=2026-02-01&to=2026-01-01"),
                            (STATS, "hospitalId=1&hospitalId=2")]:
        error = staff(endpoint + query, status=400)
        assert error["code"] == "INVALID_REQUEST" and error["fieldErrors"][0]["path"] in query
    print("T-025: authorization, imported status, MMSE versions, zero, active NA and empty ranges passed")
