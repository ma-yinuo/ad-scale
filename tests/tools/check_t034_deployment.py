"""Exercise a same-origin JAR and restore it on a second disposable MySQL 8.4 instance."""
from hashlib import sha256
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import urllib.error
import urllib.request
from zipfile import ZipFile

from check_t017_mysql import BACKEND, Client, application, disposable_mysql, fake_evidence_png


ROOT = BACKEND.parent
DEPLOY = ROOT / "deploy"
JAR = DEPLOY / "target/ad-scale-0.1.0-SNAPSHOT.jar"
COUNTS = """SELECT (SELECT COUNT(*) FROM patient), (SELECT COUNT(*) FROM assessment),
            (SELECT COUNT(*) FROM scale_record), (SELECT COUNT(*) FROM attachment)"""


def check_web(base):
    origin = base.removesuffix("/api")
    http = urllib.request.build_opener(urllib.request.ProxyHandler({}))

    def get(path, headers=None, status=200):
        try:
            response = http.open(urllib.request.Request(origin + path, headers=headers or {}), timeout=10)
        except urllib.error.HTTPError as error:
            response = error
        with response:
            assert response.status == status, (path, response.status)
            return response.read()

    index = get("/")
    assert b'<div id="app">' in index
    for path in ("/login", "/patients/1/scales/rec-01", "/exchange", "/care/1/follow-up"):
        assert get(path) == index
    assets = re.findall(r'"(/assets/[^"]+)"', index.decode())
    assert {Path(asset).suffix for asset in assets} >= {".js", ".css"}
    for asset in assets:
        assert get(asset) == (ROOT / "frontend/dist" / asset[1:]).read_bytes()
    for page in ("mmse-form-patient", "adas-review"):
        assert b"platform-chrome.js" in get(f"/mmse-prototype/{page}.html")
    assert get("/mmse-prototype/assets/cards/bnt.card_02.jpg").startswith(b"\xff\xd8")
    video = get("/mmse-prototype/assets/sample-video-25.mp4", {"Range": "bytes=0-15"}, 206)
    assert len(video) == 16 and b"ftyp" in video
    for path in ("/api/patients", "/api/attachments/id/content", "/uploads/id", "/api/unknown"):
        assert b"AUTH_REQUIRED" in get(path, status=401)
    print("Same origin: SPA, JS/CSS, prototype pages, card, video range and anonymous denials OK")


def save(client):
    patient = client.request("/patients", dict(hospitalId="1", localNo="T034-001", name="虚构患者甲",
                             gender="1", birthDate="1958-01-02", caseSource="2"), 201)
    history = f"/patients/{patient['patientId']}/assessments"
    visit = client.request(history, dict(assessedAt="2026-12-31T08:00:00+08:00",
                           scales=[dict(scaleCode="MMSE", scaleVersion="2")]), 201)
    rid = visit["records"][0]["recordId"]
    aid = client.upload(rid, fake_evidence_png(), 201)["attachmentId"]
    change = dict(fieldId="mmse.item_30.evidence", occurrenceKey="default", answerState="ANSWERED", value=aid)
    score = dict(fieldId="mmse.item_01.score", occurrenceKey="default", answerState="ANSWERED", value=0)
    client.request(f"/scale-records/{rid}/answers", dict(expectedRevision=0, changes=[change],
                   scoreChanges=[score]), method="PATCH")
    return history, rid, aid


def read_back(client, history, rid, aid):
    records = client.request(history)
    assert records["total"] == 1 and records["items"][0]["records"][0]["recordId"] == rid
    record = client.request(f"/scale-records/{rid}")
    assert record["scaleVersion"] == "2" and record["revision"] == 1
    assert any(a["fieldId"] == "mmse.item_30.evidence" and a["value"] == aid for a in record["answers"])
    assert any(s["fieldId"] == "mmse.item_01.score" and s["value"] == 0 for s in record["scores"])
    config = client.request(f"/scale-records/{rid}/configuration")
    content = client.raw(f"/attachments/{aid}/content", None, {}, 200)
    assert content == fake_evidence_png()
    return records, record, config


def run(work):
    source, backup, restored = (work / name for name in ("source", "backup", "restored"))
    for directory in (source, backup, restored):
        directory.mkdir()
    scales = sorted((ROOT / "resources/scales").glob("*.json"))
    with ZipFile(JAR) as archive:
        prefix = "BOOT-INF/classes/scales/"
        assert {p for p in archive.namelist() if p.startswith(prefix) and p.endswith(".json")} == {
            prefix + file.name for file in scales}
        for file in scales:
            assert archive.read(prefix + file.name) == file.read_bytes()
    print(f"{len(scales)} scale definitions, JAR SHA-256 {sha256(JAR.read_bytes()).hexdigest()}", flush=True)

    with disposable_mysql(source) as (port, password, sql):
        for migration in sorted((BACKEND / "db/migrations").glob("*.sql")):
            sql(migration.read_text(encoding="utf-8"))
            print("Applied", migration.name, sha256(migration.read_bytes()).hexdigest())
        sql((BACKEND / "db/seeds/t034-demo.sql").read_text(encoding="utf-8"))
        with application(source, port, password, jar=JAR) as base:
            check_web(base)
            doctor = Client(base, "t034-doctor")
            ids = save(doctor)
            before = read_back(doctor, *ids)
        # Stop writes before taking the database and file snapshots together.
        counts = sql(COUNTS)
        assert counts == "1\t1\t1\t1", counts
        subprocess.run(["mysqldump", "--no-defaults", "-h127.0.0.1", f"-P{port}", "-uroot",
                        "--single-transaction", "--hex-blob", "--no-tablespaces", "--set-gtid-purged=OFF",
                        "--skip-add-drop-table", "--default-character-set=utf8mb4",
                        f"--result-file={backup / 'data.sql'}", "ad_scale_test"],
                       check=True, env=dict(os.environ, MYSQL_PWD=password), timeout=60)
        shutil.copytree(source / "private evidence", backup / "uploads")
        shutil.copyfile(JAR, backup / JAR.name)

    with disposable_mysql(restored) as (port, password, sql):
        assert sql("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()") == "0"
        sql((backup / "data.sql").read_text(encoding="utf-8"))
        assert sql(COUNTS) == counts
        shutil.copytree(backup / "uploads", restored / "private evidence")
        jar = restored / JAR.name
        shutil.copyfile(backup / JAR.name, jar)
        assert jar.read_bytes() == JAR.read_bytes()
        with application(restored, port, password, jar=jar) as base:
            check_web(base)
            assert read_back(Client(base, "t034-doctor"), *ids) == before
        print("Restored patient/assessment/record/attachment:", counts,
              sql("SELECT scale_code, scale_version, rule_version, revision FROM scale_record"))
        print("T-034 same-origin deployment and isolated restore passed")


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run without -O to enable assertions")
    runtime = DEPLOY / "runtime"
    runtime.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=runtime) as directory:
        run(Path(directory))
