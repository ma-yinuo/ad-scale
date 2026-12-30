package org.adscale.records;

import java.time.OffsetDateTime;
import java.time.LocalDate;
import java.time.Period;
import java.time.Instant;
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
import org.springframework.web.multipart.MultipartFile;

import org.adscale.assessments.AssessmentDates;
import org.adscale.assessments.MmseAccess;
import org.adscale.assessments.MmseAccess.Action;
import org.adscale.assessments.MmseAccess.Scope;
import org.adscale.attachments.AttachmentStore;
import org.adscale.attachments.AttachmentStore.Metadata;
import org.adscale.auth.AccessGuard;
import org.adscale.records.MmseFailure.FieldError;
import org.adscale.records.MmseFields.Entry;
import org.adscale.records.MmseFields.Field;
import org.adscale.records.MmseStore.Record;
import org.adscale.records.MmseStore.Submission;
import org.adscale.records.ScaleCatalog.Scale;
import tools.jackson.databind.node.JsonNodeFactory;

@Service
public class MmseService {
    private final MmseStore store;
    private final ObjectProvider<MmseAccess> access;
    private final AccessGuard guard;
    private final ScaleCatalog catalog;
    private final AttachmentStore attachments;
    private final SpeechClient speech;

    MmseService(MmseStore store, ObjectProvider<MmseAccess> access, AccessGuard guard,
                ScaleCatalog catalog, AttachmentStore attachments, SpeechClient speech) {
        this.attachments = attachments;
        this.speech = speech;
        this.store = store;
        this.access = access;
        this.guard = guard;
        this.catalog = catalog;
    }

    record ScaleSelection(String scaleCode, String scaleVersion) {}
    record ReusedField(String sourceRecordId, String fieldId) {}
    record CreateRequest(OffsetDateTime assessedAt, List<String> confirmedProfileFields, List<ScaleSelection> scales,
                         List<ReusedField> reusedFields) {}
    record SaveRequest(Long expectedRevision, List<Entry> changes, List<Entry> scoreChanges) {}
    record SubmitRequest(Long expectedRevision) {}
    record ReviewRequest(Long expectedRevision, String decision, String reason, String selectedOccurrenceKey) {}
    record Result(boolean created, Map<String, Object> body) {}

    @Transactional
    public Map<String, Object> create(Authentication actor, String patientId, CreateRequest request) {
        int reportingYear = request.assessedAt() == null ? 0
                : AssessmentDates.reportingDate(request.assessedAt().toInstant()).getYear();
        if (reportingYear < 1000 || reportingYear > 9999) {
            throw MmseFailure.parameter("assessedAt", "请提供有效的带时区偏移评估时间");
        }
        if (request.scales() == null || request.scales().isEmpty() || request.scales().size() > 5) {
            throw MmseFailure.parameter("scales", "请选择一至五种量表版本");
        }
        var selected = new LinkedHashMap<String, Scale>();
        var authorizations = new LinkedHashMap<String, Scope>();
        for (ScaleSelection selection : request.scales()) {
            Scale scale = selection == null ? null : catalog.find(selection.scaleCode(), selection.scaleVersion());
            if (scale == null || selected.putIfAbsent(scale.code(), scale) != null) {
                throw MmseFailure.parameter("scales", "量表版本不可用或重复选择");
            }
            Scope permission = scope(actor, patientId, scale);
            require(permission, Action.CREATE);
            authorizations.put(scale.code(), permission);
        }
        Scope scope = authorizations.sequencedValues().getFirst();
        Instant assessedAt = request.assessedAt().toInstant();
        LocalDate day = AssessmentDates.reportingDate(assessedAt);
        var profile = guard.assessmentProfile(patientId, scope).orElse(null);
        LocalDate birth = profile == null ? null : profile.birthDate();
        Integer age = birth == null || birth.isAfter(day) ? null : Period.between(birth, day).getYears();
        var confirmed = request.confirmedProfileFields() == null ? List.<String>of() : request.confirmedProfileFields();
        if (confirmed.stream().anyMatch(field -> !"birthDate".equals(field) && !"age".equals(field))
                || new LinkedHashSet<>(confirmed).size() != confirmed.size()) {
            throw MmseFailure.parameter("confirmedProfileFields", "仅支持分别确认出生日期和评估年龄");
        }
        if (!confirmed.isEmpty()) require(scope, Action.READ_PROFILE);
        var profileSnapshot = new LinkedHashMap<String, Object>();
        var drafts = new LinkedHashMap<String, LinkedHashMap<String, Entry>>();
        var sources = new LinkedHashMap<String, LinkedHashMap<String, Object>>();
        selected.keySet().forEach(code -> {
            drafts.put(code, new LinkedHashMap<>());
            sources.put(code, new LinkedHashMap<>());
        });
        for (String field : confirmed) {
            boolean isAge = "age".equals(field);
            if (age == null || (isAge && age > 120)) {
                throw MmseFailure.parameter("confirmedProfileFields", "所选档案字段不可用");
            }
            Object value = isAge ? age : birth.toString();
            var source = Map.of("value", value, "source", "PATIENT_PROFILE", "sourceRevision", profile.revision(),
                    "capturedAt", Instant.now().toString());
            profileSnapshot.put(field, source);
            if (selected.containsKey("DEMOGRAPHICS")) {
                String fieldId = isAge ? "demographics.a2" : "demographics.a3";
                Entry entry = new Entry(fieldId, MmseFields.DEFAULT, "ANSWERED", isAge
                        ? JsonNodeFactory.instance.numberNode(age) : JsonNodeFactory.instance.stringNode(birth.toString()));
                drafts.get("DEMOGRAPHICS").put(fieldId, entry);
                sources.get("DEMOGRAPHICS").put(fieldId, source);
            }
        }
        Scale demographics = selected.get("DEMOGRAPHICS");
        if (demographics != null) {
            var values = drafts.get("DEMOGRAPHICS");
            var origins = sources.get("DEMOGRAPHICS");
            boolean requiresSnapshot = List.of("demographics.a1", "demographics.a10").stream().anyMatch(id -> {
                Field f = demographics.field(id);
                return f != null && f.profileSnapshot() && f.required() && !answered(values.get(id));
            });
            if (requiresSnapshot && !authorizations.get("DEMOGRAPHICS").allows(Action.READ_PROFILE)) {
                throw MmseFailure.forbidden();
            }
            if (profile != null && authorizations.get("DEMOGRAPHICS").allows(Action.READ_PROFILE)) {
                captureProfileChoice(demographics, values, origins, "demographics.a1", profile.gender(), profile.revision());
                captureProfileChoice(demographics, values, origins, "demographics.a10", profile.caseSource(), profile.revision());
            }
            validateRequiredProfileSnapshots(demographics, values);
        }
        copyReusedFields(actor, patientId, scope, assessedAt, request.reusedFields(), selected, drafts, sources);
        String assessmentId = UUID.randomUUID().toString();
        store.createAssessment(assessmentId, patientId, request.assessedAt(), scope.hospitalCode(),
                scope.publicPatientId(), profileSnapshot, age, actor.getName());
        var records = new ArrayList<Map<String, Object>>();
        for (Scale scale : selected.values()) {
            var values = drafts.get(scale.code());
            applyConditions(scale, values, values);
            validateContext(values, day, age, birth);
            String recordId = UUID.randomUUID().toString();
            store.createRecord(assessmentId, recordId, scale, List.copyOf(values.values()),
                    sources.get(scale.code()), actor.getName());
            records.add(summary(scale, recordId, "DRAFT", 0));
        }
        return Map.of("assessmentId", assessmentId, "records", records);
    }

    private static void captureProfileChoice(Scale scale, Map<String, Entry> values,
                                             Map<String, Object> sources, String id, String raw, long revision) {
        Field field = scale.field(id);
        if (field == null || !field.profileSnapshot() || raw == null || !field.spec().options().containsKey(raw)) return;
        var value = MmseFields.canonicalChoice(JsonNodeFactory.instance.stringNode(raw));
        values.put(id, new Entry(id, MmseFields.DEFAULT, "ANSWERED", value));
        sources.put(id, Map.of("value", value, "source", "PATIENT_PROFILE", "sourceRevision", revision,
                "capturedAt", Instant.now().toString()));
    }

    private void copyReusedFields(Authentication actor, String patientId, Scope scope, Instant assessedAt,
                                  List<ReusedField> requested, Map<String, Scale> selected,
                                  Map<String, LinkedHashMap<String, Entry>> drafts,
                                  Map<String, LinkedHashMap<String, Object>> sources) {
        if (requested == null) return;
        if (requested.size() > 12) throw MmseFailure.invalid();
        for (ReusedField reuse : requested) {
            if (reuse == null || reuse.fieldId() == null || reuse.sourceRecordId() == null) throw MmseFailure.invalid();
            Record source = load(reuse.sourceRecordId(), false);
            Scope sourceScope = recordScope(actor, source);
            if (!patientId.equals(source.patientId()) || !scope.hospitalCode().equals(source.hospitalCode())
                    || !scope.publicPatientId().equals(source.publicPatientId())) throw MmseFailure.missing();
            Scale scale = selected.get(source.scaleCode());
            Field field = scale == null ? null : scale.field(reuse.fieldId());
            if (field == null || field.type() == MmseFields.Type.ATTACHMENT
                    || field.spec() == null || !Boolean.TRUE.equals(field.spec().reusable())
                    || !scale.version().equals(source.scaleVersion()) || !scale.ruleVersion().equals(source.ruleVersion())
                    || !"APPROVED".equals(source.status()) || !source.assessedAt().isBefore(assessedAt)) {
                throw MmseFailure.parameter("reusedFields", "仅可复用同版本、已通过的既往允许字段");
            }
            if (!canRead(field, sourceScope)) throw MmseFailure.missing();
            Submission snapshot = store.latest(source).orElseThrow(MmseFailure::state);
            Entry entry = byId(snapshot.snapshot()).get(reuse.fieldId());
            if (!"APPROVE".equals(snapshot.decision()) || entry == null || !"ANSWERED".equals(entry.answerState())
                    || !field.accepts(entry) || drafts.get(scale.code()).putIfAbsent(entry.fieldId(), entry) != null) {
                throw MmseFailure.parameter("reusedFields", "所选旧值无效或重复");
            }
            sources.get(scale.code()).put(entry.fieldId(), Map.of("source", "APPROVED_ASSESSMENT", "value", entry.value(),
                    "recordId", source.id(), "submissionId", snapshot.id(), "assessedAt", source.assessedAt().toString(),
                    "capturedAt", Instant.now().toString()));
        }
    }

    @Transactional(readOnly = true)
    public Map<String, Object> detail(Authentication actor, String recordId) {
        Record record = load(recordId, false);
        Scope scope = recordScope(actor, record);
        Scale scale = bound(record);
        var result = summary(scale, record.id(), record.status(), record.revision());
        var values = draftValues(scale, record);
        var derived = scale.derive(values);
        var entries = derived.entries();
        result.putAll(groups(scale, entries, scope));
        addReference(result, scale, entries);
        addScoreNotes(result, derived.notes());
        result.put("assessmentId", record.assessmentId());
        if ("RETURNED".equals(record.status())) {
            store.latest(record).filter(submission -> "RETURN".equals(submission.decision()))
                    .ifPresent(submission -> result.put("returnReview", Map.of(
                            "reason", submission.reason(), "reviewedBy", submission.reviewedBy())));
        }
        if (scope.allows(Action.READ_PROFILE)) result.put("profileSnapshot", record.profileSnapshot());
        var visibleSources = new LinkedHashMap<String, Object>();
        for (Field field : scale.fields()) {
            if (canRead(field, scope) && record.reuseSources().has(field.fieldId())) {
                visibleSources.put(field.fieldId(), record.reuseSources().get(field.fieldId()));
            }
        }
        result.put("reuseSources", visibleSources);
        var effective = new LinkedHashSet<String>();
        effective.add("READ");
        List<String> editableFields = editableFields(scale, record, scope, values, actor.getName());
        for (String fieldId : editableFields) {
            Field field = scale.field(fieldId);
            if (field == null) continue;
            if (field.type() == MmseFields.Type.ATTACHMENT) {
                effective.add(Action.ASSESS_EVIDENCE.name());
            } else if (scale.mmse() || field.requiresAssess()) {
                effective.add(Action.ASSESS.name());
            } else {
                effective.add(Action.EDIT.name());
            }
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
        Scale scale = bound(record);
        var result = summary(scale, record.id(), record.status(), record.revision());
        var values = draftValues(scale, record);
        result.put("fields", scale.fields().stream().filter(field -> canRead(field, scope))
                .flatMap(field -> scale.occurrences(field).stream()
                        .map(occurrence -> fieldConfig(field, values, occurrence,
                                mayRateOccurrence(scale, values, occurrence, actor.getName()))))
                .toList());
        result.put("editableFieldIds", editableFields(scale, record, scope, values, actor.getName()));
        return result;
    }

    @Transactional
    public Map<String, Object> save(Authentication actor, String recordId, SaveRequest request) {
        Record record = load(recordId, true);
        Scope scope = recordScope(actor, record);
        Scale scale = bound(record);
        if (!scope.allows(Action.EDIT) && !scope.allows(Action.ASSESS)
                && !(scope.allows(Action.ASSESS_EVIDENCE) && hasAttachment(scale))) {
            throw MmseFailure.forbidden();
        }
        if (!editable(record)) {
            throw MmseFailure.state();
        }
        checkRevision(request.expectedRevision(), record);
        var values = draftValues(scale, record);
        var changes = new LinkedHashMap<String, Entry>();
        validateChanges(scale, request.changes(), false, scope, values, changes, actor.getName());
        validateChanges(scale, request.scoreChanges(), true, scope, values, changes, actor.getName());
        if (changes.isEmpty()) {
            throw MmseFailure.invalid();
        }
        var before = byId(scale.withTotal(byId(record.draft())));
        values.putAll(changes);
        applyConditions(scale, values, changes);
        validateContext(values, record.assessmentDate(), effectiveAge(record), effectiveBirthDate(record, scope));
        ScaleRules.validate(scale, values);
        verifyEvidence(record, scale, changes);
        var draft = List.copyOf(values.values());
        var derived = scale.derive(values);
        var after = byId(derived.entries());
        var affected = new LinkedHashSet<>(before.keySet());
        affected.addAll(after.keySet());
        affected.removeIf(id -> Objects.equals(before.get(id), after.get(id)));
        store.save(record, draft, affected.stream().filter(before::containsKey).map(before::get).toList(),
                affected.stream().filter(after::containsKey).map(after::get).toList(), actor.getName());
        affected.addAll(changes.keySet());
        var result = summary(scale, record.id(), record.status(), record.revision() + 1);
        result.putAll(groups(scale, affected.stream().map(id -> {
            Entry current = after.get(id);
            if (current != null) return current;
            Entry previous = before.get(id);
            return new Entry(previous.fieldId(), previous.occurrenceKey(), "UNANSWERED", null);
        }).toList(), scope));
        addReference(result, scale, List.copyOf(after.values()));
        addScoreNotes(result, derived.notes());
        result.put("editableFieldIds", editableFields(scale, record, scope, values, actor.getName()));
        return result;
    }

    @Transactional
    public Result submit(Authentication actor, String recordId, SubmitRequest request) {
        Record record = load(recordId, true);
        Scope scope = recordScope(actor, record);
        Scale scale = bound(record);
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
        Map<String, Entry> answers = draftValues(scale, record);
        backfillMissingProfileSnapshots(record, scale, scope, answers, actor.getName());
        requireComplete(scale, answers);
        String submissionId = UUID.randomUUID().toString();
        validateContext(answers, record.assessmentDate(), effectiveAge(record), effectiveBirthDate(record, scope));
        ScaleRules.validate(scale, answers);
        verifyEvidence(record, scale, answers);
        store.submit(record, submissionId, scale.withTotal(answers), actor.getName());
        return new Result(true, submitted(record, submissionId, record.revision() + 1));
    }

    static void requireComplete(Scale scale, Map<String, Entry> answers) {
        List<FieldError> missing = scale.fields().stream()
                .filter(field -> field.required() && field.applicable(answers))
                .flatMap(field -> scale.occurrences(field).stream()
                        .filter(occurrence -> {
                            Entry answer = answers.get(Entry.key(field.fieldId(), occurrence));
                            return answer == null || "UNANSWERED".equals(answer.answerState());
                        })
                        .map(occurrence -> new FieldError(field.fieldId(), occurrence, null, "请填写当前适用的必填字段")))
                .toList();
        if (!missing.isEmpty()) {
            throw MmseFailure.validation(missing);
        }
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
        Scale scale = bound(record);
        result.putAll(groups(scale, submission.snapshot(), scope));
        addReference(result, scale, submission.snapshot());
        addScoreNotes(result, scale.derive(byId(submission.snapshot())).notes());
        if (submission.reviewId() != null) {
            var review = new LinkedHashMap<String, Object>();
            review.put("reviewId", submission.reviewId());
            review.put("decision", submission.decision());
            review.put("reason", submission.reason());
            if (submission.selectedOccurrence() != null) {
                review.put("selectedOccurrenceKey", submission.selectedOccurrence());
            }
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
        Scale scale = bound(record);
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
        boolean selectsRating = approves && scale.multiRater();
        String selectedOccurrence = request.selectedOccurrenceKey();
        if (selectsRating ? selectedOccurrence == null || !scale.occurrences().contains(selectedOccurrence)
                : selectedOccurrence != null) {
            throw MmseFailure.parameter("selectedOccurrenceKey", "仅双评定量表复核通过时选择一份评定");
        }
        boolean needsReason = !approves || selectsRating;
        if (needsReason ? reason.isEmpty() || reason.length() > 1000 : !reason.isEmpty()) {
            throw MmseFailure.parameter("reason", selectsRating ? "采用双评定结果时须填写原因，长度为 1 至 1000 字符"
                    : "仅退回时填写原因，长度为 1 至 1000 字符");
        }
        String status = approves ? "APPROVED" : "RETURNED";
        String storedReason = needsReason ? reason : null;
        if (status.equals(record.status()) && request.decision().equals(submission.decision())
                && Objects.equals(storedReason, submission.reason())
                && Objects.equals(selectedOccurrence, submission.selectedOccurrence())
                && actor.getName().equals(submission.reviewedBy())
                && Objects.equals(request.expectedRevision(), record.revision() - 1)
                && record.revision() == submission.sourceRevision() + 2) {
            return new Result(false, reviewed(record, submission.id(), submission.reviewId(), status, record.revision()));
        }
        if (!"PENDING_REVIEW".equals(record.status()) || submission.reviewId() != null) {
            throw MmseFailure.state();
        }
        checkRevision(request.expectedRevision(), record);
        if (approves) verifyEvidence(record, scale, byId(submission.snapshot()));
        String reviewId = UUID.randomUUID().toString();
        store.review(record, submission, reviewId, request.decision(), storedReason, selectedOccurrence, status, actor.getName());
        if (approves) {
            var effective = selectsRating ? submission.snapshot().stream()
                    .filter(entry -> selectedOccurrence.equals(entry.occurrenceKey())).toList() : submission.snapshot();
            store.publish(record, scale, effective);
        }
        return new Result(true, reviewed(record, submission.id(), reviewId, status, record.revision() + 1));
    }

    private Record load(String recordId, boolean lock) {
        return store.find(recordId, lock).orElseThrow(MmseFailure::missing);
    }

    private Scope recordScope(Authentication actor, Record record) {
        Scale scale = catalog.find(record.scaleCode(), record.scaleVersion());
        var fields = scale == null ? List.<String>of() : scale.fields().stream().map(Field::fieldId).toList();
        Scope current = scope(actor, record.patientId(), record.scaleCode(), fields);
        if (!record.publicPatientId().equals(current.publicPatientId()) || !record.hospitalCode().equals(current.hospitalCode())) {
            throw MmseFailure.missing();
        }
        return current;
    }

    private Scale bound(Record record) {
        Scale scale = catalog.find(record.scaleCode(), record.scaleVersion());
        if (scale == null || !scale.ruleVersion().equals(record.ruleVersion())) throw MmseFailure.configuration();
        return scale;
    }

    private Scope scope(Authentication actor, String patientId, Scale scale) {
        return scope(actor, patientId, scale.code(), scale.fields().stream().map(Field::fieldId).toList());
    }

    private Scope scope(Authentication actor, String patientId, String scaleCode, List<String> fields) {
        MmseAccess provider = access.getIfAvailable();
        if (provider == null || actor == null || !actor.isAuthenticated()) {
            throw MmseFailure.missing();
        }
        Scope scope = (MmseFields.SCALE.equals(scaleCode) ? provider.lookup(actor, patientId)
                : guard.ordinaryScaleScope(actor, patientId, scaleCode, fields)).orElseThrow(MmseFailure::missing);
        if (!scope.allows(Action.READ)) {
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

    private static boolean canRead(Field field, Scope scope) {
        if (field.profileOnly()) return false;
        return field.type() == MmseFields.Type.ATTACHMENT
                ? scope.allows(Action.READ_EVIDENCE) || (field.attachmentKind() == MmseFields.AttachmentKind.VIDEO
                        && scope.readableFields().contains(field.permissionFieldId()))
                : scope.readableFields().contains(field.permissionFieldId());
    }

    private static Action writeAction(Scale scale) {
        return scale.mmse() || scale.professionalRatings() ? Action.ASSESS : Action.EDIT;
    }

    private static boolean canWrite(Scale scale, Field field, Scope scope) {
        if (field.type() == MmseFields.Type.DERIVED || field.profileOnly() || field.profileSnapshot()) return false;
        if (field.spec() != null && Boolean.TRUE.equals(field.spec().readOnly())) return false;
        if (field.spec() != null && Boolean.TRUE.equals(field.spec().doctorOnly())
                && scope.role() != MmseAccess.Role.DOCTOR) return false;
        if (field.type() == MmseFields.Type.ATTACHMENT) {
            return scope.allows(Action.ASSESS_EVIDENCE) || (field.attachmentKind() == MmseFields.AttachmentKind.VIDEO
                    && scope.canEdit(field.permissionFieldId()));
        }
        return scale.mmse() || field.requiresAssess()
                ? scope.canAssess(field.permissionFieldId()) : scope.canEdit(field.permissionFieldId());
    }

    private static void validateRequiredProfileSnapshots(Scale scale, Map<String, Entry> values) {
        var missing = new ArrayList<FieldError>();
        for (String id : List.of("demographics.a1", "demographics.a10")) {
            Field field = scale.field(id);
            if (field != null && field.profileSnapshot() && field.required() && !answered(values.get(id))) {
                String label = "demographics.a1".equals(id) ? "性别" : "病例来源";
                missing.add(fieldError(id, "请先在患者档案中完善" + label));
            }
        }
        if (!missing.isEmpty()) {
            throw MmseFailure.validation(missing);
        }
    }

    private void backfillMissingProfileSnapshots(Record record, Scale scale, Scope scope,
                                                 Map<String, Entry> answers, String account) {
        if (!"DEMOGRAPHICS".equals(scale.code()) || !scope.allows(Action.READ_PROFILE)) {
            return;
        }
        boolean needsA1 = needsProfileBackfill(scale, answers, "demographics.a1");
        boolean needsA10 = needsProfileBackfill(scale, answers, "demographics.a10");
        if (!needsA1 && !needsA10) {
            return;
        }
        var profile = guard.assessmentProfile(record.patientId(), scope).orElse(null);
        if (profile == null) {
            return;
        }
        var origins = new LinkedHashMap<String, Object>();
        if (needsA1) {
            captureProfileChoice(scale, answers, origins, "demographics.a1", profile.gender(), profile.revision());
        }
        if (needsA10) {
            captureProfileChoice(scale, answers, origins, "demographics.a10", profile.caseSource(), profile.revision());
        }
        if (!origins.isEmpty()) {
            var mergedSources = new LinkedHashMap<String, Object>();
            if (record.reuseSources() != null && record.reuseSources().isObject()) {
                record.reuseSources().properties().forEach(entry -> mergedSources.put(entry.getKey(), entry.getValue()));
            }
            mergedSources.putAll(origins);
            store.backfillDraftAndSources(record.id(), List.copyOf(answers.values()), mergedSources, account);
        }
    }

    private static boolean needsProfileBackfill(Scale scale, Map<String, Entry> answers, String fieldId) {
        Field field = scale.field(fieldId);
        return field != null && field.profileSnapshot() && field.required() && !answered(answers.get(fieldId));
    }

    private Integer effectiveAge(Record record) {
        if (record.ageAtAssessment() != null) {
            return record.ageAtAssessment();
        }
        var demo = byId(store.findDemographicsEntries(record.assessmentId()).orElse(List.of()));
        return demographicsAge(demo, record.assessmentDate());
    }

    static Integer demographicsAge(Map<String, Entry> demo, LocalDate day) {
        Entry a2 = demo.get("demographics.a2");
        if (answered(a2) && a2.value() != null && a2.value().isInt()) {
            return a2.value().asInt();
        }
        LocalDate birth = demographicsBirth(demo);
        return birth == null || day == null || birth.isAfter(day) ? null : Period.between(birth, day).getYears();
    }

    static LocalDate demographicsBirth(Map<String, Entry> demo) {
        Entry a3 = demo.get("demographics.a3");
        if (answered(a3) && a3.value() != null) {
            try {
                return LocalDate.parse(a3.value().asString());
            } catch (RuntimeException ignored) {
                // 允许历史档案回退到其他出生日期来源。
            }
        }
        return null;
    }

    private static List<String> editableFields(Scale scale, Record record, Scope scope, Map<String, Entry> values,
                                               String account) {
        boolean hasInstance = scale.occurrences().stream().anyMatch(occurrence -> mayRateOccurrence(scale, values, occurrence, account));
        return editable(record) && hasInstance ? scale.fields().stream()
                .filter(field -> canWrite(scale, field, scope))
                .filter(field -> field.applicable(values))
                .map(MmseFields.Field::fieldId).toList() : List.of();
    }

    private static Map<String, Object> fieldConfig(Field field, Map<String, Entry> values, String occurrence,
                                                   boolean mayRate) {
        var config = new LinkedHashMap<String, Object>();
        config.put("fieldId", field.fieldId());
        config.put("type", field.type().name());
        config.put("occurrenceKey", occurrence);
        if (!MmseFields.DEFAULT.equals(occurrence)) {
            String section = switch (occurrence) {
                case "rater-1" -> "评定一";
                case "rater-2" -> "评定二";
                case "trial-1" -> "第 1 遍";
                case "trial-2" -> "第 2 遍";
                case "trial-3" -> "第 3 遍";
                default -> occurrence;
            };
            config.put("section", section);
        }
        if (!mayRate || field.type() == MmseFields.Type.DERIVED
                || (field.spec() != null && Boolean.TRUE.equals(field.spec().readOnly()))) config.put("readOnly", true);
        config.put("answerStates", field.answerStates());
        config.put("requiredOnSubmit", field.required());
        config.put("applicable", field.applicable(values));
        if (field.profileSnapshot()) config.put("readOnly", true);
        if (field.type() == MmseFields.Type.BOOLEAN) {
            config.put("label", "已实际重复呈现");
        }
        if (field.type() == MmseFields.Type.ATTACHMENT) {
            config.put("label", "临摹作答附件");
            config.put("attachmentKind", field.attachmentKind().name());
        }
        if (field.spec() != null) {
            config.put("label", field.spec().label());
            config.put("source", field.spec().source());
            if (field.type() == MmseFields.Type.CHOICES) {
                config.put("options", field.spec().options().entrySet().stream().map(option -> {
                    Object code = option.getKey().matches("0|[1-9][0-9]{0,8}")
                            ? Integer.parseInt(option.getKey()) : option.getKey();
                    return Map.of("value", code, "label", option.getValue(),
                            "exclusive", code.equals(field.spec().exclusiveOption()));
                }).toList());
            } else if (field.spec().options() != null) {
                config.put("options", field.spec().options());
            }
            if (field.spec().min() != null) {
                config.put("minimum", field.spec().min());
                config.put("maximum", field.spec().max());
            }
            if (field.spec().maxLength() != null) {
                config.put("maxLength", field.spec().maxLength());
            }
            if (field.spec().maxItems() != null) {
                config.put("maxItems", field.spec().maxItems());
            }
        }
        if (field.conditionFieldId() != null) {
            var allowedValues = field.conditionValues();
            if (field.spec() != null && field.spec().when() != null && Boolean.TRUE.equals(field.spec().when().isNull())) {
                config.put("displayCondition", Map.of("fieldId", field.conditionFieldId(),
                        "occurrenceKey", MmseFields.DEFAULT, "operator", "IS_NULL"));
            } else if (allowedValues != null) {
                config.put("displayCondition", Map.of("fieldId", field.conditionFieldId(),
                        "occurrenceKey", MmseFields.DEFAULT, "operator", "IN", "values", allowedValues));
            } else {
                config.put("displayCondition", Map.of("fieldId", field.conditionFieldId(),
                        "occurrenceKey", MmseFields.DEFAULT, "operator", "EQUALS", "value", field.conditionValue()));
            }
        }
        return config;
    }

    private static LinkedHashMap<String, Entry> draftValues(Scale scale, Record record) {
        return draftValues(scale, record.draft());
    }

    static LinkedHashMap<String, Entry> draftValues(Scale scale, List<Entry> draft) {
        var values = byId(draft);
        for (Field field : scale.mmse() ? MmseFields.RETRIES : scale.fields()) {
            if (field.conditionFieldId() == null) continue;
            Field controlField = scale.field(field.conditionFieldId());
            if (controlField == null || controlField.type() != MmseFields.Type.BOOLEAN) continue;
            Entry retry = values.get(field.fieldId());
            // Older drafts had no control field. An actual recorded value is evidence of presentation.
            if (retry != null && "ANSWERED".equals(retry.answerState()) && field.accepts(retry)) {
                String control = field.conditionFieldId();
                values.putIfAbsent(control, new Entry(control, MmseFields.DEFAULT, "ANSWERED",
                        JsonNodeFactory.instance.booleanNode(true)));
            }
        }
        applyConditions(scale, values, Map.of());
        return values;
    }

    private static void applyConditions(Scale scale, Map<String, Entry> values, Map<String, Entry> changes) {
        for (Field field : scale.fields()) {
            if (field.conditionFieldId() == null) continue;
            String id = field.fieldId();
            Entry retry = values.get(id);
            if (!field.applicable(values)) {
                if (changes.containsKey(id)) {
                    throw MmseFailure.validation(List.of(fieldError(id, "当前显示条件未满足")));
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

    private static boolean mayRateOccurrence(Scale scale, Map<String, Entry> values, String occurrence, String account) {
        if (!scale.multiRater()) return true;
        return values.values().stream().filter(entry -> entry.ratedBy() != null).allMatch(entry ->
                occurrence.equals(entry.occurrenceKey()) == account.equals(entry.ratedBy()));
    }

    private static void validateChanges(Scale scale, List<Entry> changes, boolean scores, Scope scope,
                                        Map<String, Entry> existing, Map<String, Entry> result, String account) {
        if (changes == null) {
            return;
        }
        for (Entry entry : changes) {
            if (entry == null || entry.fieldId() == null) {
                throw MmseFailure.invalid();
            }
            var field = scale.field(entry.fieldId());
            if (field == null || field.score() != scores || field.type() == MmseFields.Type.DERIVED) {
                throw MmseFailure.validation(List.of(fieldError(entry.fieldId(), "字段不可在该分组写入")));
            }
            if (!canWrite(scale, field, scope)) {
                throw MmseFailure.forbidden();
            }
            String occurrence = entry.occurrenceKey();
            if (occurrence == null || !scale.occurrences(field).contains(occurrence)) throw invalidEntry(entry);
            if (!mayRateOccurrence(scale, existing, occurrence, account)
                    || !mayRateOccurrence(scale, result, occurrence, account)) {
                throw MmseFailure.forbidden();
            }
            addValidated(field, entry, result, scale.multiRater() ? account : null);
        }
    }

    static void addValidated(Field field, Entry entry, Map<String, Entry> result) {
        addValidated(field, entry, result, null);
    }

    private static void addValidated(Field field, Entry entry, Map<String, Entry> result, String rater) {
        if (!field.accepts(entry) || "NOT_APPLICABLE".equals(entry.answerState())) throw invalidEntry(entry);
        var value = field.type() == MmseFields.Type.CHOICE && entry.value() != null
                ? MmseFields.canonicalChoice(entry.value()) : entry.value();
        Entry normalized = new Entry(entry.fieldId(), entry.occurrenceKey(), entry.answerState(), value, rater);
        if (result.putIfAbsent(entry.key(), normalized) != null) throw invalidEntry(entry);
    }

    private static MmseFailure invalidEntry(Entry entry) {
        return MmseFailure.validation(List.of(new FieldError(entry.fieldId(), entry.occurrenceKey(),
                null, "值、缺失状态或实例不合法")));
    }

    private static boolean hasAttachment(Scale scale) {
        return scale.fields().stream().anyMatch(field -> field.type() == MmseFields.Type.ATTACHMENT);
    }

    private Scale requireEvidenceWrite(Authentication actor, Record record) {
        Scope scope = recordScope(actor, record);
        Scale scale = bound(record);
        require(scope, Action.ASSESS_EVIDENCE);
        if (!editable(record)) throw MmseFailure.state();
        return scale;
    }

    @Transactional
    public Map<String, Object> uploadEvidence(Authentication actor, String recordId, MultipartFile file) {
        Record record = load(recordId, true);
        Scope scope = recordScope(actor, record);
        Scale scale = bound(record);
        EvidenceFile evidence = EvidenceFile.read(file);
        // Audio is record-level evidence and does not need an ATTACHMENT field; images still do.
        if (!evidence.audio() && scale.fields().stream().noneMatch(field ->
                field.type() == MmseFields.Type.ATTACHMENT && field.attachmentKind().accepts(evidence.mediaType()))) {
            throw MmseFailure.missing();
        }
        if (evidence.video()) {
            if (!scale.fields().stream().anyMatch(field -> field.type() == MmseFields.Type.ATTACHMENT
                    && field.attachmentKind().accepts(evidence.mediaType()) && canWrite(scale, field, scope))) {
                throw MmseFailure.forbidden();
            }
        } else {
            require(scope, Action.ASSESS_EVIDENCE);
        }
        if (!editable(record)) throw MmseFailure.state();
        if (evidence.video()) {
            if (attachments.countVideos(record.id()) >= EvidenceFile.MAX_VIDEO_PER_RECORD) {
                throw MmseFailure.parameter("file",
                        "一份记录最多上传 " + EvidenceFile.MAX_VIDEO_PER_RECORD + " 段视频");
            }
        } else if (evidence.audio()) {
            if (attachments.countAudio(record.id()) >= EvidenceFile.MAX_AUDIO_PER_RECORD) {
                throw MmseFailure.parameter("file",
                        "一份记录最多上传 " + EvidenceFile.MAX_AUDIO_PER_RECORD + " 段录音");
            }
        } else if (attachments.countImages(record.id()) >= EvidenceFile.MAX_IMAGES_PER_RECORD) {
            throw MmseFailure.parameter("file",
                    "一份记录最多上传 " + EvidenceFile.MAX_IMAGES_PER_RECORD + " 个证据文件");
        }
        return evidenceMetadata(attachments.save(record.id(), file.getOriginalFilename(), evidence.mediaType(),
                evidence.bytes(), actor.getName()));
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> attachments(Authentication actor, String recordId) {
        Record record = load(recordId, false);
        require(recordScope(actor, record), Action.READ_EVIDENCE);
        return attachments.forRecord(record.id()).stream().map(MmseService::evidenceMetadata).toList();
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> unreferencedEvidence(Authentication actor, String recordId) {
        Record record = load(recordId, false);
        Scale scale = requireEvidenceWrite(actor, record);
        var referenced = store.referencedEvidence(record, scale);
        return attachments.forRecord(record.id()).stream()
                .filter(item -> !referenced.contains(item.id()))
                .map(MmseService::evidenceMetadata).toList();
    }

    @Transactional
    public void discardEvidence(Authentication actor, String recordId, String id) {
        // Lock before the first read, just as save/submit/upload do. The list may already be stale.
        Record record = load(recordId, true);
        Scope scope = recordScope(actor, record);
        Scale scale = bound(record);
        var item = attachments.find(id).filter(m -> record.id().equals(m.recordId()))
                .orElseThrow(MmseFailure::missing);
        if (item.mediaType().startsWith("video/")) {
            if (!scale.fields().stream().anyMatch(field -> field.type() == MmseFields.Type.ATTACHMENT
                    && field.attachmentKind().accepts(item.mediaType()) && canWrite(scale, field, scope))) {
                throw MmseFailure.forbidden();
            }
            if (!editable(record)) throw MmseFailure.state();
        } else {
            requireEvidenceWrite(actor, record);
        }
        if (store.referencedEvidence(record, scale).contains(item.id())) throw MmseFailure.evidenceInUse();
        if (!attachments.discard(item)) throw MmseFailure.missing();
    }

    @Transactional(readOnly = true)
    public Map<String, Object> evidenceMetadata(Authentication actor, String id) {
        return evidenceMetadata(authorizedEvidence(actor, id));
    }

    record Evidence(String id, String mediaType, byte[] content) {}

    @Transactional(readOnly = true)
    public Evidence evidenceContent(Authentication actor, String id) {
        var item = authorizedEvidence(actor, id);
        return new Evidence(item.id(), item.mediaType(), attachments.read(item));
    }

    private Metadata authorizedEvidence(Authentication actor, String id) {
        var metadata = attachments.find(id).orElseThrow(MmseFailure::missing);
        Record record = load(metadata.recordId(), false);
        Scope scope = recordScope(actor, record);
        if (!scope.allows(Action.READ_EVIDENCE) && !bound(record).fields().stream().anyMatch(field ->
                field.type() == MmseFields.Type.ATTACHMENT && field.attachmentKind() == MmseFields.AttachmentKind.VIDEO
                        && field.attachmentKind().accepts(metadata.mediaType()) && canRead(field, scope))) {
            throw MmseFailure.forbidden();
        }
        return metadata;
    }

    private static Map<String, Object> evidenceMetadata(Metadata item) {
        return Map.of("attachmentId", item.id(), "recordId", item.recordId(),
                "mediaType", item.mediaType(), "byteCount", item.byteCount());
    }

    /** STT only returns text; the caller saves it as an answer through the normal answer endpoint. */
    public Map<String, Object> transcribe(Authentication actor, String recordId, byte[] audio, String contentType) {
        Record record = load(recordId, false);
        Scope scope = recordScope(actor, record);
        if (!canTranscribe(scope)) throw MmseFailure.forbidden();
        VoiceAudio voice = VoiceAudio.read(audio, contentType);
        try {
            SpeechClient.Result result = speech.transcribe(voice.bytes(), voice.mediaType());
            var response = new LinkedHashMap<String, Object>();
            response.put("text", result.text());
            response.put("language", result.language());
            response.put("durationSeconds", result.durationSeconds());
            response.put("provider", "faster-whisper");
            return response;
        } catch (SpeechClient.InvalidAudio failure) {
            throw MmseFailure.parameter("file", "音频无法解码，请重新录制");
        } catch (SpeechClient.TooLarge failure) {
            throw MmseFailure.tooLarge("音频超过大小或时长限制");
        } catch (SpeechClient.Unavailable failure) {
            throw MmseFailure.speechUnavailable();
        }
    }

    static boolean canTranscribe(Scope scope) {
        return scope.allows(Action.READ_EVIDENCE)
                && (scope.allows(Action.ASSESS_EVIDENCE) || scope.allows(Action.REVIEW));
    }

    private void verifyEvidence(Record record, Scale scale, Map<String, Entry> entries) {
        for (Entry entry : entries.values()) {
            Field field = scale.field(entry.fieldId());
            if (field == null || field.type() != MmseFields.Type.ATTACHMENT
                    || !"ANSWERED".equals(entry.answerState())) continue;
            var item = attachments.find(entry.value().asString())
                    .filter(metadata -> record.id().equals(metadata.recordId()))
                    .orElseThrow(() -> evidenceError(entry, "附件不存在或不属于此记录"));
            if (!field.attachmentKind().accepts(item.mediaType())) {
                throw evidenceError(entry, switch (field.attachmentKind()) {
                    case IMAGE -> "此字段仅接受 PNG 或 JPEG 图片";
                    case AUDIO -> "此字段仅接受录音";
                    case VIDEO -> "此字段仅接受 WebM 或 MP4 视频";
                });
            }
            attachments.read(item);
        }
    }

    private static MmseFailure evidenceError(Entry entry, String message) {
        return MmseFailure.validation(List.of(new FieldError(entry.fieldId(), entry.occurrenceKey(), null, message)));
    }

    private LocalDate effectiveBirthDate(Record record, Scope scope) {
        var snapBirth = record.profileSnapshot() == null ? null : record.profileSnapshot().path("birthDate").path("value");
        if (snapBirth != null && snapBirth.isString()) {
            try {
                return LocalDate.parse(snapBirth.asString());
            } catch (RuntimeException ignored) {
            }
        }
        var demo = byId(store.findDemographicsEntries(record.assessmentId()).orElse(List.of()));
        var birth = demographicsBirth(demo);
        if (birth != null) return birth;
        if (scope.allows(Action.READ_PROFILE)) {
            var profile = guard.assessmentProfile(record.patientId(), scope).orElse(null);
            if (profile != null && profile.birthDate() != null) {
                return profile.birthDate();
            }
        }
        return null;
    }

    static void validateContext(Map<String, Entry> values, LocalDate assessmentDate, Integer age, LocalDate birthDate) {
        Entry birth = values.get("demographics.a3");
        if (birth != null && "ANSWERED".equals(birth.answerState()) && LocalDate.parse(birth.value().asString()).isAfter(assessmentDate)) {
            throw MmseFailure.validation(List.of(fieldError(birth.fieldId(), "出生日期不晚于评估日期")));
        }
        Entry coverStart = values.get("cover.start_date");
        if (coverStart != null && "ANSWERED".equals(coverStart.answerState())) {
            LocalDate start = LocalDate.parse(coverStart.value().asString());
            if (start.isAfter(AssessmentDates.reportingDate(Instant.now()))) {
                throw MmseFailure.validation(List.of(fieldError(coverStart.fieldId(), "开始日期不晚于今天")));
            }
            if (birthDate != null && start.isBefore(birthDate)) {
                throw MmseFailure.validation(List.of(fieldError(coverStart.fieldId(), "开始日期不得早于出生日期")));
            }
        }
        if (age != null) {
            for (int index = 2; index <= 6; index++) {
                Entry duration = values.get("history.b" + index + "_1");
                if (answered(duration) && duration.value().asInt() > age) {
                    throw MmseFailure.validation(List.of(fieldError(duration.fieldId(), "病程不得超过本次评估年龄")));
                }
            }
            for (String durationId : List.of("lifestyle.c1_1", "lifestyle.c2_2")) {
                Entry duration = values.get(durationId);
                if (answered(duration) && duration.value().asInt() > age) {
                    throw MmseFailure.validation(List.of(fieldError(duration.fieldId(), "年数不得超过本次评估年龄")));
                }
            }
        }
        Entry systolic = values.get("history.b2_2.systolic");
        Entry diastolic = values.get("history.b2_2.diastolic");
        if (answered(systolic) && answered(diastolic) && systolic.value().asInt() <= diastolic.value().asInt()) {
            throw MmseFailure.validation(List.of(fieldError(systolic.fieldId(), "收缩压须大于舒张压")));
        }
    }

    private static boolean answered(Entry entry) {
        return entry != null && "ANSWERED".equals(entry.answerState());
    }

    private static FieldError fieldError(String fieldId, String message) {
        return new FieldError(fieldId, MmseFields.DEFAULT, null, message);
    }

    static LinkedHashMap<String, Entry> byId(List<Entry> entries) {
        var result = new LinkedHashMap<String, Entry>();
        entries.forEach(entry -> result.put(entry.key(), entry));
        return result;
    }

    private static Map<String, Object> groups(Scale scale, List<Entry> entries, Scope scope) {
        var answers = new ArrayList<Entry>();
        var scores = new ArrayList<Entry>();
        for (Entry entry : entries) {
            Field field = scale.field(entry.fieldId());
            if (canRead(field, scope)) {
                (field.score() ? scores : answers).add(entry);
            }
        }
        return Map.of("answers", answers, "scores", scores);
    }

    private static void addReference(Map<String, Object> result, Scale scale, List<Entry> entries) {
        Integer minimum = scale.referenceMinimum();
        if (minimum == null) return;
        entries.stream().filter(entry -> scale.field(entry.fieldId()).type() == MmseFields.Type.DERIVED)
                .findFirst().ifPresent(total -> result.put("scoreReference", Map.of(
                        "minimumInclusive", minimum, "meetsMinimum", total.value().asInt() >= minimum)));
    }

    private static void addScoreNotes(Map<String, Object> result, Map<String, String> notes) {
        if (!notes.isEmpty()) {
            result.put("scoreNotes", notes);
        }
    }

    private static Map<String, Object> summary(Scale scale, String recordId, String status, long revision) {
        var result = new LinkedHashMap<String, Object>();
        result.put("recordId", recordId);
        result.put("scaleCode", scale.code());
        result.put("scaleVersion", scale.version());
        result.put("ruleVersion", scale.ruleVersion());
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
