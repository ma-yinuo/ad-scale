package org.adscale.prototype;

import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.EnumMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class DraftService {
    private static final String PATIENT = "demo-patient";
    private static final String SCALE = "MEDICAL-HISTORY";
    private static final String SCALE_VERSION = "1";
    private static final String RULE_VERSION = "ad-course-main-records-v1";
    private static final String DRAFT = "DRAFT";
    private static final String KEY = "default";
    private static final String ANSWERED = "ANSWERED";
    private static final String UNANSWERED = "UNANSWERED";
    private static final String NOT_APPLICABLE = "NOT_APPLICABLE";
    private static final int PATIENT_AGE = 68;
    private static final String RECORD_SQL = """
        SELECT record_id, assessment_id, scale_code, scale_version, rule_version, revision
        FROM t013_scale_record WHERE record_id = ?
        """;

    private final JdbcTemplate db;

    DraftService(JdbcTemplate db) {
        this.db = db;
    }

    @Transactional(readOnly = true)
    public AssessmentList list(String patientId) {
        requirePatient(patientId);
        List<AssessmentItem> items = db.query("""
            SELECT a.assessment_id, a.assessed_at, r.record_id, r.revision
            FROM t013_assessment a JOIN t013_scale_record r ON a.assessment_id = r.assessment_id
            WHERE a.patient_id = ? ORDER BY a.assessed_at DESC, a.assessment_id
            """, (rs, row) -> new AssessmentItem(rs.getString("assessment_id"), rs.getString("record_id"),
                rs.getObject("assessed_at", java.time.LocalDateTime.class).atOffset(ZoneOffset.UTC).toString(),
                DRAFT, rs.getInt("revision")), patientId);
        return new AssessmentList(items, items.size(), 1, Math.max(items.size(), 1));
    }

    @Transactional
    public Created create(String patientId, Create request) {
        requirePatient(patientId);
        if (request.assessedAt() == null || request.scales() == null
                || !request.scales().equals(List.of(new ScaleChoice(SCALE, SCALE_VERSION)))
                || (request.confirmedProfileFields() != null && !request.confirmedProfileFields().isEmpty())) {
            throw failure(422, "VALIDATION_FAILED", "请选择代表量表版本并填写评估时间");
        }
        String assessmentId = UUID.randomUUID().toString();
        String recordId = UUID.randomUUID().toString();
        db.update("INSERT INTO t013_assessment VALUES (?, ?, ?)", assessmentId, patientId,
            request.assessedAt().withOffsetSameInstant(ZoneOffset.UTC).toLocalDateTime());
        db.update("INSERT INTO t013_scale_record VALUES (?, ?, ?, ?, ?, 0)",
            recordId, assessmentId, SCALE, SCALE_VERSION, RULE_VERSION);
        for (Field field : Field.values()) {
            db.update("INSERT INTO t013_answer VALUES (?, ?, ?, ?, NULL, NULL)",
                recordId, field.id, KEY, field.parent == null ? UNANSWERED : NOT_APPLICABLE);
        }
        return new Created(assessmentId, List.of(new RecordInfo(recordId, assessmentId,
            SCALE, SCALE_VERSION, RULE_VERSION, DRAFT, 0)));
    }

    @Transactional(readOnly = true)
    public Draft read(String recordId) {
        return asDraft(find(recordId, false), load(recordId));
    }

    @Transactional
    public Draft save(String recordId, Patch request) {
        RecordInfo info = find(recordId, true);
        if (request.expectedRevision() == null || request.changes() == null || request.changes().isEmpty()) {
            throw failure(400, "INVALID_REQUEST", "保存需要修订号及至少一个字段");
        }
        if (info.revision() != request.expectedRevision()) {
            throw failure(409, "REVISION_CONFLICT", "记录已更新，请重新读取后核对修改");
        }
        Map<Field, Answer> previous = load(recordId);
        Map<Field, Answer> next = new EnumMap<>(previous);
        Set<Field> changed = new HashSet<>();
        List<FieldError> errors = new ArrayList<>();
        for (Answer change : request.changes()) {
            if (change == null) {
                throw failure(400, "INVALID_REQUEST", "字段变更必须是对象");
            }
            Field field = Field.find(change.fieldId());
            if (field == null || !KEY.equals(change.occurrenceKey())) {
                errors.add(error(change, "UNKNOWN_FIELD", "该字段或遍次不在代表配置内"));
            } else if (!changed.add(field)) {
                errors.add(error(change, "DUPLICATE_FIELD", "同一字段只能变更一次"));
            } else if (!valid(field, change)) {
                errors.add(error(change, "INVALID_VALUE", field.hint));
            } else {
                next.put(field, change);
            }
        }
        if (!errors.isEmpty()) throw invalid(errors);
        for (Field field : Field.values()) {
            if (field.parent == null) continue;
            if (!Objects.equals(next.get(field.parent).value(), field.showWhen)) {
                if (changed.contains(field) && ANSWERED.equals(next.get(field).answerState())) {
                    errors.add(error(next.get(field), "NOT_APPLICABLE", "当前条件下不能填写追问"));
                }
                next.put(field, new Answer(field.id, KEY, NOT_APPLICABLE, null));
            } else if (NOT_APPLICABLE.equals(next.get(field).answerState())) {
                next.put(field, new Answer(field.id, KEY, UNANSWERED, null));
            }
        }
        if (!errors.isEmpty()) throw invalid(errors);

        int revision = info.revision() + 1;
        db.update("UPDATE t013_scale_record SET revision=? WHERE record_id=?", revision, recordId);
        for (Field field : Field.values()) {
            Answer before = previous.get(field);
            Answer after = next.get(field);
            if (before.equals(after)) continue;
            db.update("""
                UPDATE t013_answer SET answer_state=?, number_value=?, text_value=?
                WHERE record_id=? AND field_id=? AND occurrence_key=?
                """, after.answerState(), number(after), text(after), recordId, field.id, KEY);
            db.update("""
                INSERT INTO t013_answer_event
                    (record_id, revision, field_id, occurrence_key, previous_state,
                     previous_number, previous_text, next_state)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """, recordId, revision, field.id, KEY, before.answerState(),
                number(before), text(before), after.answerState());
        }
        return asDraft(new RecordInfo(info.recordId(), info.assessmentId(), info.scaleCode(),
            info.scaleVersion(), info.ruleVersion(), info.status(), revision), next);
    }

    private static boolean valid(Field field, Answer change) {
        if (UNANSWERED.equals(change.answerState())) return change.value() == null;
        if (!ANSWERED.equals(change.answerState())) return false;
        return switch (field) {
            case B2, B12 -> change.value() instanceof Integer n && (n == 1 || n == 2);
            case B2_YEARS -> change.value() instanceof Integer n && n >= 0 && n <= PATIENT_AGE;
            case B12_NOTE -> change.value() instanceof String s && !s.isBlank() && s.length() <= 2000;
        };
    }

    private RecordInfo find(String id, boolean lock) {
        if (id.length() != 36) throw failure(404, "NOT_FOUND", "记录不存在");
        List<RecordInfo> rows = db.query(RECORD_SQL + (lock ? " FOR UPDATE" : ""), (rs, row) ->
            new RecordInfo(rs.getString("record_id"), rs.getString("assessment_id"),
                rs.getString("scale_code"), rs.getString("scale_version"), rs.getString("rule_version"),
                DRAFT, rs.getInt("revision")), id);
        if (rows.isEmpty()) throw failure(404, "NOT_FOUND", "记录不存在");
        return rows.getFirst();
    }

    private Map<Field, Answer> load(String id) {
        Map<Field, Answer> values = new EnumMap<>(Field.class);
        db.query("SELECT * FROM t013_answer WHERE record_id = ?", rs -> {
            String fieldId = rs.getString("field_id");
            Field field = Field.find(fieldId);
            if (field != null) {
                Object value = field == Field.B12_NOTE ? rs.getString("text_value")
                    : rs.getObject("number_value", Integer.class);
                values.put(field, new Answer(fieldId, rs.getString("occurrence_key"),
                    rs.getString("answer_state"), value));
            }
        }, id);
        if (values.size() != Field.values().length) {
            throw failure(409, "CONFIGURATION_UNAVAILABLE", "记录缺少代表字段，请核对验证数据库");
        }
        return values;
    }

    private static Draft asDraft(RecordInfo info, Map<Field, Answer> answers) {
        List<String> editable = answers.values().stream()
            .filter(answer -> !NOT_APPLICABLE.equals(answer.answerState())).map(Answer::fieldId).toList();
        return new Draft(info.recordId(), info.assessmentId(), info.scaleCode(), info.scaleVersion(),
            info.ruleVersion(), info.status(), info.revision(), List.copyOf(answers.values()),
            List.of(), List.of("READ", "EDIT"), editable);
    }

    private static Integer number(Answer answer) {
        return answer.value() instanceof Integer n ? n : null;
    }

    private static String text(Answer answer) {
        return answer.value() instanceof String s ? s : null;
    }

    private static void requirePatient(String id) {
        if (!PATIENT.equals(id)) throw failure(404, "NOT_FOUND", "患者不存在");
    }

    private static FieldError error(Answer answer, String code, String message) {
        return new FieldError(answer.fieldId(), answer.occurrenceKey(), code, message);
    }

    private static Failure invalid(List<FieldError> errors) {
        return new Failure(422, new ErrorBody("VALIDATION_FAILED", "请检查填写内容", List.copyOf(errors)));
    }

    static Failure failure(int status, String code, String message) {
        return new Failure(status, new ErrorBody(code, message, List.of()));
    }

    enum Field {
        B2("history.b2", null, null, "请选择 B2 的原码 1 或 2"),
        B2_YEARS("history.b2_1", B2, 1, "病程须为 0 至 68 的整数，且不能超过虚构患者年龄"),
        B12("history.b12", null, null, "请选择 B12 的原码 1 或 2"),
        B12_NOTE("history.b12_1", B12, 2, "补充说明须为 1 至 2000 字符的非空文本");

        final String id;
        final Field parent;
        final Integer showWhen;
        final String hint;

        Field(String id, Field parent, Integer showWhen, String hint) {
            this.id = id;
            this.parent = parent;
            this.showWhen = showWhen;
            this.hint = hint;
        }

        static Field find(String id) {
            return Arrays.stream(values()).filter(field -> field.id.equals(id)).findFirst().orElse(null);
        }
    }

    record ScaleChoice(String scaleCode, String scaleVersion) {}
    record Create(OffsetDateTime assessedAt, List<String> confirmedProfileFields, List<ScaleChoice> scales) {}
    record Patch(Integer expectedRevision, List<Answer> changes) {}
    record Answer(String fieldId, String occurrenceKey, String answerState, Object value) {}
    record RecordInfo(String recordId, String assessmentId, String scaleCode, String scaleVersion,
                      String ruleVersion, String status, int revision) {}
    record Draft(String recordId, String assessmentId, String scaleCode, String scaleVersion,
                 String ruleVersion, String status, int revision, List<Answer> answers,
                 List<Object> scores, List<String> effectiveActions, List<String> editableFieldIds) {}
    record AssessmentItem(String assessmentId, String recordId, String assessedAt, String status, int revision) {}
    record AssessmentList(List<AssessmentItem> items, int total, int page, int size) {}
    record Created(String assessmentId, List<RecordInfo> records) {}
    record FieldError(String fieldId, String occurrenceKey, String code, String message) {}
    record ErrorBody(String code, String message, List<FieldError> fieldErrors) {}

    static class Failure extends RuntimeException {
        final int status;
        final ErrorBody body;

        Failure(int status, ErrorBody body) {
            super(body.message());
            this.status = status;
            this.body = body;
        }
    }
}
