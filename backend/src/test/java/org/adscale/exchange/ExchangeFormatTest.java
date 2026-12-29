package org.adscale.exchange;

import java.nio.charset.StandardCharsets;

import org.adscale.common.DatabaseCheck;
import org.adscale.records.ExchangeRecords;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(properties = "spring.datasource.password=test-only")
class ExchangeFormatTest {
    @MockitoBean DatabaseCheck databaseCheck;
    @Autowired ExchangeFormat format;
    @Autowired JsonMapper json;

    private static final String HEADER = """
            {"formatVersion":"0.1-draft","packageId":"p","sourceHospital":{"code":"B"},
             "dictionaryVersion":"ad-course-main-records-v1","exportedAt":"2026-12-26T00:00:00Z","records":[{}]}
            """;

    @Test
    void rejectAmbiguousOrIncompleteEnvelopes() {
        for (var text : new String[]{"", "null", HEADER + HEADER, HEADER.replace("\"B\"", "\"B\",\"code\":\"A\""),
                HEADER.replace("\"B\"", "\" B\""), HEADER.replace("[{}]", "{}"), HEADER.replace("Z\"", "\"")}) {
            assertThrows(ExchangeFormat.Invalid.class, () -> ExchangeFormat.parse(text.getBytes(StandardCharsets.UTF_8)));
        }
    }

    @Test
    void blankOptionalProfileFieldsMatchMissingValuesButRequiredFieldsStayStrict() {
        var row = (ObjectNode) json.readTree("""
                {"recordType":"patient","sourcePatientId":"p","patient":{"localNo":"B-1","name":"Example"}}
                """);
        var expected = format.normalize(row).snapshot();
        var profile = (ObjectNode) row.get("patient");
        profile.put("gender", "").put("caseSource", "   ").put("birthDate", "");
        assertEquals(expected, format.normalize(row).snapshot());
        assertEquals(expected, ExchangeFormat.patient("p", new ExchangeFormat.Profile("B-1", "Example", " ", null, "")));
        profile.put("gender", 1);
        assertThrows(ExchangeFormat.Invalid.class, () -> format.normalize(row));
        profile.putNull("gender").put("birthDate", "2026-02-30");
        assertThrows(ExchangeFormat.Invalid.class, () -> format.normalize(row));
        profile.putNull("birthDate").put("name", " ");
        assertThrows(ExchangeFormat.Invalid.class, () -> format.normalize(row));
    }

    @Test
    void normalizeMissingValuesAndChoiceCodesBeforeComparison() {
        var record = (ObjectNode) json.readTree("""
                {"recordType":"scaleRecord","sourceRecordId":"r","sourceAssessmentId":"a",
                 "scaleCode":"SCD-Q9","scaleVersion":"1","ruleVersion":"ad-course-scdq9-v1","status":"DRAFT",
                 "answers":[{"fieldId":"scdq9.item_01.answer","occurrenceKey":"default","answerState":"ANSWERED","value":"1"}]}
                """);
        var snapshot = format.normalize(record).snapshot();
        assertEquals(9, snapshot.get("answers").size());
        assertTrue(snapshot.at("/answers/0/value").isIntegralNumber());
        assertEquals("UNANSWERED", snapshot.at("/answers/1/answerState").asString());
        assertTrue(snapshot.at("/answers/1/value").isNull());
        assertEquals(ExchangeFormat.hash(snapshot), ExchangeFormat.hash(format.normalize(snapshot).snapshot()));
        record.put("status", "PENDING_REVIEW");
        assertThrows(ExchangeRecords.Invalid.class, () -> format.normalize(record));
        record.put("status", "RETURNED");
        assertNotEquals(ExchangeFormat.hash(snapshot), ExchangeFormat.hash(format.normalize(record).snapshot()));
    }

    @Test
    void rejectDerivedFieldsAndInvalidInstances() {
        var row = (ObjectNode) json.readTree("""
                {"recordType":"scaleRecord","sourceRecordId":"r","sourceAssessmentId":"a",
                 "scaleCode":"SCD-Q9","scaleVersion":"1","ruleVersion":"ad-course-scdq9-v1","status":"DRAFT",
                 "answers":[{"fieldId":"scdq9.total_score","occurrenceKey":"default","answerState":"ANSWERED","value":1}]}
                """);
        assertThrows(ExchangeRecords.Invalid.class, () -> format.normalize(row));
        var answer = (ObjectNode) row.at("/answers/0");
        answer.put("fieldId", "scdq9.item_01.answer").put("occurrenceKey", "extra");
        assertThrows(ExchangeRecords.Invalid.class, () -> format.normalize(row));
        answer.put("occurrenceKey", "default").put("answerState", "UNANSWERED");
        assertThrows(ExchangeRecords.Invalid.class, () -> format.normalize(row));
    }

    private ObjectNode draft(String code, String version, String rule, String answers) {
        return (ObjectNode) json.readTree("""
                {"recordType":"scaleRecord","sourceRecordId":"r","sourceAssessmentId":"a",
                 "scaleCode":"%s","scaleVersion":"%s","ruleVersion":"%s","status":"DRAFT","answers":%s}
                """.formatted(code, version, rule, answers));
    }

    @Test
    void normalizeChoicesAndRejectPrivateFieldsAndContradictoryFollowups() {
        var row = draft("DEMOGRAPHICS", "2", "ad-course-main-records-v2", """
                [{"fieldId":"demographics.a9_2","occurrenceKey":"default","answerState":"ANSWERED","value":["2",1]}]
                """);
        var expected = format.normalize(row).snapshot();
        var answer = (ObjectNode) row.at("/answers/0");
        answer.set("value", json.readTree("[1,2]"));
        assertEquals(expected, format.normalize(row).snapshot());
        answer.set("value", json.readTree("[1,6]"));
        assertThrows(ExchangeRecords.Invalid.class, () -> format.normalize(row));
        answer.put("fieldId", "demographics.phone_1").put("value", "private");
        assertThrows(ExchangeRecords.Invalid.class, () -> format.normalize(row));
        var legacy = draft("MEDICAL-HISTORY", "1", "ad-course-main-records-v1", """
                [{"fieldId":"history.b2","occurrenceKey":"default","answerState":"ANSWERED","value":2}]
                """);
        var normalized = format.normalize(legacy).snapshot();
        assertEquals("NOT_APPLICABLE", normalized.at("/answers/1/answerState").asString());
        assertEquals(normalized, format.normalize(normalized).snapshot());
        ((ObjectNode) normalized.at("/answers/1")).put("answerState", "ANSWERED").put("value", 0);
        assertThrows(ExchangeRecords.Invalid.class, () -> format.normalize(normalized));
    }

    @Test
    void preserveConfiguredTrialsAndRealZero() {
        var row = draft("ADAS-Cog", "1", "ad-course-adascog12-v1", """
                [{"fieldId":"adas.word_recall.trial_errors","occurrenceKey":"trial-2","answerState":"ANSWERED","value":"0"}]
                """);
        var normalized = format.normalize(row).snapshot();
        var trials = normalized.get("answers").valueStream()
                .filter(e -> "adas.word_recall.trial_errors".equals(e.get("fieldId").asString())).toList();
        assertEquals(3, trials.size());
        assertTrue(trials.getFirst().get("value").isNull());
        assertEquals(json.readTree("0"), trials.get(1).get("value"));
        assertEquals(normalized, format.normalize(normalized).snapshot());
        ((ObjectNode) row.at("/answers/0")).put("occurrenceKey", "default");
        assertThrows(ExchangeRecords.Invalid.class, () -> format.normalize(row));
    }
}
