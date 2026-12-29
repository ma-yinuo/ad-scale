package org.adscale.records;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.json.JsonMapper;

import org.adscale.assessments.AssessmentDates;
import org.adscale.records.MmseFields.Entry;
import org.adscale.records.ScaleCatalog.Scale;
import tools.jackson.databind.JsonNode;

@Repository
class MmseStore {
    private final JdbcTemplate db;
    private final JsonMapper json;
    private final ScaleCatalog catalog;

    MmseStore(JdbcTemplate db, JsonMapper json, ScaleCatalog catalog) {
        this.db = db;
        this.json = json;
        this.catalog = catalog;
    }

    record Record(String id, String assessmentId, String patientId, String hospitalCode, String publicPatientId,
                  Instant assessedAt, String scaleCode, String scaleVersion, String ruleVersion,
                  String status, long revision, List<Entry> draft, JsonNode profileSnapshot,
                  JsonNode reuseSources, Integer ageAtAssessment) {
        LocalDate assessmentDate() { return AssessmentDates.reportingDate(assessedAt); }
    }

    record Submission(String id, long sourceRevision, List<Entry> snapshot, String reviewId,
                      String decision, String reason, String submittedBy, String reviewedBy,
                      String submittedAt, String reviewedAt, String selectedOccurrence) {}

    void createAssessment(String assessmentId, String patientId, OffsetDateTime assessedAt,
                          String hospitalCode, String publicPatientId,
                          Map<String, ?> profileSnapshot, Integer age, String account) {
        db.update("""
                INSERT INTO assessment
                  (assessment_id, hospital_code, patient_id, public_patient_id, assessed_at, assessment_date,
                   profile_snapshot, age_at_assessment, created_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, assessmentId, hospitalCode, patientId, publicPatientId, assessedAt.toString(),
                AssessmentDates.reportingDate(assessedAt.toInstant()), json.writeValueAsString(profileSnapshot), age, account);
    }

    void createRecord(String assessmentId, String recordId, Scale scale, List<Entry> draft,
                      Map<String, ?> reuseSources, String account) {
        db.update("""
                INSERT INTO scale_record
                  (record_id, assessment_id, scale_code, scale_version, rule_version, status, draft, reuse_sources, updated_by)
                VALUES (?, ?, ?, ?, ?, 'DRAFT', ?, ?, ?)
                """, recordId, assessmentId, scale.code(), scale.version(), scale.ruleVersion(),
                json.writeValueAsString(draft), json.writeValueAsString(reuseSources), account);
    }

    Optional<List<Entry>> findDemographicsEntries(String assessmentId) {
        var rows = db.query("""
                SELECT r.status, r.draft,
                       (SELECT s.snapshot FROM scale_submission s
                        WHERE s.record_id = r.record_id
                        ORDER BY s.submitted_from_revision DESC LIMIT 1) AS snapshot
                FROM scale_record r
                WHERE r.assessment_id = ? AND r.scale_code = 'DEMOGRAPHICS'
                LIMIT 1
                """, (rs, row) -> {
            String status = rs.getString("status");
            String raw = ("APPROVED".equals(status) || "PENDING_REVIEW".equals(status))
                    && rs.getString("snapshot") != null
                    ? rs.getString("snapshot") : rs.getString("draft");
            return entries(raw);
        }, assessmentId);
        return rows.stream().findFirst();
    }

    Optional<Record> find(String id, boolean lock) {
        String sql = """
                SELECT r.record_id, r.assessment_id, r.scale_code, r.scale_version, r.rule_version,
                       r.status, r.revision, r.draft, r.reuse_sources,
                       a.patient_id, a.hospital_code, a.public_patient_id, a.assessed_at,
                       a.profile_snapshot, a.age_at_assessment
                FROM scale_record r JOIN assessment a ON a.assessment_id = r.assessment_id
                WHERE r.record_id = ?
                """;
        if (lock) {
            sql += " FOR UPDATE";
        }
        return db.query(sql, (rs, row) -> new Record(rs.getString("record_id"), rs.getString("assessment_id"),
                rs.getString("patient_id"),
                rs.getString("hospital_code"), rs.getString("public_patient_id"),
                OffsetDateTime.parse(rs.getString("assessed_at")).toInstant(), rs.getString("scale_code"),
                rs.getString("scale_version"), rs.getString("rule_version"),
                rs.getString("status"),
                rs.getLong("revision"), entries(rs.getString("draft")), jsonTree(rs.getString("profile_snapshot")),
                jsonTree(rs.getString("reuse_sources")), rs.getObject("age_at_assessment", Integer.class)),
                id).stream().findFirst();
    }

    Set<String> referencedEvidence(Record record, Scale scale) {
        var referenced = new HashSet<String>();
        collectEvidence(record.draft(), scale, referenced);
        db.query("SELECT snapshot FROM scale_submission WHERE record_id = ?", rs -> {
            collectEvidence(entries(rs.getString("snapshot")), scale, referenced);
        }, record.id());
        // A replaced draft value can still be part of the audit trail without ever being submitted.
        db.query("""
                SELECT previous_fields, current_fields FROM scale_record_change
                WHERE record_id = ? AND operation = 'SAVE'
                """, rs -> {
            collectEvidence(entries(rs.getString("previous_fields")), scale, referenced);
            collectEvidence(entries(rs.getString("current_fields")), scale, referenced);
        }, record.id());
        return referenced;
    }

    private static void collectEvidence(List<Entry> entries, Scale scale, Set<String> referenced) {
        for (Entry entry : entries) {
            var field = scale.field(entry.fieldId());
            if (field != null && field.type() == MmseFields.Type.ATTACHMENT && entry.value() != null) {
                referenced.add(entry.value().asString());
            }
        }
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
                       submitted_by, reviewed_by, submitted_at, reviewed_at, selected_occurrence
                FROM scale_submission WHERE record_id = ?
                """ + suffix, (rs, row) -> new Submission(rs.getString("submission_id"),
                rs.getLong("submitted_from_revision"), entries(rs.getString("snapshot")), rs.getString("review_id"),
                rs.getString("decision"), rs.getString("reason"), rs.getString("submitted_by"),
                rs.getString("reviewed_by"), rs.getTimestamp("submitted_at").toInstant().toString(),
                rs.getTimestamp("reviewed_at") == null ? null : rs.getTimestamp("reviewed_at").toInstant().toString(),
                rs.getString("selected_occurrence")),
                parameters);
    }

    void save(Record record, List<Entry> draft, List<Entry> previousFields, List<Entry> currentFields, String account) {
        db.update("UPDATE scale_record SET draft = ?, revision = revision + 1, updated_by = ? WHERE record_id = ?",
                json.writeValueAsString(draft), account, record.id());
        logChange(record, "SAVE", record.status(), null, previousFields, currentFields, account);
    }

    void backfillDraftAndSources(String recordId, List<Entry> draft, Map<String, ?> reuseSources, String account) {
        db.update("UPDATE scale_record SET draft = ?, reuse_sources = ?, updated_by = ? WHERE record_id = ?",
                json.writeValueAsString(draft), json.writeValueAsString(reuseSources), account, recordId);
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
                String selectedOccurrence, String status, String account) {
        db.update("""
                UPDATE scale_submission SET review_id = ?, decision = ?, reason = ?,
                                            selected_occurrence = ?, reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP(6)
                WHERE submission_id = ?
                """, reviewId, decision, reason, selectedOccurrence, account, submission.id());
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

    private record BaselinePart(String id, String code, String version, String status, String snapshot) {}
    private record PublishedField(MmseFields.Field field, Entry entry) {}
    private static final List<String> HANDEDNESS_ACTIONS = List.of(
            "write", "draw", "throw", "scissors", "brush", "knife", "spoon", "comb", "match", "lid");
    private static final BigDecimal SECONDS_PER_HOUR = BigDecimal.valueOf(3600);

    void publish(Record record, Scale scale, List<Entry> snapshot) {
        if (scale.publicScale() == null) {
            return;
        }
        var fields = new ArrayList<PublishedField>();
        var parameters = new ArrayList<Object[]>();
        String responseId = record.id();
        if ("baseline_profile".equals(scale.publicScale())) {
            // The common dictionary combines A and B in one response and only A contains a core field.
            var parts = db.query("""
                    SELECT r.record_id, r.scale_code, r.scale_version, r.status,
                           (SELECT s.snapshot FROM scale_submission s
                            WHERE s.record_id=r.record_id AND s.decision='APPROVE'
                            ORDER BY s.submitted_from_revision DESC LIMIT 1) AS snapshot
                    FROM scale_record r WHERE r.assessment_id=? AND r.scale_code IN ('DEMOGRAPHICS','MEDICAL-HISTORY')
                    ORDER BY r.scale_code
                    """, (rs, row) -> new BaselinePart(rs.getString(1), rs.getString(2), rs.getString(3),
                    rs.getString(4), rs.getString(5)), record.assessmentId());
            if (parts.isEmpty() || !"DEMOGRAPHICS".equals(parts.getFirst().code())
                    || parts.stream().anyMatch(part -> !"APPROVED".equals(part.status()))) {
                return;
            }
            responseId = parts.getFirst().id();
            for (var part : parts) {
                addPublicFields(fields, catalog.find(part.code(), part.version()), entries(part.snapshot()));
            }
        } else if ("exam_diagnosis".equals(scale.publicScale())) {
            var parts = db.query("""
                    SELECT r.record_id, r.scale_code, r.scale_version, r.status,
                           (SELECT s.snapshot FROM scale_submission s
                            WHERE s.record_id=r.record_id AND s.decision='APPROVE'
                            ORDER BY s.submitted_from_revision DESC LIMIT 1) AS snapshot
                    FROM scale_record r WHERE r.assessment_id=? AND r.scale_code IN ('LABS','BIOMARKERS','DIAGNOSIS','FOLLOWUP')
                    ORDER BY r.scale_code
                    """, (rs, row) -> new BaselinePart(rs.getString(1), rs.getString(2), rs.getString(3),
                    rs.getString(4), rs.getString(5)), record.assessmentId());
            var diagnosis = parts.stream()
                    .filter(part -> "DIAGNOSIS".equals(part.code()) && "APPROVED".equals(part.status()))
                    .findFirst().orElse(null);
            if (diagnosis == null) {
                return;
            }
            responseId = diagnosis.id();
            for (var part : parts) {
                if ("APPROVED".equals(part.status()) && part.snapshot() != null) {
                    addPublicFields(fields, catalog.find(part.code(), part.version()), entries(part.snapshot()));
                }
            }
        } else if ("HANDEDNESS".equals(scale.code())) {
            publishHandedness(record, responseId, snapshot, parameters);
        } else {
            addPublicFields(fields, scale, snapshot);
        }
        db.update("""
                INSERT INTO scale_response
                  (hospital_id, response_id, patient_id, scale_code, assessment_date, revision)
                VALUES (?, ?, ?, ?, ?, 1)
                ON DUPLICATE KEY UPDATE revision = revision + 1, assessment_date = VALUES(assessment_date)
                """, record.hospitalCode(), responseId, record.publicPatientId(), scale.publicScale(), record.assessmentDate());

        for (var pair : fields) {
            var field = pair.field();
            Entry entry = pair.entry();
            String state = switch (entry.answerState()) {
                case "ANSWERED" -> "answered";
                case "UNABLE_TO_COMPLETE" -> "unable";
                case "NOT_CHECKED" -> "not_checked";
                default -> throw new IllegalStateException("Unsupported public result state: " + entry.answerState());
            };
            String option = "not_checked".equals(state) ? "3" : null;
            if ("answered".equals(state) && field.spec() != null && field.spec().publicMissingOptions() != null) {
                String missing = field.spec().publicMissingOptions().get(MmseFields.choiceCode(entry.value()));
                if (missing != null) {
                    state = missing;
                    option = MmseFields.choiceCode(entry.value());
                }
            }
            if ("answered".equals(state) && field.type() == MmseFields.Type.INTEGER_OR_NA
                    && entry.value() != null && "NA".equals(MmseFields.choiceCode(entry.value()))) {
                state = "na";
            }
            String valueType = field.spec() != null && field.spec().publicValueType() != null
                    ? field.spec().publicValueType()
                    : switch (field.type()) {
                        case CHOICE -> "choice";
                        case CHOICES -> "choices";
                        case TEXT -> field.numericText() ? "number" : "text";
                        case TEXTS -> "texts";
                        case DATE -> "date";
                        case TIME -> "time";
                        default -> "number";
                    };
            Object value = switch (valueType) {
                case "choice" -> entry.value() == null ? null : MmseFields.choiceCode(entry.value());
                case "choices" -> {
                    if (!"answered".equals(state) || entry.value() == null) yield null;
                    var codes = new ArrayList<String>();
                    entry.value().forEach(code -> codes.add(MmseFields.choiceCode(code)));
                    yield codes;
                }
                case "number" -> !"answered".equals(state) ? null
                        : entry.value() != null && entry.value().isString()
                        ? Integer.parseInt(entry.value().asString()) : entry.value();
                case "duration" -> {
                    if (entry.value() == null) yield null;
                    boolean inHours = field.spec() != null && "HOURS".equals(field.spec().publicDurationUnit());
                    BigDecimal raw = entry.value().decimalValue();
                    yield (inHours ? raw.multiply(SECONDS_PER_HOUR) : raw).setScale(0, RoundingMode.HALF_UP).longValueExact();
                }
                default -> entry.value();
            };
            String purpose = field.spec() != null && field.spec().publicPurpose() != null
                    ? field.spec().publicPurpose()
                    : switch (field.type()) {
                        case DERIVED -> "derived";
                        case RATING -> "rating";
                        default -> "response";
                    };
            parameters.add(new Object[]{record.hospitalCode(), responseId, field.publicCode(), purpose,
                    valueType, "answered".equals(state) ? json.writeValueAsString(value) : null, state, option});
            if ("answered".equals(state) && field.spec() != null && field.spec().publicPointsCode() != null) {
                var points = field.spec().points().get(MmseFields.choiceCode(entry.value()));
                parameters.add(new Object[]{record.hospitalCode(), responseId, field.spec().publicPointsCode(),
                        "derived", "number", json.writeValueAsString(points), "answered", null});
            }
        }
        db.batchUpdate("""
                INSERT INTO scale_result
                  (hospital_id, response_id, field_code, purpose, value_type, value, answer_state, option_code)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE purpose = VALUES(purpose), value_type = VALUES(value_type),
                  value = VALUES(value), answer_state = VALUES(answer_state), option_code = VALUES(option_code)
                """, parameters);
    }

    private void publishHandedness(Record record, String responseId, List<Entry> snapshot, List<Object[]> parameters) {
        var byId = new LinkedHashMap<String, Entry>();
        snapshot.forEach(e -> byId.put(e.fieldId(), e));
        for (int i = 1; i <= HANDEDNESS_ACTIONS.size(); i++) {
            String prefix = String.format(Locale.ROOT, "handedness.item_%02d.", i);
            Entry left = byId.get(prefix + "left_score");
            Entry right = byId.get(prefix + "right_score");
            if (left != null && right != null
                    && "ANSWERED".equals(left.answerState()) && "ANSWERED".equals(right.answerState())) {
                String combined = left.value().asInt() + "/" + right.value().asInt();
                parameters.add(new Object[]{record.hospitalCode(), responseId,
                        "movements[" + HANDEDNESS_ACTIONS.get(i - 1) + "].hand", "response", "choice",
                        json.writeValueAsString(combined), "answered", null});
            }
        }
        Entry total = byId.get("handedness.laterality_score");
        if (total != null && "ANSWERED".equals(total.answerState())) {
            parameters.add(new Object[]{record.hospitalCode(), responseId, "laterality_index", "derived", "number",
                    json.writeValueAsString(total.value()), "answered", null});
        }
    }

    private void addPublicFields(List<PublishedField> fields, Scale scale, List<Entry> entries) {
        for (Entry entry : entries) {
            var field = scale.field(entry.fieldId());
            if (field.type() != MmseFields.Type.ATTACHMENT && field.publicCode() != null && ("ANSWERED".equals(entry.answerState())
                    || "UNABLE_TO_COMPLETE".equals(entry.answerState())
                    || "NOT_CHECKED".equals(entry.answerState()))) {
                fields.add(new PublishedField(field, entry));
            }
        }
    }

    private JsonNode jsonTree(String value) {
        return value == null ? json.createObjectNode() : json.readTree(value);
    }

    private List<Entry> entries(String value) {
        return Arrays.asList(json.readValue(value, Entry[].class));
    }
}
