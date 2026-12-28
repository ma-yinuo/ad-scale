package org.adscale.exchange;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import org.adscale.assessments.AssessmentDates;
import org.adscale.records.ExchangeRecords;
import org.adscale.records.ExchangeRecords.Answer;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.core.StreamReadFeature;
import tools.jackson.core.json.JsonWriteFeature;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.cfg.JsonNodeFeature;
import tools.jackson.databind.json.JsonMapper;

@Component
class ExchangeFormat {
    static final String FORMAT = "0.1-draft";
    static final String DICTIONARY = "ad-course-main-records-v1";
    private static final JsonMapper JSON = JsonMapper.builder()
            .enable(StreamReadFeature.STRICT_DUPLICATE_DETECTION)
            .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
            .enable(JsonNodeFeature.WRITE_PROPERTIES_SORTED)
            .disable(JsonWriteFeature.ESCAPE_FORWARD_SLASHES, JsonWriteFeature.WRITE_HEX_UPPER_CASE)
            .build();

    private final ExchangeRecords records;

    ExchangeFormat(ExchangeRecords records) {
        this.records = records;
    }

    record Envelope(String packageId, String source, String exportedAt, JsonNode rows) {}
    record AssessmentLink(String sourceAssessmentId, String sourcePatientId) {}
    record Profile(String localNo, String name, String gender, LocalDate birthDate, String caseSource) {
        Profile {
            gender = stripOptional(gender);
            caseSource = stripOptional(caseSource);
        }
    }
    record Row(String type, String id, JsonNode snapshot, ExchangeRecords.Validated draft) {
        String identity(String hospital) { return hospital + "/" + type + "/" + id; }
    }

    static class Invalid extends RuntimeException {
        final String path;

        Invalid(String path) {
            this("VALIDATION_FAILED", path);
        }

        Invalid(String code, String path) {
            super(code);
            this.path = path;
        }
    }

    static Envelope parse(byte[] bytes) {
        JsonNode root;
        try {
            root = JSON.readTree(bytes);
        } catch (JacksonException badJson) {
            throw new Invalid("/");
        }
        checkKeys(root, "formatVersion", "dictionaryVersion", "packageId", "sourceHospital", "exportedAt", "records");
        if (!FORMAT.equals(exact(root, "formatVersion", 32))) throw new Invalid("/formatVersion");
        if (!DICTIONARY.equals(exact(root, "dictionaryVersion", 64))) throw new Invalid("/dictionaryVersion");
        var hospital = root.path("sourceHospital");
        if (!hospital.isObject()) throw new Invalid("/sourceHospital");
        checkKeys(hospital, "code", "name");
        if (!hospital.path("code").isString()) throw new Invalid("/sourceHospital/code");
        var rows = root.path("records");
        if (!rows.isArray() || rows.isEmpty() || rows.size() > 100) throw new Invalid("/records");
        return new Envelope(exact(root, "packageId", 128), exact(hospital, "code", 32),
                instant(root, "exportedAt"), rows);
    }

    static Map<String, Object> envelope(String source, List<JsonNode> rows) {
        return Map.of("formatVersion", FORMAT, "dictionaryVersion", DICTIONARY, "packageId", UUID.randomUUID().toString(),
                "exportedAt", Instant.now().truncatedTo(ChronoUnit.SECONDS).toString(),
                "sourceHospital", Map.of("code", source), "records", rows);
    }

    Row normalize(JsonNode input) {
        return switch (exact(input, "recordType", 16)) {
            case "patient" -> {
                checkKeys(input, "recordType", "sourcePatientId", "patient");
                var p = input.path("patient");
                checkKeys(p, "localNo", "name", "gender", "birthDate", "caseSource");
                String id = id(input, "sourcePatientId");
                yield new Row("patient", id,
                        patient(id, new Profile(text(p, "localNo", 64), text(p, "name", 100),
                                optional(p, "gender", 20), birth(p), optional(p, "caseSource", 64))), null);
            }
            case "assessment" -> {
                checkKeys(input, "recordType", "sourcePatientId", "sourceAssessmentId", "assessedAt");
                String id = id(input, "sourceAssessmentId");
                yield new Row("assessment", id,
                        assessment(id, id(input, "sourcePatientId"), instant(input, "assessedAt")), null);
            }
            case "scaleRecord" -> scale(input);
            default -> throw new Invalid("/recordType");
        };
    }

    // 无效评估只能提取通过正式 ID 校验的归属信息，不能留存其余未校验字段。
    static AssessmentLink assessmentLink(JsonNode input) {
        if (!"assessment".equals(input.path("recordType").asString(""))) return null;
        try {
            return new AssessmentLink(id(input, "sourceAssessmentId"), id(input, "sourcePatientId"));
        } catch (Invalid invalidId) {
            return null;
        }
    }

    private Row scale(JsonNode input) {
        checkKeys(input, "recordType", "sourceRecordId", "sourceAssessmentId", "scaleCode", "scaleVersion",
                "ruleVersion", "status", "answers");
        String id = id(input, "sourceRecordId");
        String parent = id(input, "sourceAssessmentId");
        String code = exact(input, "scaleCode", 64);
        String version = exact(input, "scaleVersion", 32);
        String rule = exact(input, "ruleVersion", 64);
        String status = exact(input, "status", 16);
        if (!Set.of("DRAFT", "RETURNED", "PENDING_REVIEW", "APPROVED").contains(status)) throw new Invalid("/status");
        if (!input.path("answers").isArray()) throw new Invalid("/answers");
        var answers = new ArrayList<Answer>();
        for (var entry : input.get("answers")) {
            checkKeys(entry, "fieldId", "occurrenceKey", "answerState", "value");
            if (!entry.has("value")) throw new Invalid("/answers/value");
            answers.add(new Answer(exact(entry, "fieldId", 128), exact(entry, "occurrenceKey", 64),
                    exact(entry, "answerState", 32), entry.get("value")));
        }
        var validated = records.validate(code, version, rule, status, answers);
        return new Row("scaleRecord", id, scale(id, parent, code, version, rule, status, validated.answers()), validated);
    }

    static JsonNode patient(String id, Profile profile) {
        return JSON.valueToTree(Map.of("recordType", "patient", "sourcePatientId", id, "patient", profile));
    }

    static JsonNode assessment(String id, String patientId, String at) {
        return JSON.valueToTree(Map.of("recordType", "assessment", "sourceAssessmentId", id,
                "sourcePatientId", patientId, "assessedAt", at));
    }

    static JsonNode scale(String id, String assessmentId, String code, String version, String rule,
                          String status, List<Answer> answers) {
        return JSON.valueToTree(Map.of("recordType", "scaleRecord", "sourceRecordId", id,
                "sourceAssessmentId", assessmentId, "scaleCode", code, "scaleVersion", version,
                "ruleVersion", rule, "status", status, "answers", answers));
    }

    // RFC 8785 subset: only validated small integer choices, strings and null in the T-021 snapshots.
    static String hash(JsonNode snapshot) {
        try {
            byte[] data = JSON.writeValueAsString(snapshot).getBytes(StandardCharsets.UTF_8);
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(data));
        } catch (NoSuchAlgorithmException unavailable) {
            throw new IllegalStateException(unavailable);
        }
    }

    private static void checkKeys(JsonNode object, String... allowed) {
        var keys = Set.of(allowed);
        if (object == null || !object.isObject() || object.propertyNames().stream()
                .anyMatch(k -> !k.startsWith("_") && !keys.contains(k))) throw new Invalid("/");
    }

    private static String id(JsonNode input, String key) {
        if (!input.hasNonNull(key)) throw new Invalid("MISSING_SOURCE_ID", "/" + key);
        String value = exact(input, key, 128);
        if (value.contains("/")) throw new Invalid("/" + key);
        return value;
    }

    private static String exact(JsonNode input, String key, int max) {
        String value = text(input, key, max);
        if (!value.equals(input.get(key).asString()) || value.chars().anyMatch(Character::isISOControl)) {
            throw new Invalid("/" + key);
        }
        return value;
    }

    private static String stripOptional(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }

    private static String optional(JsonNode object, String key, int max) {
        if (!object.hasNonNull(key)) return null;
        var node = object.get(key);
        if (!node.isString()) throw new Invalid("/" + key);
        String value = stripOptional(node.asString());
        if (value != null && (value.length() > max || !StandardCharsets.UTF_8.newEncoder().canEncode(value))) {
            throw new Invalid("/" + key);
        }
        return value;
    }

    private static String text(JsonNode object, String key, int max) {
        String value = optional(object, key, max);
        if (value == null) throw new Invalid("/" + key);
        return value;
    }

    private static LocalDate birth(JsonNode profile) {
        String raw = optional(profile, "birthDate", 10);
        if (raw == null) return null;
        try {
            LocalDate birth = LocalDate.parse(raw);
            if (birth.getYear() < 1000) throw new Invalid("/birthDate");
            return birth;
        } catch (DateTimeException invalid) {
            throw new Invalid("/birthDate");
        }
    }

    private static String instant(JsonNode object, String key) {
        try {
            var instant = OffsetDateTime.parse(text(object, key, 40)).toInstant();
            int year = AssessmentDates.reportingDate(instant).getYear();
            if (year < 1000 || year > 9999) throw new Invalid("/" + key);
            return instant.truncatedTo(ChronoUnit.SECONDS).toString();
        } catch (DateTimeException invalid) {
            throw new Invalid("/" + key);
        }
    }
}
