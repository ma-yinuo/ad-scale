package org.adscale.exchange;

import java.util.List;

import org.adscale.auth.AccessGuard.Failure;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ExchangeExportTest {
    private final JsonMapper json = JsonMapper.builder().build();

    private JsonNode node(String text) {
        return json.readTree(text);
    }

    @Test
    void localSourceWinsOverImportedCopyForTheSameIdentity() {
        var localPatient = node("{\"recordType\":\"patient\",\"sourcePatientId\":\"p\","
                + "\"patient\":{\"localNo\":\"L-1\",\"name\":\"Local\"}}");
        var importedPatient = node("{\"recordType\":\"patient\",\"sourcePatientId\":\"p\","
                + "\"patient\":{\"localNo\":\"L-1\",\"name\":\"Old\"}}");
        var localAssessment = node("{\"recordType\":\"assessment\",\"sourceAssessmentId\":\"a\","
                + "\"sourcePatientId\":\"p\",\"assessedAt\":\"2026-12-01T00:00:00Z\"}");
        var importedAssessment = node("{\"recordType\":\"assessment\",\"sourceAssessmentId\":\"a\","
                + "\"sourcePatientId\":\"p\",\"assessedAt\":\"2026-12-02T00:00:00Z\"}");
        var localScale = node("{\"recordType\":\"scaleRecord\",\"sourceRecordId\":\"r\","
                + "\"sourceAssessmentId\":\"a\",\"status\":\"DRAFT\"}");
        var importedScale = node("{\"recordType\":\"scaleRecord\",\"sourceRecordId\":\"r\","
                + "\"sourceAssessmentId\":\"a\",\"status\":\"APPROVED\"}");
        var imported = new ExchangeExport.Source("A", importedPatient, importedAssessment, importedScale, false);
        var local = new ExchangeExport.Source("A", localPatient, localAssessment, localScale, true);

        var merged = ExchangeExport.merge(List.of(imported, local));

        assertEquals(3, merged.size());
        assertTrue(merged.contains(localPatient));
        assertTrue(merged.contains(localAssessment));
        assertTrue(merged.contains(localScale));
        assertFalse(merged.contains(importedPatient));
        assertFalse(merged.contains(importedAssessment));
        assertFalse(merged.contains(importedScale));
    }

    @Test
    void twoDifferentLocalRowsForTheSameIdentityStopTheExport() {
        var localPatient = node("{\"recordType\":\"patient\",\"sourcePatientId\":\"p\","
                + "\"patient\":{\"localNo\":\"L-1\",\"name\":\"Local\"}}");
        var otherPatient = node("{\"recordType\":\"patient\",\"sourcePatientId\":\"p\","
                + "\"patient\":{\"localNo\":\"L-1\",\"name\":\"Changed\"}}");
        var assessment = node("{\"recordType\":\"assessment\",\"sourceAssessmentId\":\"a\","
                + "\"sourcePatientId\":\"p\",\"assessedAt\":\"2026-12-01T00:00:00Z\"}");
        var scale = node("{\"recordType\":\"scaleRecord\",\"sourceRecordId\":\"r\","
                + "\"sourceAssessmentId\":\"a\",\"status\":\"DRAFT\"}");
        var first = new ExchangeExport.Source("A", localPatient, assessment, scale, true);
        var second = new ExchangeExport.Source("A", otherPatient, assessment, scale, true);

        assertThrows(Failure.class, () -> ExchangeExport.merge(List.of(first, second)));
    }

    @Test
    void csvCellKeepsTextWithoutJsonQuotes() {
        assertEquals("头痛", ExchangeExport.cell(node("\"头痛\"")));
        assertEquals("42", ExchangeExport.cell(node("42")));
        assertEquals("[1,2]", ExchangeExport.cell(node("[1,2]")));
        assertEquals("", ExchangeExport.cell(node("null")));
    }
}
