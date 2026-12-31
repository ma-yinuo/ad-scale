"""Run after restart in check_t017_mysql.py --mmse, using its disposable DB and upload directory."""
import hashlib
import uuid
from check_t024_speech import wav_bytes


def evidence_files(directory, sql):
    return sorted(directory.iterdir())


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
    uploads = record + "/attachments/"
    unused = uploads + "unreferenced"

    def link(attachment_id, status, revision=0):
        change = dict(fieldId="mmse.item_30.evidence", occurrenceKey="default",
                      answerState="ANSWERED", value=attachment_id)
        return doctor.request(record + "/answers", dict(expectedRevision=revision, changes=[change]), status, "PATCH")

    reader.upload(draft, image, 403)
    account = sql("SELECT id FROM account WHERE username='doctor'")
    grant = dict(accountId=account, hospitalId="1", role="DOCTOR", actions=["READ", "ASSESS"])
    limited = admin("/access-grants", dict(grant, scaleScope=["mmse.item_30.score"]), 201)["grantId"]
    doctor.request(path, status=403)
    doctor.request(path + "/content", status=403)
    doctor.upload(draft, image, 403)
    doctor.request(unused, status=403)
    # Test limited permission on the owning record separately from a mismatched record ID.
    doctor.request("/scale-records/" + approved + "/attachments/" + attached, {}, 403, "DELETE")
    doctor.request(uploads + attached, {}, 404, "DELETE")
    link(attached, 403)
    admin("/access-grants/" + limited + "/revoke", {})
    full = admin("/access-grants", dict(grant, scaleScope=["MMSE"],
                 actions=["READ", "ASSESS", "SUBMIT", "REVIEW"]), 201)["grantId"]
    doctor.upload(approved, image, 409)
    doctor.request("/scale-records/" + approved + "/attachments/" + attached, {}, 409, "DELETE")
    doctor.request(uploads + attached, {}, 404, "DELETE")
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
        assert evidence_files(directory, sql) == [directory / attached]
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
    assert doctor.request(unused) == [item, doctor.request("/attachments/" + legacy)]
    # A stale list must not allow discarding an ID that was just linked.
    assert link(legacy, 200)["revision"] == 1
    assert doctor.request(uploads + legacy, {}, 409, "DELETE")["code"] == "ATTACHMENT_IN_USE"
    abandoned = str(uuid.uuid4())
    sql("INSERT INTO mmse_evidence (attachment_id,record_id,media_type,byte_count,content,uploaded_by) "
        f"SELECT '{abandoned}',record_id,media_type,byte_count,content,uploaded_by "
        f"FROM mmse_evidence WHERE attachment_id='{legacy}'")
    doctor.request(uploads + abandoned, {}, 204, "DELETE")
    doctor.request("/attachments/" + abandoned + "/content", status=404)
    assert doctor.raw("/attachments/" + legacy + "/content", None, {}, 200) == image

    pending = [doctor.upload(draft, image, 201) for _ in range(6)]
    conflict = pending[0]["attachmentId"]
    assert link(conflict, 409)["code"] == "REVISION_CONFLICT"
    doctor.upload(draft, image, 422)
    assert len(evidence_files(directory, sql)) == 8
    # Rediscover unlinked uploads even if an upload response was lost.
    assert doctor.request(unused) == [item, *pending]
    reader.request(unused, status=403)
    reader.request(uploads + conflict, {}, 403, "DELETE")
    doctor.request(uploads + conflict, status=403, method="DELETE")
    doctor.request(uploads + conflict, {}, 204, "DELETE")
    assert not (directory / conflict).exists()
    doctor.request(uploads + conflict, {}, 404, "DELETE")
    doctor.request("/attachments/" + conflict, status=404)
    link(conflict, 422, 1)
    replacement = doctor.upload(draft, image, 201)["attachmentId"]
    doctor.upload(draft, image, 422)
    assert link(replacement, 200, 1)["revision"] == 2
    # The image quota is full. Audio still uploads, but cannot replace a drawing.
    field = next(f for f in doctor.request(record + "/configuration")["fields"]
                 if f["fieldId"] == "mmse.item_30.evidence")
    assert field["attachmentKind"] == "IMAGE"
    voice = doctor.upload(draft, wav_bytes(), 201, mime="audio/wav", filename="voice.wav")
    voice_id = voice["attachmentId"]

    def rejected(response):
        assert response["code"] == "VALIDATION_FAILED"
        error, = response["fieldErrors"]
        assert error["fieldId"] == field["fieldId"] and error["occurrenceKey"] == "default"
        assert "PNG" in error["message"]

    before = doctor.request(record)
    rejected(link(voice_id, 422, 2))
    assert doctor.request(record) == before
    assert voice in doctor.request(unused)
    # The legacy attachment now appears only in the draft change history.
    assert doctor.request(uploads + legacy, {}, 409, "DELETE")["code"] == "ATTACHMENT_IN_USE"
    scores = [dict(fieldId=f"mmse.item_{i:02}.score", occurrenceKey="default",
                   answerState="ANSWERED", value=0) for i in range(1, 31)]
    doctor.request(record + "/answers", dict(expectedRevision=2, scoreChanges=scores), 200, "PATCH")
    # Simulate old invalid data in the disposable DB, then restore the valid image reference.
    def swap_reference(table, column, old_id, new_id):
        sql(f"UPDATE {table} SET {column}=REPLACE(CAST({column} AS CHAR),'{old_id}','{new_id}') "
            f"WHERE record_id='{draft}'")

    swap_reference("scale_record", "draft", replacement, voice_id)
    rejected(doctor.request(record + "/submissions", dict(expectedRevision=3), 422))
    assert doctor.request(record)["revision"] == 3
    assert sql(f"SELECT COUNT(*) FROM scale_submission WHERE record_id='{draft}'") == "0"
    swap_reference("scale_record", "draft", voice_id, replacement)
    submission = doctor.request(record + "/submissions", dict(expectedRevision=3), 201)
    snapshot = record + "/submissions/" + submission["submissionId"]
    swap_reference("scale_submission", "snapshot", replacement, voice_id)
    rejected(doctor.request(snapshot + "/review", dict(expectedRevision=4, decision="APPROVE"), 422))
    assert doctor.request(record)["revision"] == 4
    assert sql(f"SELECT COUNT(*) FROM scale_response WHERE response_id='{draft}'") == "0"
    swap_reference("scale_submission", "snapshot", voice_id, replacement)
    spare = pending[1]["attachmentId"]
    doctor.request(uploads + spare, {}, 409, "DELETE")
    doctor.request(snapshot + "/review", dict(expectedRevision=4, decision="RETURN", reason="Retry"), 201)
    doctor.request(uploads + voice_id, {}, 204, "DELETE")
    assert link(item["attachmentId"], 200, 5)["revision"] == 6
    revised = doctor.request(record + "/submissions", dict(expectedRevision=6), 201)
    doctor.request(record + "/submissions/" + revised["submissionId"] + "/review",
                   dict(expectedRevision=7, decision="RETURN", reason="Replace image"), 201)
    assert doctor.request(unused) == pending[1:]
    assert doctor.request(uploads + replacement, {}, 409, "DELETE")["code"] == "ATTACHMENT_IN_USE"
    doctor.upload(draft, image, 422)
    doctor.request(uploads + spare, {}, 204, "DELETE")
    retry = doctor.upload(draft, image, 201)["attachmentId"]
    assert link(retry, 200, 8)["revision"] == 9
    original = doctor.request(snapshot)["answers"]
    assert next(a for a in original if a["fieldId"] == "mmse.item_30.evidence")["value"] == replacement
    assert doctor.raw("/attachments/" + replacement + "/content", None, {}, 200) == image
    admin("/access-grants/" + full + "/revoke", {})
    doctor.request(unused, status=404)
    doctor.request(uploads + pending[2]["attachmentId"], {}, 404, "DELETE")
    doctor.request(content, status=404)
    doctor.request("/attachments/" + legacy, status=404)
    doctor.upload(draft, image, 404)
    print("T-024: files, restart, access, rollback, integrity, legacy, quota recovery and snapshots passed")
