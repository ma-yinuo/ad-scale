package org.adscale.records;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.core.io.support.ResourcePatternResolver;
import tools.jackson.databind.json.JsonMapper;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class ReportFieldsTest {
    private final JsonMapper json = new JsonMapper();

    @Test
    void countOnlyConfiguredOccurrencesAndTreatAnAnsweredListAsOneInstance() throws IOException {
        var resources = mock(ResourcePatternResolver.class);
        String definition = """
                {"scaleCode":"TEST","version":"1","ruleVersion":"test-v1","fields":[
                  {"id":"test.round","type":"TEXTS","occurrences":["first","second","third"]}
                ]}
                """;
        when(resources.getResources("classpath*:scales/*.json")).thenReturn(new Resource[]{
                new ByteArrayResource(definition.getBytes(StandardCharsets.UTF_8))});
        var fields = new ReportFields(new ScaleCatalog(resources, json), json);
        var result = fields.applicable("TEST", "1", "test-v1", """
                [
                  {"fieldId":"test.round","occurrenceKey":"first","answerState":"ANSWERED","value":[]},
                  {"fieldId":"test.round","occurrenceKey":"second","answerState":"NOT_CHECKED"},
                  {"fieldId":"test.round","occurrenceKey":"retired","answerState":"ANSWERED","value":["x"]}
                ]
                """, false);
        assertEquals(List.of("ANSWERED", "NOT_CHECKED", "UNANSWERED"),
                result.stream().map(ReportFields.State::answerState).toList());
    }

    @Test
    void draftReferenceMeanUsesAllThreeAdasTrials() throws IOException {
        var fields = new ReportFields(new ScaleCatalog(new PathMatchingResourcePatternResolver(), json), json);
        var states = fields.applicable("ADAS-Cog", "1", "ad-course-adascog12-v1", """
                [
                  {"fieldId":"adas.word_recall.trial_errors","occurrenceKey":"trial-1","answerState":"ANSWERED","value":0},
                  {"fieldId":"adas.word_recall.trial_errors","occurrenceKey":"trial-2","answerState":"ANSWERED","value":1},
                  {"fieldId":"adas.word_recall.trial_errors","occurrenceKey":"trial-3","answerState":"ANSWERED","value":2}
                ]
                """, false);
        assertEquals(List.of("ANSWERED"), states.stream()
                .filter(state -> state.fieldId().equals("adas.word_recall.reference_mean"))
                .map(ReportFields.State::answerState).toList());
    }

    @Test
    void olderMmseDraftInfersPresentationButExplicitFalseHidesStaleRepeat() throws IOException {
        var fields = new ReportFields(new ScaleCatalog(new PathMatchingResourcePatternResolver(), json), json);
        var states = fields.applicable("MMSE", "1", "ad-course-mmse-v1", """
                [
                  {"fieldId":"mmse.item_11.retries","occurrenceKey":"default","answerState":"ANSWERED","value":["a","b"]},
                  {"fieldId":"mmse.item_12.repeat_presented","occurrenceKey":"default","answerState":"ANSWERED","value":false},
                  {"fieldId":"mmse.item_12.retries","occurrenceKey":"default","answerState":"ANSWERED","value":["c"]}
                ]
                """, false);
        assertEquals(List.of("mmse.item_11.retries"), states.stream()
                .filter(state -> state.fieldId().endsWith(".retries"))
                .map(ReportFields.State::fieldId).toList());
    }
}
