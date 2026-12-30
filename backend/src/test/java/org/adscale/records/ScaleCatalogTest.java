package org.adscale.records;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.nio.charset.StandardCharsets;

import org.junit.jupiter.api.Test;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.ResourcePatternResolver;

import tools.jackson.databind.json.JsonMapper;

class ScaleCatalogTest {
    @Test
    void attachmentsDefaultToImagesAndOnlyExplicitAudioFieldsAcceptRecordings() throws Exception {
        var definition = new ByteArrayResource("""
                {
                  "scaleCode": "FIXTURE", "version": "1", "ruleVersion": "fixture-v1",
                  "fields": [
                    {"id": "drawing", "type": "ATTACHMENT"},
                    {"id": "voice", "type": "ATTACHMENT", "attachmentKind": "AUDIO"}
                  ]
                }
                """.getBytes(StandardCharsets.UTF_8));
        var resolver = mock(ResourcePatternResolver.class);
        when(resolver.getResources("classpath*:scales/*.json")).thenReturn(new Resource[] {definition});
        var scale = new ScaleCatalog(resolver, JsonMapper.builder().build()).find("FIXTURE", "1");
        var drawing = scale.field("drawing").attachmentKind();
        var voice = scale.field("voice").attachmentKind();
        for (String type : new String[]{"image/png", "image/jpeg"}) {
            assertTrue(drawing.accepts(type));
            assertFalse(voice.accepts(type));
        }
        for (String type : new String[]{"audio/webm", "audio/ogg", "audio/mp4", "audio/wav", "audio/mpeg"}) {
            assertTrue(voice.accepts(type));
            assertFalse(drawing.accepts(type));
        }
        assertFalse(drawing.accepts("video/mp4"));
        assertFalse(voice.accepts("video/mp4"));
    }

    @Test
    void rejectsAFieldThatControlsItsOwnVisibility() throws Exception {
        var definition = new ByteArrayResource("""
                {
                  "scaleCode": "FIXTURE",
                  "version": "1",
                  "ruleVersion": "fixture-v1",
                  "fields": [
                    {"id": "fixture.self", "label": "Fixture", "type": "TEXT",
                     "when": {"fieldId": "fixture.self", "value": "yes"}}
                  ]
                }
                """.getBytes(StandardCharsets.UTF_8));
        var resolver = mock(ResourcePatternResolver.class);
        when(resolver.getResources("classpath*:scales/*.json"))
                .thenReturn(new Resource[] {definition});

        var error = assertThrows(IllegalStateException.class,
                () -> new ScaleCatalog(resolver, JsonMapper.builder().build()));

        assertEquals("Condition must follow its controlling field: fixture.self", error.getMessage());
    }
}
