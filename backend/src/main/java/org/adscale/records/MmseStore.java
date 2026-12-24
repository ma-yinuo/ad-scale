package org.adscale.records;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.json.JsonMapper;

import org.adscale.assessments.AssessmentDates;
import org.adscale.assessments.MmseAccess.Scope;
import org.adscale.records.MmseFields.Entry;

@Repository
class MmseStore {
    private final JdbcTemplate db;
    private final JsonMapper json;

    MmseStore(JdbcTemplate db, JsonMapper json) {
        this.db = db;
        this.json = json;
    }

    record Record(String id, String patientId, String hospitalCode, String publicPatientId,
                  LocalDate assessmentDate, String status, long revision, List<Entry> draft) {}

    record Submission(String id, long sourceRevision, List<Entry> snapshot, String reviewId,
                      String decision, String reason, String submittedBy, String reviewedBy,
                      String submittedAt, String reviewedAt) {}

    void create(String assessmentId, String recordId, String patientId, OffsetDateTime assessedAt,
                Scope scope, String account) {
        db.update("""
                INSERT INTO assessment
                  (assessment_id, hospital_code, patient_id, public_patient_id, assessed_at, assessment_date, created_by)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """, assessmentId, scope.hospitalCode(), patientId, scope.publicPatientId(), assessedAt.toString(),
                AssessmentDates.reportingDate(assessedAt.toInstant()), account);
        db.update("""
                INSERT INTO scale_record
                  (record_id, assessment_id, scale_code, scale_version, rule_version, status, draft, updated_by)
                VALUES (?, ?, ?, ?, ?, 'DRAFT', JSON_ARRAY(), ?)
                """, recordId, assessmentId, MmseFields.SCALE, MmseFields.VERSION, MmseFields.RULE, account);
    }

    Optional<Record> find(String id, boolean lock) {
        String sql = """
                SELECT r.record_id, r.status, r.revision, r.draft,
                       a.patient_id, a.hospital_code, a.public_patient_id, a.assessed_at
                FROM scale_record r JOIN assessment a ON a.assessment_id = r.assessment_id
                WHERE r.record_id = ? AND r.scale_code = ? AND r.scale_version = ? AND r.rule_version = ?
                """;
        if (lock) {
            sql += " FOR UPDATE";
        }
        return db.query(sql, (rs, row) -> new Record(rs.getString("record_id"), rs.getString("patient_id"),
                rs.getString("hospital_code"), rs.getString("public_patient_id"),
                AssessmentDates.reportingDate(OffsetDateTime.parse(rs.getString("assessed_at")).toInstant()),
                rs.getString("status"),
                rs.getLong("revision"), entries(rs.getString("draft"))),
                id, MmseFields.SCALE, MmseFields.VERSION, MmseFields.RULE).stream().findFirst();
    }

    Optional<Submission> latest(Record record) {
        return submissions(record.id(), "ORDER BY submitted_from_revision DESC LIMIT 1").stream().findFirst();
    }

    Optional<Submission> submission(Record record, String submissionId) {
        return submissions(record.id(), "AND submission_id = ?", submissionId).stream().findFirst();
    }

    private List<Submission> submissions(String recordId, String suffix, Object... args) {
        Object[] parameters = new Object[args.length + 1];
        parameters[0] = recordId;
        System.arraycopy(args, 0, parameters, 1, args.length);
        return db.query("""
                SELECT submission_id, submitted_from_revision, snapshot, review_id, decision, reason,
                       submitted_by, reviewed_by, submitted_at, reviewed_at
                FROM scale_submission WHERE record_id = ?
                """ + suffix, (rs, row) -> new Submission(rs.getString("submission_id"),
                rs.getLong("submitted_from_revision"), entries(rs.getString("snapshot")), rs.getString("review_id"),
                rs.getString("decision"), rs.getString("reason"), rs.getString("submitted_by"),
                rs.getString("reviewed_by"), rs.getTimestamp("submitted_at").toInstant().toString(),
                rs.getTimestamp("reviewed_at") == null ? null : rs.getTimestamp("reviewed_at").toInstant().toString()),
                parameters);
    }

    void save(Record record, List<Entry> draft, List<Entry> previousFields, List<Entry> currentFields, String account) {
        db.update("UPDATE scale_record SET draft = ?, revision = revision + 1, updated_by = ? WHERE record_id = ?",
                json.writeValueAsString(draft), account, record.id());
        logChange(record, "SAVE", record.status(), null, previousFields, currentFields, account);
    }

    void submit(Record record, String submissionId, List<Entry> snapshot, String account) {
        db.update("""
                INSERT INTO scale_submission (submission_id, record_id, submitted_from_revision, snapshot, submitted_by)
                VALUES (?, ?, ?, ?, ?)
                """, submissionId, record.id(), record.revision(), json.writeValueAsString(snapshot), account);
        changeStatus(record, "PENDING_REVIEW", account);
        logChange(record, "SUBMIT", "PENDING_REVIEW", submissionId, List.of(), List.of(), account);
    }

    void review(Record record, Submission submission, String reviewId, String decision, String reason,
                String status, String account) {
        db.update("""
                UPDATE scale_submission SET review_id = ?, decision = ?, reason = ?,
                                            reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP(6)
                WHERE submission_id = ?
                """, reviewId, decision, reason, account, submission.id());
        changeStatus(record, status, account);
        logChange(record, decision, status, submission.id(), List.of(), List.of(), account);
    }

    private void changeStatus(Record record, String status, String account) {
        db.update("UPDATE scale_record SET status = ?, revision = revision + 1, updated_by = ? WHERE record_id = ?",
                status, account, record.id());
    }

    private void logChange(Record record, String operation, String status, String submissionId,
                           List<Entry> previousFields, List<Entry> currentFields, String account) {
        db.update("""
                INSERT INTO scale_record_change
                  (record_id, revision, operation, actor_id, previous_status, current_status,
                   submission_id, previous_fields, current_fields)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, record.id(), record.revision() + 1, operation, account, record.status(), status,
                submissionId, json.writeValueAsString(previousFields), json.writeValueAsString(currentFields));
    }

    void publish(Record record, List<Entry> snapshot) {
        db.update("""
                INSERT INTO scale_response
                  (hospital_id, response_id, patient_id, scale_code, assessment_date, revision)
                VALUES (?, ?, ?, 'mmse', ?, 1)
                """, record.hospitalCode(), record.id(), record.publicPatientId(), record.assessmentDate());

        var parameters = new java.util.ArrayList<Object[]>();
        for (Entry entry : snapshot) {
            var field = MmseFields.field(entry.fieldId());
            if (field.publicCode() == null || "UNANSWERED".equals(entry.answerState())) {
                continue;
            }
            String state = switch (entry.answerState()) {
                case "ANSWERED" -> "answered";
                case "UNABLE_TO_COMPLETE" -> "unable";
                default -> throw new IllegalStateException("Unsupported MMSE public result state");
            };
            parameters.add(new Object[]{record.hospitalCode(), record.id(), field.publicCode(),
                    field.type() == MmseFields.Type.DERIVED ? "derived" : "response",
                    "answered".equals(state) ? json.writeValueAsString(entry.value()) : null, state});
        }
        db.batchUpdate("""
                INSERT INTO scale_result
                  (hospital_id, response_id, field_code, purpose, value_type, value, answer_state)
                VALUES (?, ?, ?, ?, 'number', ?, ?)
                """, parameters);
    }

    private List<Entry> entries(String value) {
        return Arrays.asList(json.readValue(value, Entry[].class));
    }
}
