package org.adscale.records;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.Period;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.adscale.assessments.AssessmentDates;
import org.adscale.auth.AccessGuard.Failure;
import org.adscale.records.MmseFields.Entry;
import org.adscale.records.MmseFields.Field;
import org.adscale.records.MmseFields.Type;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.JsonNodeFactory;

/** 按本地绑定配置校验、补齐并保存交换答案。授权与源身份由交换入口核对。 */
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

    private static final Set<String> PRIVATE_FIELDS = Set.of("cover.id_card", "cover.address",
            "demographics.phone_1", "demographics.phone_2", "demographics.wechat");

    private static boolean exchangeable(Field field) {
        return !PRIVATE_FIELDS.contains(field.fieldId()) && !field.profileOnly()
                && field.type() != Type.ATTACHMENT && field.type() != Type.DERIVED
                && (field.spec() == null || !Boolean.TRUE.equals(field.spec().readOnly()));
    }

    public Validated validate(String code, String version, String rule, String status, List<Answer> answers) {
        var scale = catalog.find(code, version);
        if (scale == null || !scale.ruleVersion().equals(rule)) throw new Invalid("UNKNOWN_VERSION", null);
        var values = new LinkedHashMap<String, Entry>();
        try {
            for (var answer : answers) {
                var field = scale.field(answer.fieldId());
                if (field == null || !exchangeable(field)) throw new Invalid("UNKNOWN_FIELD", answer.fieldId());
                var entry = answer.entry();
                if (!scale.occurrences(field).contains(entry.occurrenceKey()) || values.containsKey(entry.key())) {
                    throw new Invalid("VALIDATION_FAILED", entry.fieldId());
                }
                if ("NOT_APPLICABLE".equals(entry.answerState()) && entry.value() == null) {
                    values.put(entry.key(), entry);
                } else {
                    MmseService.addValidated(field, normalize(field, entry), values);
                }
            }
            // 按配置顺序处理控制项和追问，先拒绝来件中的矛盾，再补全省略项。
            for (var field : scale.fields()) {
                if (!exchangeable(field)) continue;
                boolean applicable = field.applicable(values);
                for (String occurrence : scale.occurrences(field)) {
                    String key = Entry.key(field.fieldId(), occurrence);
                    Entry entry = values.get(key);
                    if (entry == null) {
                        values.put(key, new Entry(field.fieldId(), occurrence,
                                applicable ? "UNANSWERED" : "NOT_APPLICABLE", null));
                    } else if (applicable == "NOT_APPLICABLE".equals(entry.answerState())) {
                        throw new Invalid("VALIDATION_FAILED", field.fieldId());
                    }
                }
            }
            if ("APPROVED".equals(status) || "PENDING_REVIEW".equals(status)) {
                MmseService.requireComplete(scale, values);
            }
            ScaleRules.validate(scale, values);
            var ordered = values.values().stream()
                    .sorted(Comparator.comparing(Entry::fieldId).thenComparing(Entry::occurrenceKey)).toList();
            return new Validated(scale, ordered);
        } catch (MmseFailure invalid) {
            throw new Invalid(invalid.code, invalid.errors.getFirst().fieldId());
        }
    }

    private static Entry normalize(Field field, Entry entry) {
        JsonNode value = entry.value();
        if (value == null || !"ANSWERED".equals(entry.answerState())) return entry;
        if (!java.nio.charset.StandardCharsets.UTF_8.newEncoder().canEncode(value.toString())) {
            throw new Invalid("VALIDATION_FAILED", entry.fieldId());
        }
        if (value.isString()) value = JsonNodeFactory.instance.stringNode(value.asString().strip());
        value = switch (field.type()) {
            case INTEGER, INTEGER_OR_NA, SCORE, RATING, NUMBER -> number(field, value);
            case CHOICES -> choices(field, value);
            case TEXTS, RECORDS -> {
                if (!value.isArray()) yield value;
                var list = JsonNodeFactory.instance.arrayNode();
                for (var item : value) {
                    if (item.isString()) list.add(item.asString().strip());
                    else list.add(item);
                }
                yield list;
            }
            default -> value;
        };
        return new Entry(entry.fieldId(), entry.occurrenceKey(), entry.answerState(), value);
    }

    private static JsonNode number(Field field, JsonNode value) {
        if (value.isString() && "NA".equals(value.asString())) return value;
        if (!value.isNumber() && !value.isString()) return value;
        try {
            var decimal = new BigDecimal(value.asString()).stripTrailingZeros();
            if (decimal.scale() <= 0) return JsonNodeFactory.instance.numberNode(decimal.intValueExact());
            if (field.type() == Type.NUMBER && decimal.scale() <= 308) {
                return JsonNodeFactory.instance.numberNode(decimal);
            }
        } catch (NumberFormatException | ArithmeticException invalid) {
            throw new Invalid("VALIDATION_FAILED", field.fieldId());
        }
        throw new Invalid("VALIDATION_FAILED", field.fieldId());
    }

    private static JsonNode choices(Field field, JsonNode value) {
        if (!value.isArray()) return value;
        var options = new HashMap<String, JsonNode>();
        for (var item : value) {
            String key = MmseFields.choiceCode(item);
            if (options.put(key, MmseFields.canonicalChoice(item)) != null) {
                throw new Invalid("VALIDATION_FAILED", field.fieldId());
            }
        }
        var ordered = JsonNodeFactory.instance.arrayNode();
        field.spec().options().keySet().stream().filter(options::containsKey)
                .forEach(key -> ordered.add(options.get(key)));
        if (ordered.size() != value.size()) throw new Invalid("VALIDATION_FAILED", field.fieldId());
        return ordered;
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
        var answers = MmseService.draftValues(scale, entries).values().stream()
                .filter(e -> scale.field(e.fieldId()) != null && exchangeable(scale.field(e.fieldId())))
                .map(ExchangeRecords::answer).toList();
        try {
            return validate(record.scaleCode(), record.scaleVersion(), record.ruleVersion(), record.status(), answers).answers();
        } catch (Invalid invalid) {
            throw new Failure(409, "CONFIGURATION_UNAVAILABLE");
        }
    }

    public void validateContext(String assessment, Validated data, LocalDate day, Integer age, LocalDate birth) {
        if (age == null || birth == null) {
            var demo = MmseService.byId(store.findDemographicsEntries(assessment).orElse(List.of()));
            if (age == null) age = MmseService.demographicsAge(demo, day);
            if (birth == null) birth = MmseService.demographicsBirth(demo);
        }
        var values = MmseService.draftValues(data.scale, data.entries);
        try {
            MmseService.validateContext(values, day, age, birth);
        } catch (MmseFailure invalid) {
            throw new Invalid(invalid.code, invalid.errors.getFirst().fieldId());
        }
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void replace(String assessment, String id, Validated data, long revision, String actor) {
        var record = store.find(id, true).orElseThrow(() -> new Failure(409, "STATE_CONFLICT"));
        var scale = data.scale;
        if (!assessment.equals(record.assessmentId()) || !Set.of("DRAFT", "RETURNED").contains(record.status())
                || !scale.code().equals(record.scaleCode()) || !scale.version().equals(record.scaleVersion())
                || !scale.ruleVersion().equals(record.ruleVersion())) throw new Failure(409, "STATE_CONFLICT");
        if (revision != record.revision()) throw new Failure(409, "REVISION_CONFLICT");
        var previous = MmseService.draftValues(scale, record.draft());
        var updated = new LinkedHashMap<>(previous);
        data.entries.forEach(entry -> updated.put(entry.key(), entry));
        store.save(record, List.copyOf(updated.values()), scale.withTotal(previous), scale.withTotal(updated), actor);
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
