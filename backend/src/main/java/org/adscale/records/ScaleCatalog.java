package org.adscale.records;

import java.io.IOException;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.core.io.support.ResourcePatternResolver;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.JsonNodeFactory;

@Component
class ScaleCatalog {
    private final Map<Key, Scale> scales;

    ScaleCatalog(ResourcePatternResolver resources, JsonMapper json) throws IOException {
        var loaded = new LinkedHashMap<Key, Scale>();
        for (var resource : resources.getResources("classpath*:scales/*.json")) {
            try (var input = resource.getInputStream()) {
                Definition definition = json.readValue(input, Definition.class);
                Scale scale = new Scale(definition);
                if (loaded.putIfAbsent(new Key(scale.code(), scale.version()), scale) != null) {
                    throw new IllegalStateException("Duplicate scale version " + scale.code() + "/" + scale.version());
                }
            }
        }
        if (loaded.isEmpty()) {
            throw new IllegalStateException("No versioned scale resources were loaded");
        }
        scales = Map.copyOf(loaded);
    }

    Scale find(String code, String version) {
        return scales.get(new Key(code, version));
    }

    private record Key(String code, String version) {}
    record Condition(String fieldId, JsonNode value, List<JsonNode> values, Boolean isNull) {}
    record Source(String materialId, String page, String item) {}
    record Spec(String id, String label, MmseFields.Type type, Boolean required, Boolean reusable,
                Integer min, Integer max, Map<String, String> options, Condition when,
                String publicCode, Map<String, String> publicMissingOptions, Map<String, BigDecimal> points,
                Source source, String publicPurpose, String publicPointsCode, String publicValueType,
                Boolean allowUnable, Boolean allowNotChecked, Boolean readOnly, Boolean doctorOnly,
                Integer maxLength, String pattern, Boolean allowEmpty, List<String> occurrences,
                String publicDurationUnit, Integer exclusiveOption, Boolean numericText,
                Boolean profileOnly, Boolean profileSnapshot, Boolean requiresAssess,
                Integer maxItems, Boolean strictOrder, MmseFields.AttachmentKind attachmentKind) {}
    private record Definition(String scaleCode, String version, String ruleVersion, String publicScale,
                              String builtin, List<Spec> fields, List<String> ratingOccurrences, Integer referenceMinimum) {}

    static final class Scale {
        private final Definition definition;
        private final List<MmseFields.Field> fields;
        private final Map<String, MmseFields.Field> byId;
        private final List<MmseFields.Field> scored;
        private final MmseFields.Field total;

        Scale(Definition definition) {
            this.definition = definition;
            var configured = new ArrayList<MmseFields.Field>();
            if (definition.builtin() == null) {
                definition.fields().forEach(spec -> configured.add(new MmseFields.Field(spec)));
            } else {
                configured.addAll(MmseFields.FIELDS);
                if ("MMSE_EVIDENCE".equals(definition.builtin())) {
                    configured.add(new MmseFields.Field(MmseFields.EVIDENCE, MmseFields.Type.ATTACHMENT, null));
                } else if (!"MMSE".equals(definition.builtin())) {
                    throw new IllegalStateException("Unknown scale preset " + definition.builtin());
                }
            }
            fields = List.copyOf(configured);
            var indexed = new LinkedHashMap<String, MmseFields.Field>();
            for (var field : fields) {
                if (field.conditionFieldId() != null && !indexed.containsKey(field.conditionFieldId())) {
                    throw new IllegalStateException("Condition must follow its controlling field: " + field.fieldId());
                }
                if (indexed.putIfAbsent(field.fieldId(), field) != null) {
                    throw new IllegalStateException("Duplicate field " + field.fieldId());
                }
            }
            byId = Map.copyOf(indexed);
            scored = fields.stream().filter(f -> f.type() == MmseFields.Type.SCORE
                    || f.spec() != null && f.spec().points() != null).toList();
            total = fields.stream().filter(f -> f.type() == MmseFields.Type.DERIVED).findFirst().orElse(null);
        }

        String code() { return definition.scaleCode(); }
        String version() { return definition.version(); }
        String ruleVersion() { return definition.ruleVersion(); }
        String publicScale() { return definition.publicScale(); }
        boolean mmse() { return MmseFields.SCALE.equals(code()); }
        List<MmseFields.Field> fields() { return fields; }
        boolean multiRater() { return definition.ratingOccurrences() != null; }
        Integer referenceMinimum() { return definition.referenceMinimum(); }

        List<String> occurrences() {
            return multiRater() ? definition.ratingOccurrences() : List.of(MmseFields.DEFAULT);
        }

        List<String> occurrences(MmseFields.Field field) {
            if (field.spec() != null && field.spec().occurrences() != null && !field.spec().occurrences().isEmpty()) {
                return field.spec().occurrences();
            }
            return occurrences();
        }

        boolean professionalRatings() {
            return fields.stream().anyMatch(field -> field.type() == MmseFields.Type.RATING);
        }

        MmseFields.Field field(String id) { return byId.get(id); }

        List<MmseFields.Entry> withTotal(Map<String, MmseFields.Entry> values) {
            return ScaleRules.derive(this, values).entries();
        }

        ScaleRules.Derived derive(Map<String, MmseFields.Entry> values) {
            return ScaleRules.derive(this, values);
        }

        List<MmseFields.Entry> defaultDerived(Map<String, MmseFields.Entry> values) {
            var entries = new ArrayList<>(values.values());
            if (total == null) {
                return entries;
            }
            for (String occurrence : occurrences()) {
                BigDecimal amount = totalFor(values, occurrence);
                if (amount == null) continue;
                JsonNode value = amount.stripTrailingZeros().scale() <= 0
                        ? JsonNodeFactory.instance.numberNode(amount.intValueExact())
                        : JsonNodeFactory.instance.numberNode(amount);
                entries.add(new MmseFields.Entry(total.fieldId(), occurrence, "ANSWERED", value));
            }
            return entries;
        }

        private BigDecimal totalFor(Map<String, MmseFields.Entry> values, String occurrence) {
            BigDecimal amount = BigDecimal.ZERO;
            for (var field : scored) {
                var entry = values.get(MmseFields.Entry.key(field.fieldId(), occurrence));
                if (entry == null || !"ANSWERED".equals(entry.answerState())) return null;
                BigDecimal points = field.spec() == null ? BigDecimal.valueOf(entry.value().asInt())
                        : field.spec().points().get(MmseFields.choiceCode(entry.value()));
                if (points == null) return null;
                amount = amount.add(points);
            }
            return amount;
        }
    }
}
