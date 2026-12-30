package org.adscale.records;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeParseException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.IntStream;

import com.fasterxml.jackson.annotation.JsonInclude;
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

    enum Type { TEXT, TEXTS, RECORDS, BOOLEAN, SCORE, RATING, DERIVED, CHOICE, CHOICES, INTEGER, INTEGER_OR_NA, NUMBER, DATE, TIME, ATTACHMENT }

    enum AttachmentKind {
        IMAGE, AUDIO, VIDEO;

        boolean accepts(String mediaType) {
            return switch (this) {
                case IMAGE -> "image/png".equals(mediaType) || "image/jpeg".equals(mediaType);
                case AUDIO -> mediaType.startsWith("audio/");
                case VIDEO -> "video/webm".equals(mediaType) || "video/mp4".equals(mediaType);
            };
        }
    }

    record Field(String fieldId, Type type, String publicCode, String permissionFieldId, String conditionFieldId,
                 ScaleCatalog.Spec spec) {
        Field(String fieldId, Type type, String publicCode) {
            this(fieldId, type, publicCode, fieldId, null, null);
        }

        Field(ScaleCatalog.Spec spec) {
            this(spec.id(), spec.type(), spec.publicCode(), spec.id(),
                    spec.when() == null ? null : spec.when().fieldId(), spec);
        }

        AttachmentKind attachmentKind() {
            // Existing fields, including MMSE item 30, predate audio support.
            return spec != null && spec.attachmentKind() != null ? spec.attachmentKind() : AttachmentKind.IMAGE;
        }

        List<String> answerStates() {
            if (type == Type.TEXTS) {
                return List.of("ANSWERED", "UNANSWERED", "UNABLE_TO_COMPLETE", "NOT_APPLICABLE");
            }
            if (type == Type.BOOLEAN) {
                return List.of("ANSWERED", "UNANSWERED");
            }
            if (spec != null) {
                if (Boolean.TRUE.equals(spec.allowUnable())) {
                    return List.of("ANSWERED", "UNANSWERED", "UNABLE_TO_COMPLETE");
                }
                if (Boolean.TRUE.equals(spec.allowNotChecked())) {
                    return List.of("ANSWERED", "UNANSWERED", "NOT_CHECKED");
                }
                return List.of("ANSWERED", "UNANSWERED");
            }
            return List.of("ANSWERED", "UNANSWERED", "UNABLE_TO_COMPLETE");
        }

        boolean accepts(Entry entry) {
            if (entry.answerState() == null || !answerStates().contains(entry.answerState())) {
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
                case TEXT -> validText(value)
                        && (!numericText() || value.asString().matches("[0-9]{1,2}"))
                        && (spec == null || spec.maxLength() == null || value.asString().length() <= spec.maxLength())
                        && (spec == null || spec.pattern() == null || value.asString().matches(spec.pattern()));
                case TEXTS -> value.isArray() && (allowEmpty() || !value.isEmpty())
                        && (spec == null || spec.maxItems() == null || value.size() <= spec.maxItems())
                        && validTexts(value);
                case RECORDS -> value.isArray() && (allowEmpty() || !value.isEmpty()) && value.size() <= 50 && validRecords(value);
                case BOOLEAN -> value.isBoolean();
                case RATING -> value.isIntegralNumber() && spec.options().containsKey(choiceCode(value));
                case CHOICE -> (value.isString() || value.isIntegralNumber()) && spec.options().containsKey(choiceCode(value));
                case CHOICES -> validChoices(value);

                case INTEGER -> value.isIntegralNumber() && value.canConvertToInt()
                        && value.asInt() >= spec.min() && value.asInt() <= spec.max();
                case INTEGER_OR_NA -> ("NA".equals(choiceCode(value)) && value.isString())
                        || (value.isIntegralNumber() && value.canConvertToInt()
                            && value.asInt() >= spec.min() && value.asInt() <= spec.max());
                case NUMBER -> value.isNumber()
                        && value.decimalValue().compareTo(BigDecimal.valueOf(spec.min())) >= 0
                        && value.decimalValue().compareTo(BigDecimal.valueOf(spec.max())) <= 0;
                case DATE -> value.isString() && validDate(value.asString());
                case TIME -> value.isString() && validTime(value.asString());
                case ATTACHMENT -> value.isString() && value.asString().matches("[0-9a-f-]{36}");
                case DERIVED -> false;
            };
        }

        private boolean allowEmpty() {
            return spec != null && Boolean.TRUE.equals(spec.allowEmpty());
        }

        private boolean validChoices(JsonNode value) {
            if (!value.isArray()) return false;
            if (value.isEmpty()) return allowEmpty();
            var seen = new java.util.HashSet<String>();
            int previous = -1;
            boolean strictIntOrder = spec != null && spec.exclusiveOption() != null;
            boolean strictCodeOrder = spec != null && Boolean.TRUE.equals(spec.strictOrder());
            for (JsonNode option : value) {
                String code = choiceCode(option);
                if ((!option.isString() && !option.isIntegralNumber())
                        || !spec.options().containsKey(code) || !seen.add(code)) {
                    return false;
                }
                if (strictIntOrder) {
                    if (!option.isIntegralNumber() || !option.canConvertToInt() || option.asInt() <= previous
                            || (Integer.valueOf(option.asInt()).equals(spec.exclusiveOption()) && value.size() != 1)) {
                        return false;
                    }
                    previous = option.asInt();
                } else if (strictCodeOrder) {
                    if (!code.matches("0|[1-9][0-9]{0,8}")) {
                        return false;
                    }
                    int numeric = Integer.parseInt(code);
                    if (numeric <= previous) {
                        return false;
                    }
                    previous = numeric;
                }
            }
            return true;
        }

        boolean numericText() { return spec != null && Boolean.TRUE.equals(spec.numericText()); }
        boolean profileOnly() { return spec != null && Boolean.TRUE.equals(spec.profileOnly()); }
        boolean profileSnapshot() { return spec != null && Boolean.TRUE.equals(spec.profileSnapshot()); }
        boolean requiresAssess() {
            return type == Type.SCORE || type == Type.RATING
                    || (spec != null && Boolean.TRUE.equals(spec.requiresAssess()));
        }
        boolean score() {
            return type == Type.SCORE || type == Type.RATING || type == Type.DERIVED;
        }

        boolean applicable(Map<String, Entry> values) {
            if (conditionFieldId == null) {
                return true;
            }
            Entry control = values.get(conditionFieldId);
            if (spec != null && spec.when() != null && Boolean.TRUE.equals(spec.when().isNull())) {
                return control == null || "UNANSWERED".equals(control.answerState());
            }
            if (control == null || !"ANSWERED".equals(control.answerState()) || control.value() == null) {
                return false;
            }
            List<JsonNode> allowed = conditionValues();
            if (allowed != null) {
                return allowed.contains(control.value());
            }
            return conditionValue().equals(control.value());
        }

        JsonNode conditionValue() {
            return spec == null ? JsonNodeFactory.instance.booleanNode(true) : canonicalChoice(spec.when().value());
        }

        List<JsonNode> conditionValues() {
            if (spec == null || spec.when() == null || spec.when().values() == null || spec.when().values().isEmpty()) {
                return null;
            }
            return spec.when().values().stream().map(MmseFields::canonicalChoice).toList();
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

        private static boolean validTime(String time) {
            if (!time.matches("([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?")) {
                return false;
            }
            try {
                LocalTime.parse(time);
                return true;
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

        private static boolean validRecords(JsonNode value) {
            for (int i = 0; i < value.size(); i++) {
                JsonNode item = value.get(i);
                if (item == null || item.isNull() || (!item.isObject() && !validText(item))) {
                    return false;
                }
            }
            return true;
        }

        private static boolean validText(JsonNode value) {
            return value.isTextual() && !value.asString().isBlank() && value.asString().length() <= 2000;
        }
    }

    record Entry(String fieldId, String occurrenceKey, String answerState, JsonNode value,
                 @JsonInclude(JsonInclude.Include.NON_NULL) String ratedBy) {
        Entry(String fieldId, String occurrenceKey, String answerState, JsonNode value) {
            this(fieldId, occurrenceKey, answerState, value, null);
        }

        String key() {
            return key(fieldId, occurrenceKey);
        }

        static String key(String fieldId, String occurrenceKey) {
            return DEFAULT.equals(occurrenceKey) ? fieldId : fieldId + ":" + occurrenceKey;
        }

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
                var retrySpec = new ScaleCatalog.Spec(retries, "已实际重复呈现记录", Type.TEXTS, null, null, null, null, null,
                        new ScaleCatalog.Condition(repeated, JsonNodeFactory.instance.booleanNode(true), null, null),
                        null, null, null, null, null, null, null, null, null, null, null, null,
                        null, null, null, null, null, null, null, null, null, 5, null, null);
                fields.add(new Field(retries, Type.TEXTS, null, retries, repeated, retrySpec));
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
