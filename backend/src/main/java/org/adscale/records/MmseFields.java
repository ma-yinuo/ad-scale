package org.adscale.records;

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
    static final String DEFAULT = "default";
    static final List<Field> FIELDS = fields();
    static final List<Field> ITEMS = FIELDS.stream().filter(field -> field.type() == Type.SCORE).toList();
    private static final Map<String, Field> BY_ID = index();

    enum Type { TEXT, TEXTS, SCORE, DERIVED }

    record Field(String fieldId, Type type, String publicCode) {
        List<String> answerStates() {
            if (type == Type.TEXTS) {
                return List.of("ANSWERED", "UNANSWERED", "UNABLE_TO_COMPLETE", "NOT_APPLICABLE");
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
                case TEXT -> validText(value);
                case TEXTS -> value.isArray() && !value.isEmpty() && value.size() <= 5 && validTexts(value);
                case DERIVED -> false;
            };
        }

        boolean score() {
            return type == Type.SCORE || type == Type.DERIVED;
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
        static Entry total(int value) {
            return new Entry(TOTAL, DEFAULT, "ANSWERED", JsonNodeFactory.instance.numberNode(value));
        }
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
                fields.add(new Field(prefix + ".retries", Type.TEXTS, null));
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
