"""Run after restart in check_t017_mysql.py --mmse, using its disposable DB and upload directory."""
import hashlib
import uuid


def exercise_attachments(base, sql, client, directory, image):
    admin = client(base, "admin").request
    reader = client(base, "staff")
    doctor = client(base, "doctor")
    attached, approved, digest, name = sql(
        "SELECT attachment_id, record_id, sha256, original_name FROM attachment").split("\t")
    assert digest == hashlib.sha256(image).hexdigest() and name == "evidence.png"
    assert sql("SELECT COUNT(*) FROM mmse_evidence") == "0"
    assert (directory / attached).read_bytes() == image
    path = "/attachments/" + attached
    assert reader.request(path) == dict(attachmentId=attached, recordId=approved,
                                        byteCount=len(image), mediaType="image/png")
    body, headers = reader.exchange(path + "/content", None, {}, 200)
    assert body == image and headers["Content-Type"] == "image/png"
    assert "no-store" in headers["Cache-Control"] and headers["X-Content-Type-Options"] == "nosniff"
    assert attached + ".png" in headers["Content-Disposition"]
    doctor.request(path, status=404)  # previous grant revoked before restart
    draft = sql("SELECT record_id FROM scale_record WHERE scale_code='MMSE' AND scale_version='2' AND status='DRAFT'")
    record = "/scale-records/" + draft

    def link(attachment_id, status):
        change = dict(fieldId="mmse.item_30.evidence", occurrenceKey="default",
                      answerState="ANSWERED", value=attachment_id)
        return doctor.request(record + "/answers", dict(expectedRevision=0, changes=[change]), status, "PATCH")

    reader.upload(draft, image, 403)
    account = sql("SELECT id FROM account WHERE username='doctor'")
    grant = dict(accountId=account, hospitalId="1", role="DOCTOR", actions=["READ", "ASSESS"])
    limited = admin("/access-grants", dict(grant, scaleScope=["mmse.item_30.score"]), 201)["grantId"]
    doctor.request(path, status=403)
    doctor.request(path + "/content", status=403)
    doctor.upload(draft, image, 403)
    link(attached, 403)
    admin("/access-grants/" + limited + "/revoke", {})
    full = admin("/access-grants", dict(grant, scaleScope=["MMSE"]), 201)["grantId"]
    doctor.upload(approved, image, 409)
    old = sql("SELECT record_id FROM scale_record WHERE scale_code='MMSE' AND scale_version='1' LIMIT 1")
    doctor.upload(old, image, 404)
    assert doctor.upload(draft, image, 403, csrf=False)["code"] == "CSRF_INVALID"
    doctor.upload(draft, image, 422, mime="image/jpeg")
    doctor.upload(draft, image[:-12], 422)
    doctor.upload(draft, b"", 422)
    assert doctor.upload(draft, image + bytes(1048576), 413)["code"] == "UPLOAD_TOO_LARGE"
    # Force the metadata insert to fail after the file has been written.
    sql(f"ALTER TABLE attachment ADD CONSTRAINT fail_t024 CHECK (attachment_id = '{attached}')")
    try:
        doctor.upload(draft, image, 500)
        assert list(directory.iterdir()) == [directory / attached]
    finally:
        sql("ALTER TABLE attachment DROP CHECK fail_t024")

    item = doctor.upload(draft, image, 201)
    file = directory / item["attachmentId"]
    content = "/attachments/" + item["attachmentId"] + "/content"
    file.unlink()
    assert doctor.request(content, status=503)["code"] == "ATTACHMENT_UNAVAILABLE"
    file.write_bytes(bytes(len(image)))
    assert doctor.request(content, status=503)["code"] == "ATTACHMENT_UNAVAILABLE"
    link(item["attachmentId"], 503)
    assert doctor.request(record)["revision"] == 0
    file.write_bytes(image)
    assert doctor.raw(content, None, {}, 200) == image
    # Legacy 003 rows remain readable, linkable and part of the same quota.
    legacy = str(uuid.uuid4())
    sql("INSERT INTO mmse_evidence (attachment_id,record_id,media_type,byte_count,content,uploaded_by) "
        f"VALUES ('{legacy}','{draft}','image/png',{len(image)},UNHEX('{image.hex()}'),'fixture')")
    assert doctor.raw("/attachments/" + legacy + "/content", None, {}, 200) == image
    assert link(legacy, 200)["revision"] == 1
    for _ in range(6):
        doctor.upload(draft, image, 201)
    doctor.upload(draft, image, 422)
    assert len(list(directory.iterdir())) == 8
    admin("/access-grants/" + full + "/revoke", {})
    doctor.request(content, status=404)
    doctor.request("/attachments/" + legacy, status=404)
    doctor.upload(draft, image, 404)
    print("T-024: files, restart, metadata, access, rollback, integrity, legacy and quota passed")
