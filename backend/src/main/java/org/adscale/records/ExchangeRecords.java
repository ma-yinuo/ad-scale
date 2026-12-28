package org.adscale.records;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.Period;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

import org.adscale.assessments.AssessmentDates;
import org.adscale.auth.AccessGuard.Failure;
import org.adscale.records.MmseFields.Entry;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;

/** T-021 的代表量表只含独立单选题。授权与源身份由交换入口核对。 */
@Service
public class ExchangeRecords {
    private final ScaleCatalog catalog;
    private final MmseStore store;

    ExchangeRecords(ScaleCatalog catalog, MmseStore store) {
        this.catalog = catalog;
        this.store = store;
    }

    public record Answer(String fieldId, String occurrenceKey, String answerState, JsonNode value) {
        Entry entry() { return new Entry(fieldId, occurrenceKey, answerState, value); }
    }

    public static class Invalid extends RuntimeException {
        public final String fieldId;

        Invalid(String code, String fieldId) {
            super(code);
            this.fieldId = fieldId;
        }
    }

    public static final class Validated {
        private final ScaleCatalog.Scale scale;
        private final List<Entry> entries;

        private Validated(ScaleCatalog.Scale scale, List<Entry> entries) {
            this.scale = scale;
            this.entries = entries;
        }

        public List<Answer> answers() {
            return entries.stream().map(ExchangeRecords::answer).toList();
        }
    }

    private static Answer answer(Entry entry) {
        return new Answer(entry.fieldId(), entry.occurrenceKey(), entry.answerState(), entry.value());
    }

    public Validated validate(String code, String version, String rule, String status, List<Answer> answers) {
        var scale = catalog.find(code, version);
        if (!"SCD-Q9".equals(code) || !"1".equals(version) || scale == null || !scale.ruleVersion().equals(rule)) {
            throw new Invalid("UNKNOWN_VERSION", null);
        }
        var values = new TreeMap<String, Entry>();
        try {
            for (var answer : answers) {
                var field = scale.field(answer.fieldId());
                if (field == null || field.type() != MmseFields.Type.CHOICE) {
                    throw new Invalid("UNKNOWN_FIELD", answer.fieldId());
                }
                MmseService.addValidated(field, answer.entry(), values);
            }
            if ("APPROVED".equals(status) || "PENDING_REVIEW".equals(status)) {
                MmseService.requireComplete(scale, values);
            }
        } catch (MmseFailure invalid) {
            throw new Invalid(invalid.code, invalid.errors.getFirst().fieldId());
        }
        for (var field : scale.fields()) {
            if (!field.score()) {
                values.putIfAbsent(field.fieldId(), new Entry(field.fieldId(), MmseFields.DEFAULT, "UNANSWERED", null));
            }
        }
        return new Validated(scale, List.copyOf(values.values()));
    }

    public List<Answer> exportAnswers(String recordId) {
        var record = store.find(recordId, false).orElseThrow(() -> new Failure(404, "NOT_FOUND"));
        var entries = switch (record.status()) {
            case "APPROVED", "PENDING_REVIEW" -> store.latest(record)
                    .orElseThrow(() -> new Failure(409, "STATE_CONFLICT")).snapshot();
            default -> record.draft();
        };
        var scale = catalog.find(record.scaleCode(), record.scaleVersion());
        if (scale == null) throw new Failure(409, "CONFIGURATION_UNAVAILABLE");
        var answers = entries.stream().filter(e -> scale.field(e.fieldId()) != null && !scale.field(e.fieldId()).score())
                .map(ExchangeRecords::answer).toList();
        try {
            return validate(record.scaleCode(), record.scaleVersion(), record.ruleVersion(), record.status(), answers).answers();
        } catch (Invalid invalid) {
            throw new Failure(409, "CONFIGURATION_UNAVAILABLE");
        }
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void createAssessment(String id, String patientId, OffsetDateTime at, String hospital,
                                 String publicId, LocalDate birth, String actor) {
        LocalDate day = AssessmentDates.reportingDate(at.toInstant());
        Integer age = birth == null || birth.isAfter(day) ? null : Period.between(birth, day).getYears();
        store.createAssessment(id, patientId, at, hospital, publicId, Map.of(), age, actor);
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void createDraft(String assessmentId, String id, Validated data, String actor) {
        store.createRecord(assessmentId, id, data.scale, data.entries, Map.of(), actor);
    }
}
