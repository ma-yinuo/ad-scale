package org.adscale.records;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import org.adscale.assessments.AssessmentDates;
import org.adscale.assessments.MmseAccess;
import org.adscale.assessments.MmseAccess.Action;
import org.adscale.assessments.MmseAccess.Scope;
import org.adscale.records.MmseFailure.FieldError;
import org.adscale.records.MmseFields.Entry;
import org.adscale.records.MmseFields.Field;
import org.adscale.records.MmseStore.Record;
import org.adscale.records.MmseStore.Submission;
import tools.jackson.databind.node.JsonNodeFactory;

@Service
public class MmseService {
    private final MmseStore store;
    private final ObjectProvider<MmseAccess> access;

    MmseService(MmseStore store, ObjectProvider<MmseAccess> access) {
        this.store = store;
        this.access = access;
    }

    record ScaleSelection(String scaleCode, String scaleVersion) {}
    record CreateRequest(OffsetDateTime assessedAt, List<String> confirmedProfileFields, List<ScaleSelection> scales) {}
    record SaveRequest(Long expectedRevision, List<Entry> changes, List<Entry> scoreChanges) {}
    record SubmitRequest(Long expectedRevision) {}
    record ReviewRequest(Long expectedRevision, String decision, String reason) {}
    record Result(boolean created, Map<String, Object> body) {}

    @Transactional
    public Map<String, Object> create(Authentication actor, String patientId, CreateRequest request) {
        Scope scope = scope(actor, patientId, null);
        require(scope, Action.CREATE);
        int reportingYear = request.assessedAt() == null ? 0
                : AssessmentDates.reportingDate(request.assessedAt().toInstant()).getYear();
        if (reportingYear < 1000 || reportingYear > 9999) {
            throw MmseFailure.parameter("assessedAt", "请提供有效的带时区偏移评估时间");
        }
        if (!List.of(new ScaleSelection(MmseFields.SCALE, MmseFields.VERSION)).equals(request.scales())) {
            throw MmseFailure.parameter("scales", "首轮支持一份 MMSE 版本 1");
        }
        if (request.confirmedProfileFields() != null && !request.confirmedProfileFields().isEmpty()) {
            throw MmseFailure.parameter("confirmedProfileFields", "患者档案复用待联调");
        }
        String assessmentId = UUID.randomUUID().toString();
        String recordId = UUID.randomUUID().toString();
        store.create(assessmentId, recordId, patientId, request.assessedAt(), scope, actor.getName());
        return Map.of("assessmentId", assessmentId, "records", List.of(summary(recordId, "DRAFT", 0)));
    }

    @Transactional(readOnly = true)
    public Map<String, Object> detail(Authentication actor, String recordId) {
        Record record = load(recordId, false);
        Scope scope = recordScope(actor, record);
        var result = summary(record.id(), record.status(), record.revision());
        var values = draftValues(record);
        result.putAll(groups(completeValues(List.copyOf(values.values())), scope));
        var effective = new LinkedHashSet<String>();
        effective.add("READ");
        List<String> editableFields = editableFields(record, scope, values);
        if (!editableFields.isEmpty()) {
            effective.add("ASSESS");
        }
        if (editable(record) && scope.allows(Action.SUBMIT)) {
            effective.add("SUBMIT");
        }
        if ("PENDING_REVIEW".equals(record.status()) && scope.allows(Action.REVIEW)) {
            effective.add("REVIEW");
        }
        result.put("effectiveActions", effective);
        result.put("editableFieldIds", editableFields);
        return result;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> configuration(Authentication actor, String recordId) {
        Record record = load(recordId, false);
        Scope scope = recordScope(actor, record);
        var result = summary(record.id(), record.status(), record.revision());
        var values = draftValues(record);
        result.put("fields", MmseFields.FIELDS.stream().filter(field -> scope.readableFields().contains(field.permissionFieldId()))
                .map(field -> fieldConfig(field, values))
                .toList());
        result.put("editableFieldIds", editableFields(record, scope, values));
        return result;
    }

    @Transactional
    public Map<String, Object> save(Authentication actor, String recordId, SaveRequest request) {
        Record record = load(recordId, true);
        Scope scope = recordScope(actor, record);
        require(scope, Action.ASSESS);
        if (!editable(record)) {
            throw MmseFailure.state();
        }
        checkRevision(request.expectedRevision(), record);
        var changes = new LinkedHashMap<String, Entry>();
        validateChanges(request.changes(), false, scope, changes);
        validateChanges(request.scoreChanges(), true, scope, changes);
        if (changes.isEmpty()) {
            throw MmseFailure.invalid();
        }
        var before = byId(completeValues(record.draft()));
        var values = draftValues(record);
        values.putAll(changes);
        applyRetryConditions(values, changes);
        var draft = List.copyOf(values.values());
        var after = byId(completeValues(draft));
        var affected = new LinkedHashSet<>(before.keySet());
        affected.addAll(after.keySet());
        affected.removeIf(id -> Objects.equals(before.get(id), after.get(id)));
        store.save(record, draft, affected.stream().filter(before::containsKey).map(before::get).toList(),
                affected.stream().filter(after::containsKey).map(after::get).toList(), actor.getName());
        affected.addAll(changes.keySet());
        var result = summary(record.id(), record.status(), record.revision() + 1);
        result.putAll(groups(affected.stream().map(id -> after.getOrDefault(id, unanswered(id))).toList(), scope));
        result.put("editableFieldIds", editableFields(record, scope, values));
        return result;
    }

    @Transactional
    public Result submit(Authentication actor, String recordId, SubmitRequest request) {
        Record record = load(recordId, true);
        Scope scope = recordScope(actor, record);
        require(scope, Action.SUBMIT);
        if ("PENDING_REVIEW".equals(record.status())) {
            Submission current = store.latest(record).orElseThrow(MmseFailure::state);
            if (Objects.equals(request.expectedRevision(), current.sourceRevision())
                    && actor.getName().equals(current.submittedBy())) {
                return new Result(false, submitted(record, current.id(), record.revision()));
            }
        }
        if (!editable(record)) {
            throw MmseFailure.state();
        }
        checkRevision(request.expectedRevision(), record);
        Map<String, Entry> answers = draftValues(record);
        List<FieldError> missing = MmseFields.ITEMS.stream().filter(field -> {
            Entry answer = answers.get(field.fieldId());
            return answer == null || "UNANSWERED".equals(answer.answerState());
        }).map(field -> fieldError(field.fieldId(), "请填写评分或明确记录无法完成")).toList();
        if (!missing.isEmpty()) {
            throw MmseFailure.validation(missing);
        }
        String submissionId = UUID.randomUUID().toString();
        store.submit(record, submissionId, completeValues(List.copyOf(answers.values())), actor.getName());
        return new Result(true, submitted(record, submissionId, record.revision() + 1));
    }

    @Transactional(readOnly = true)
    public Map<String, Object> snapshot(Authentication actor, String recordId, String submissionId) {
        Record record = load(recordId, false);
        Scope scope = recordScope(actor, record);
        Submission submission = store.submission(record, submissionId).orElseThrow(MmseFailure::missing);
        var result = new LinkedHashMap<String, Object>();
        result.put("recordId", record.id());
        result.put("submissionId", submission.id());
        result.put("submittedAt", submission.submittedAt());
        result.put("submittedBy", submission.submittedBy());
        result.putAll(groups(submission.snapshot(), scope));
        if (submission.reviewId() != null) {
            var review = new LinkedHashMap<String, Object>();
            review.put("reviewId", submission.reviewId());
            review.put("decision", submission.decision());
            review.put("reason", submission.reason());
            review.put("reviewedBy", submission.reviewedBy());
            review.put("reviewedAt", submission.reviewedAt());
            result.put("review", review);
        }
        return result;
    }

    @Transactional
    public Result review(Authentication actor, String recordId, String submissionId, ReviewRequest request) {
        Record record = load(recordId, true);
        Scope scope = recordScope(actor, record);
        require(scope, Action.REVIEW);
        Submission submission = store.latest(record).orElseThrow(MmseFailure::state);
        if (!submissionId.equals(submission.id())) {
            throw MmseFailure.state();
        }
        String reason = request.reason() == null ? "" : request.reason().strip();
        boolean approves = "APPROVE".equals(request.decision());
        if (!approves && !"RETURN".equals(request.decision())) {
            throw MmseFailure.parameter("decision", "请选择通过或退回");
        }
        if ((approves && !reason.isEmpty()) || (!approves && (reason.isEmpty() || reason.length() > 1000))) {
            throw MmseFailure.parameter("reason", "仅退回时填写原因，长度为 1 至 1000 字符");
        }
        String status = approves ? "APPROVED" : "RETURNED";
        String storedReason = approves ? null : reason;
        if (status.equals(record.status()) && request.decision().equals(submission.decision())
                && Objects.equals(storedReason, submission.reason())
                && actor.getName().equals(submission.reviewedBy())
                && Objects.equals(request.expectedRevision(), record.revision() - 1)
                && record.revision() == submission.sourceRevision() + 2) {
            return new Result(false, reviewed(record, submission.id(), submission.reviewId(), status, record.revision()));
        }
        if (!"PENDING_REVIEW".equals(record.status()) || submission.reviewId() != null) {
            throw MmseFailure.state();
        }
        checkRevision(request.expectedRevision(), record);
        String reviewId = UUID.randomUUID().toString();
        store.review(record, submission, reviewId, request.decision(), storedReason, status, actor.getName());
        if (approves) {
            store.publish(record, submission.snapshot());
        }
        return new Result(true, reviewed(record, submission.id(), reviewId, status, record.revision() + 1));
    }

    private Record load(String recordId, boolean lock) {
        return store.find(recordId, lock).orElseThrow(MmseFailure::missing);
    }

    private Scope recordScope(Authentication actor, Record record) {
        Scope current = scope(actor, record.patientId(), record.hospitalCode());
        if (!record.publicPatientId().equals(current.publicPatientId())) {
            throw MmseFailure.missing();
        }
        return current;
    }

    private Scope scope(Authentication actor, String patientId, String hospitalCode) {
        MmseAccess provider = access.getIfAvailable();
        if (provider == null || actor == null || !actor.isAuthenticated()) {
            throw MmseFailure.missing();
        }
        Scope scope = provider.lookup(actor, patientId).orElseThrow(MmseFailure::missing);
        if (!scope.allows(Action.READ) || (hospitalCode != null && !hospitalCode.equals(scope.hospitalCode()))) {
            throw MmseFailure.missing();
        }
        return scope;
    }

    private static void require(Scope scope, Action action) {
        if (!scope.allows(action)) {
            throw MmseFailure.forbidden();
        }
    }

    private static void checkRevision(Long expected, Record record) {
        if (expected == null || expected < 0) {
            throw MmseFailure.invalid();
        }
        if (expected != record.revision()) {
            throw MmseFailure.revision();
        }
    }

    private static boolean editable(Record record) {
        return "DRAFT".equals(record.status()) || "RETURNED".equals(record.status());
    }

    private static List<String> editableFields(Record record, Scope scope, Map<String, Entry> values) {
        return editable(record) ? MmseFields.FIELDS.stream()
                .filter(field -> field.type() != MmseFields.Type.DERIVED && scope.canAssess(field.permissionFieldId()))
                .filter(field -> field.applicable(values))
                .map(MmseFields.Field::fieldId).toList() : List.of();
    }

    private static Map<String, Object> fieldConfig(Field field, Map<String, Entry> values) {
        var config = new LinkedHashMap<String, Object>();
        config.put("fieldId", field.fieldId());
        config.put("type", field.type().name());
        config.put("occurrenceKey", MmseFields.DEFAULT);
        config.put("answerStates", field.answerStates());
        config.put("requiredOnSubmit", field.type() == MmseFields.Type.SCORE);
        config.put("applicable", field.applicable(values));
        if (field.type() == MmseFields.Type.BOOLEAN) {
            config.put("label", "已实际重复呈现");
        }
        if (field.conditionFieldId() != null) {
            config.put("displayCondition", Map.of("fieldId", field.conditionFieldId(),
                    "occurrenceKey", MmseFields.DEFAULT, "operator", "EQUALS", "value", true));
        }
        return config;
    }

    private static LinkedHashMap<String, Entry> draftValues(Record record) {
        var values = byId(record.draft());
        for (Field field : MmseFields.RETRIES) {
            Entry retry = values.get(field.fieldId());
            // Older drafts had no control field. An actual recorded repeat is evidence of presentation.
            if (retry != null && "ANSWERED".equals(retry.answerState()) && field.accepts(retry)) {
                String control = field.conditionFieldId();
                values.putIfAbsent(control, new Entry(control, MmseFields.DEFAULT, "ANSWERED",
                        JsonNodeFactory.instance.booleanNode(true)));
            }
        }
        applyRetryConditions(values, Map.of());
        return values;
    }

    private static void applyRetryConditions(Map<String, Entry> values, Map<String, Entry> changes) {
        for (Field field : MmseFields.RETRIES) {
            String id = field.fieldId();
            Entry retry = values.get(id);
            if (!field.applicable(values)) {
                if (changes.containsKey(id)) {
                    throw MmseFailure.validation(List.of(fieldError(id, "实际重复呈现后才可填写")));
                }
                if (retry != null) {
                    values.put(id, new Entry(id, MmseFields.DEFAULT, "NOT_APPLICABLE", null));
                }
            } else if (retry != null && "NOT_APPLICABLE".equals(retry.answerState())) {
                values.put(id, unanswered(id));
            }
        }
    }

    private static Entry unanswered(String fieldId) {
        return new Entry(fieldId, MmseFields.DEFAULT, "UNANSWERED", null);
    }

    private static void validateChanges(List<Entry> changes, boolean scores, Scope scope, Map<String, Entry> result) {
        if (changes == null) {
            return;
        }
        for (Entry entry : changes) {
            if (entry == null || entry.fieldId() == null) {
                throw MmseFailure.invalid();
            }
            var field = MmseFields.field(entry.fieldId());
            if (field == null || field.score() != scores || field.type() == MmseFields.Type.DERIVED) {
                throw MmseFailure.validation(List.of(fieldError(entry.fieldId(), "字段不可在该分组写入")));
            }
            if (!scope.canAssess(field.permissionFieldId())) {
                throw MmseFailure.forbidden();
            }
            if (!field.accepts(entry) || "NOT_APPLICABLE".equals(entry.answerState())
                    || result.putIfAbsent(entry.fieldId(), entry) != null) {
                throw MmseFailure.validation(List.of(fieldError(entry.fieldId(), "值、缺失状态或实例不合法")));
            }
        }
    }

    private static FieldError fieldError(String fieldId, String message) {
        return new FieldError(fieldId, MmseFields.DEFAULT, null, message);
    }

    private static LinkedHashMap<String, Entry> byId(List<Entry> entries) {
        var result = new LinkedHashMap<String, Entry>();
        entries.forEach(entry -> result.put(entry.fieldId(), entry));
        return result;
    }

    private static List<Entry> completeValues(List<Entry> entries) {
        List<Entry> numeric = entries.stream().filter(entry -> MmseFields.field(entry.fieldId()).type() == MmseFields.Type.SCORE)
                .filter(entry -> "ANSWERED".equals(entry.answerState())).toList();
        if (numeric.size() != MmseFields.ITEMS.size()) {
            return entries;
        }
        var result = new ArrayList<>(entries);
        result.add(Entry.total(numeric.stream().mapToInt(entry -> entry.value().asInt()).sum()));
        return result;
    }

    private static Map<String, Object> groups(List<Entry> entries, Scope scope) {
        var answers = new ArrayList<Entry>();
        var scores = new ArrayList<Entry>();
        for (Entry entry : entries) {
            Field field = MmseFields.field(entry.fieldId());
            if (scope.readableFields().contains(field.permissionFieldId())) {
                (field.score() ? scores : answers).add(entry);
            }
        }
        return Map.of("answers", answers, "scores", scores);
    }

    private static Map<String, Object> summary(String recordId, String status, long revision) {
        var result = new LinkedHashMap<String, Object>();
        result.put("recordId", recordId);
        result.put("scaleCode", MmseFields.SCALE);
        result.put("scaleVersion", MmseFields.VERSION);
        result.put("ruleVersion", MmseFields.RULE);
        result.put("status", status);
        result.put("revision", revision);
        return result;
    }

    private static Map<String, Object> submitted(Record record, String submissionId, long revision) {
        return Map.of("recordId", record.id(), "submissionId", submissionId, "status", "PENDING_REVIEW", "revision", revision);
    }

    private static Map<String, Object> reviewed(Record record, String submissionId, String reviewId,
                                                String status, long revision) {
        return Map.of("recordId", record.id(), "submissionId", submissionId, "reviewId", reviewId,
                "status", status, "revision", revision);
    }
}
