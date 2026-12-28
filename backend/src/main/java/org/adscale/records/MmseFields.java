package org.adscale.records;

import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.IntStream;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.JsonNodeFactory;

final class MmseFields {
    static final String SCALE = "MMSE";
    static final String VERSION = "1";
    static final String RULE = "ad-course-mmse-v1";
    static final String TOTAL = "mmse.total_score";
    static final String EVIDENCE = "mmse.item_30.evidence";
    static final String DEFAULT = "default";
    static final List<Field> FIELDS = fields();
    static final List<Field> ITEMS = FIELDS.stream().filter(field -> field.type() == Type.SCORE).toList();
    static final List<Field> RETRIES = FIELDS.stream().filter(field -> field.conditionFieldId() != null).toList();
    private static final Map<String, Field> BY_ID = index();

    enum Type { TEXT, TEXTS, BOOLEAN, SCORE, DERIVED, CHOICE, CHOICES, INTEGER, NUMBER, DATE, ATTACHMENT }

    record Field(String fieldId, Type type, String publicCode, String permissionFieldId, String conditionFieldId,
                 ScaleCatalog.Spec spec) {
        Field(String fieldId, Type type, String publicCode) {
            this(fieldId, type, publicCode, fieldId, null, null);
        }

        Field(ScaleCatalog.Spec spec) {
            this(spec.id(), spec.type(), spec.publicCode(), spec.id(),
                    spec.when() == null ? null : spec.when().fieldId(), spec);
        }

        List<String> answerStates() {
            if (type == Type.TEXTS) {
                return List.of("ANSWERED", "UNANSWERED", "UNABLE_TO_COMPLETE", "NOT_APPLICABLE");
            }
            if (type == Type.BOOLEAN) {
                return List.of("ANSWERED", "UNANSWERED");
            }
            if (spec != null) {
                return List.of("ANSWERED", "UNANSWERED");
            }
            return List.of("ANSWERED", "UNANSWERED", "UNABLE_TO_COMPLETE");
        }

        boolean accepts(Entry entry) {
            if (entry.answerState() == null || !answerStates().contains(entry.answerState()) || !DEFAULT.equals(entry.occurrenceKey())) {
                return false;
            }
            JsonNode value = entry.value();
            if (!"ANSWERED".equals(entry.answerState())) {
                return value == null || value.isNull();
            }
            if (value == null || value.isNull()) {
                return false;
            }
            return switch (type) {
                case SCORE -> value.isIntegralNumber() && value.canConvertToInt()
                        && value.asInt() >= 0 && value.asInt() <= 1;
                case TEXT -> validText(value) && (!numericText() || value.asString().matches("[0-9]{1,2}"));
                case TEXTS -> value.isArray() && !value.isEmpty() && value.size() <= 5 && validTexts(value);
                case BOOLEAN -> value.isBoolean();
                case CHOICE -> (value.isString() || value.isIntegralNumber()) && spec.options().containsKey(choiceCode(value));
                case CHOICES -> validChoices(value);
                case NUMBER -> value.isNumber()
                        && value.decimalValue().compareTo(java.math.BigDecimal.valueOf(spec.min())) >= 0
                        && value.decimalValue().compareTo(java.math.BigDecimal.valueOf(spec.max())) <= 0;
                case INTEGER -> value.isIntegralNumber() && value.canConvertToInt()
                        && value.asInt() >= spec.min() && value.asInt() <= spec.max();
                case DATE -> value.isString() && validDate(value.asString());
                case ATTACHMENT -> value.isString() && value.asString().matches("[0-9a-f-]{36}");
                case DERIVED -> false;
            };
        }

        private boolean validChoices(JsonNode value) {
            if (!value.isArray() || value.isEmpty()) return false;
            int previous = -1;
            for (JsonNode option : value) {
                if (!option.isIntegralNumber() || !option.canConvertToInt()
                        || option.asInt() <= previous || !spec.options().containsKey(choiceCode(option))
                        || (Integer.valueOf(option.asInt()).equals(spec.exclusiveOption()) && value.size() != 1)) {
                    return false;
                }
                previous = option.asInt();
            }
            return true;
        }

        boolean numericText() { return spec != null && Boolean.TRUE.equals(spec.numericText()); }
        boolean profileOnly() { return spec != null && Boolean.TRUE.equals(spec.profileOnly()); }
        boolean profileSnapshot() { return spec != null && Boolean.TRUE.equals(spec.profileSnapshot()); }

        boolean score() {
            return type == Type.SCORE || type == Type.DERIVED;
        }

        boolean applicable(Map<String, Entry> values) {
            if (conditionFieldId == null) {
                return true;
            }
            Entry control = values.get(conditionFieldId);
            return control != null && "ANSWERED".equals(control.answerState())
                    && control.value() != null && conditionValue().equals(control.value());
        }

        JsonNode conditionValue() {
            return spec == null ? JsonNodeFactory.instance.booleanNode(true) : canonicalChoice(spec.when().value());
        }

        boolean required() {
            return spec == null ? type == Type.SCORE : Boolean.TRUE.equals(spec.required());
        }

        private static boolean validDate(String date) {
            try {
                return date.length() == 10 && LocalDate.parse(date).getYear() >= 1000;
            } catch (DateTimeParseException invalid) {
                return false;
            }
        }

        private static boolean validTexts(JsonNode value) {
            for (int i = 0; i < value.size(); i++) {
                if (!validText(value.get(i))) {
                    return false;
                }
            }
            return true;
        }

        private static boolean validText(JsonNode value) {
            return value.isTextual() && !value.asString().isBlank() && value.asString().length() <= 2000;
        }
    }

    record Entry(String fieldId, String occurrenceKey, String answerState, JsonNode value) {
        Entry {
            if (value != null && value.isNull()) {
                value = null;
            }
        }

        static Entry total(int value) {
            return new Entry(TOTAL, DEFAULT, "ANSWERED", JsonNodeFactory.instance.numberNode(value));
        }
    }

    static String choiceCode(JsonNode value) {
        return value.isString() ? value.asString() : value.toString();
    }

    static JsonNode canonicalChoice(JsonNode value) {
        if (value.isString() && value.asString().matches("0|[1-9][0-9]{0,8}")) {
            return JsonNodeFactory.instance.numberNode(Integer.parseInt(value.asString()));
        }
        return value;
    }

    static Field field(String id) {
        return BY_ID.get(id);
    }

    private static List<Field> fields() {
        var fields = new java.util.ArrayList<Field>();
        IntStream.rangeClosed(1, 30).forEach(item -> {
            String number = String.format(java.util.Locale.ROOT, "%02d", item);
            String prefix = "mmse.item_" + number;
            fields.add(new Field(prefix + ".answer", Type.TEXT, null));
            fields.add(new Field(prefix + ".score", Type.SCORE, "score_" + number));
            if (item >= 11 && item <= 13) {
                String retries = prefix + ".retries";
                String repeated = prefix + ".repeat_presented";
                fields.add(new Field(repeated, Type.BOOLEAN, null, retries, null, null));
                fields.add(new Field(retries, Type.TEXTS, null, retries, repeated, null));
            }
        });
        fields.add(new Field(TOTAL, Type.DERIVED, "total"));
        return List.copyOf(fields);
    }

    private static Map<String, Field> index() {
        var fields = new LinkedHashMap<String, Field>();
        for (Field field : FIELDS) {
            fields.put(field.fieldId(), field);
        }
        return Map.copyOf(fields);
    }

    private MmseFields() {}
}
