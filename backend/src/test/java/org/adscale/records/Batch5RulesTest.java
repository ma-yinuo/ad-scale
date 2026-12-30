package org.adscale.records;

import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.JsonNodeFactory;

import org.adscale.records.MmseFields.Entry;

import static org.junit.jupiter.api.Assertions.*;

class Batch5RulesTest {
    private static final ScaleCatalog CATALOG = loadCatalog();

    private static ScaleCatalog loadCatalog() {
        try {
            return new ScaleCatalog(new PathMatchingResourcePatternResolver(), JsonMapper.builder().build());
        } catch (Exception e) {
            throw new AssertionError(e);
        }
    }

    private static Entry ans(String id, String occ, JsonNode val) {
        return new Entry(id, occ, "ANSWERED", val);
    }

    private static Entry ans(String id, BigDecimal val) {
        return new Entry(id, MmseFields.DEFAULT, "ANSWERED", JsonNodeFactory.instance.numberNode(val));
    }

    private static Entry ans(String id, int val) {
        return new Entry(id, MmseFields.DEFAULT, "ANSWERED", JsonNodeFactory.instance.numberNode(val));
    }

    private static Entry ans(String id, String val) {
        return new Entry(id, MmseFields.DEFAULT, "ANSWERED", JsonNodeFactory.instance.stringNode(val));
    }

    @Test
    void adasCogIncludesAttentionAndRoundsTotalHalfUpAtEnd() {
        var scale = CATALOG.find("ADAS-Cog", "1");
        assertNotNull(scale);
        assertEquals(20, scale.fields().size());
        var values = new LinkedHashMap<String, Entry>();
        values.put("adas.word_recall", ans("adas.word_recall", new BigDecimal("1.333333")));
        values.put("adas.word_recognition", ans("adas.word_recognition", new BigDecimal("1.333333")));
        for (String id : List.of("adas.naming", "adas.commands", "adas.construction", "adas.ideational",
                "adas.orientation", "adas.recall_instructions", "adas.spoken_language",
                "adas.word_finding", "adas.comprehension", "adas.attention")) {
            values.put(id, ans(id, 0));
        }
        var derived = scale.derive(values).entries().stream()
                .filter(e -> "adas.total".equals(e.fieldId())).findFirst().orElseThrow();
        // MAT-020: 4/3 + 4/3 = 2.6666... -> 2.67 (not 1.33 + 1.33 = 2.66)
        assertEquals(new BigDecimal("2.67"), derived.value().decimalValue());

        // Incomplete trials: reference_mean & reference_total must be absent
        values.put(Entry.key("adas.word_recall.trial_errors", "trial-1"), ans("adas.word_recall.trial_errors", "trial-1", JsonNodeFactory.instance.numberNode(1)));
        values.put(Entry.key("adas.word_recall.trial_errors", "trial-2"), ans("adas.word_recall.trial_errors", "trial-2", JsonNodeFactory.instance.numberNode(1)));
        assertTrue(scale.derive(values).entries().stream().noneMatch(e -> "adas.word_recall.reference_mean".equals(e.fieldId())));

        // All 3 trials for Q1 & Q7 with (1, 1, 2) errors -> 4/3 + 4/3 = 2.67
        values.put(Entry.key("adas.word_recall.trial_errors", "trial-3"), ans("adas.word_recall.trial_errors", "trial-3", JsonNodeFactory.instance.numberNode(2)));
        values.put(Entry.key("adas.word_recognition.trial_errors", "trial-1"), ans("adas.word_recognition.trial_errors", "trial-1", JsonNodeFactory.instance.numberNode(1)));
        values.put(Entry.key("adas.word_recognition.trial_errors", "trial-2"), ans("adas.word_recognition.trial_errors", "trial-2", JsonNodeFactory.instance.numberNode(1)));
        values.put(Entry.key("adas.word_recognition.trial_errors", "trial-3"), ans("adas.word_recognition.trial_errors", "trial-3", JsonNodeFactory.instance.numberNode(2)));
        var fullDerived = scale.derive(values).entries();
        var q1Mean = fullDerived.stream().filter(e -> "adas.word_recall.reference_mean".equals(e.fieldId())).findFirst().orElseThrow();
        var q7Mean = fullDerived.stream().filter(e -> "adas.word_recognition.reference_mean".equals(e.fieldId())).findFirst().orElseThrow();
        var refTotal = fullDerived.stream().filter(e -> "adas.reference_total".equals(e.fieldId())).findFirst().orElseThrow();
        assertEquals(new BigDecimal("1.33"), q1Mean.value().decimalValue());
        assertEquals(new BigDecimal("1.33"), q7Mean.value().decimalValue());
        assertEquals(new BigDecimal("2.67"), refTotal.value().decimalValue());
    }

    @Test
    void cdrSupportsThreeTrialsEmptyArrayAndIndependentSb() {
        var scale = CATALOG.find("CDR", "1");
        assertNotNull(scale);
        assertEquals(35, scale.fields().size());
        var repeat = scale.field("cdr.subj.name_address_repeat");
        assertEquals(List.of("trial-1", "trial-2", "trial-3"), scale.occurrences(repeat));

        var emptyArr = JsonNodeFactory.instance.arrayNode();
        assertTrue(repeat.accepts(ans("cdr.subj.name_address_repeat", "trial-1", emptyArr)));

        var values = new LinkedHashMap<String, Entry>();
        values.put("cdr.domain.memory", ans("cdr.domain.memory", "0.5"));
        values.put("cdr.domain.orientation", ans("cdr.domain.orientation", "0"));
        values.put("cdr.domain.judgment", ans("cdr.domain.judgment", "0.5"));
        values.put("cdr.domain.social", ans("cdr.domain.social", "0"));
        values.put("cdr.domain.home_hobby", ans("cdr.domain.home_hobby", "0.5"));
        // Missing selfcare -> cdr.sb absent
        assertTrue(scale.derive(values).entries().stream().noneMatch(e -> "cdr.sb".equals(e.fieldId())));

        values.put("cdr.domain.selfcare", ans("cdr.domain.selfcare", "0"));
        var sb = scale.derive(values).entries().stream()
                .filter(e -> "cdr.sb".equals(e.fieldId())).findFirst().orElseThrow();
        assertEquals(new BigDecimal("1.5"), sb.value().decimalValue());
    }

    @Test
    void vftSttLogicalMemoryMocaAvltBntMesAllLoadedAndValid() {
        assertEquals(5, CATALOG.find("VFT", "1").fields().size());
        assertEquals(14, CATALOG.find("STT", "1").fields().size());
        assertEquals(75, CATALOG.find("LOGICAL-MEMORY", "1").fields().size());
        assertEquals(105, CATALOG.find("MOCA-B", "1").fields().size());
        assertEquals(110, CATALOG.find("AVLT", "1").fields().size());
        assertEquals(181, CATALOG.find("BNT", "1").fields().size());
        var mes = CATALOG.find("MES", "1");
        assertEquals(151, mes.fields().size());
        for (String fieldId : List.of("mes.conflict.video", "mes.go_no_go.video", "mes.motor.video")) {
            var field = mes.field(fieldId);
            assertEquals(MmseFields.Type.ATTACHMENT, field.type());
            assertEquals(MmseFields.AttachmentKind.VIDEO, field.attachmentKind());
        }

        var vft = CATALOG.find("VFT", "1");
        assertTrue(vft.field("vft.period_3.words").accepts(
                ans("vft.period_3.words", "default", JsonNodeFactory.instance.arrayNode())));

        var bnt = CATALOG.find("BNT", "1");
        var rec = JsonNodeFactory.instance.objectNode().put("stage", "semantic").put("response", "树");
        var arr = JsonNodeFactory.instance.arrayNode().add(rec);
        assertTrue(bnt.field("bnt.item_14.cue_attempts").accepts(
                ans("bnt.item_14.cue_attempts", "default", arr)));
    }

    @Test
    void requiresAssessMatchesFieldDictionaryAndCdrRequiredOriginalFields() {
        var mes = CATALOG.find("MES", "1");
        assertTrue(mes.field("mes.total_score").requiresAssess());
        var adas = CATALOG.find("ADAS-Cog", "1");
        assertTrue(adas.field("adas.word_recall").requiresAssess());
        assertFalse(adas.field("adas.total").requiresAssess());

        var cdr = CATALOG.find("CDR", "1");
        assertTrue(cdr.field("cdr.global").requiresAssess());
        assertTrue(cdr.field("cdr.domain.memory").requiresAssess());
        assertFalse(cdr.field("cdr.inf.memory_record").requiresAssess());
        assertFalse(cdr.field("cdr.subj.orientation_date").requiresAssess());

        long requiredOriginals = cdr.fields().stream()
                .filter(f -> (f.fieldId().startsWith("cdr.inf.") || f.fieldId().startsWith("cdr.subj.")) && f.required())
                .count();
        assertEquals(26, requiredOriginals);
        assertFalse(cdr.field("cdr.subj.name_address_repeat").required());

        var faq = CATALOG.find("FAQ", "1");
        assertFalse(faq.field("faq.total_score").requiresAssess());
        assertFalse(faq.field("faq.item_01.answer").requiresAssess());
        var ecog = CATALOG.find("ECOG", "1");
        assertTrue(ecog.field("ecog.total_score").requiresAssess());
        assertFalse(ecog.field("ecog.item_01.answer").requiresAssess());

        // P1-A: MMSE retries maxItems=5, VFT words allow > 30 items
        var mmseRetries = MmseFields.field("mmse.item_11.retries");
        var five = JsonNodeFactory.instance.arrayNode();
        for (int i = 0; i < 5; i++) five.add("词" + i);
        assertTrue(mmseRetries.accepts(ans("mmse.item_11.retries", "default", five)));
        var six = JsonNodeFactory.instance.arrayNode();
        for (int i = 0; i < 6; i++) six.add("词" + i);
        assertFalse(mmseRetries.accepts(ans("mmse.item_11.retries", "default", six)));

        var vft = CATALOG.find("VFT", "1");
        var thirtyOne = JsonNodeFactory.instance.arrayNode();
        for (int i = 0; i < 31; i++) thirtyOne.add("词" + i);
        assertTrue(vft.field("vft.period_1.words").accepts(ans("vft.period_1.words", "default", thirtyOne)));

        // P2-5: CDR ascending order, 1000-char limit, and ECOG manual total_score preserved
        assertFalse(cdr.field("cdr.subj.name_address_repeat").accepts(
                ans("cdr.subj.name_address_repeat", "trial-1",
                        JsonNodeFactory.instance.arrayNode().add("2").add("1"))));
        assertTrue(cdr.field("cdr.inf.memory_record").accepts(
                ans("cdr.inf.memory_record", "a".repeat(1000))));
        assertFalse(cdr.field("cdr.inf.memory_record").accepts(
                ans("cdr.inf.memory_record", "a".repeat(1001))));

        var ecogVals = new LinkedHashMap<String, Entry>();
        for (int i = 1; i <= 12; i++) {
            String id = String.format("ecog.item_%02d.answer", i);
            ecogVals.put(id, ans(id, "1"));
        }
        ecogVals.put("ecog.total_score", ans("ecog.total_score", 20));
        var ecogDerived = ecog.derive(ecogVals).entries();
        assertEquals(20, ecogDerived.stream().filter(e -> "ecog.total_score".equals(e.fieldId()))
                .findFirst().orElseThrow().value().asInt());
        assertEquals(12, ecogDerived.stream().filter(e -> "ecog.score_sum".equals(e.fieldId()))
                .findFirst().orElseThrow().value().asInt());
    }

    @Test
    void t028Conditional105FieldsConfiguredWithBooleanControls() {
        assertEquals(60, CATALOG.find("BNT", "1").fields().stream().filter(f -> f.conditionFieldId() != null).count());
        assertEquals(33, CATALOG.find("MOCA-B", "1").fields().stream().filter(f -> f.conditionFieldId() != null).count());
        assertEquals(10, CATALOG.find("STT", "1").fields().stream().filter(f -> f.conditionFieldId() != null).count());
        assertEquals(2, CATALOG.find("LOGICAL-MEMORY", "1").fields().stream().filter(f -> f.conditionFieldId() != null).count());

        for (String code : List.of("BNT", "MOCA-B", "STT", "LOGICAL-MEMORY")) {
            var scale = CATALOG.find(code, "1");
            for (var field : scale.fields()) {
                if (field.conditionFieldId() != null) {
                    var ctrl = scale.field(field.conditionFieldId());
                    assertNotNull(ctrl, code + ":" + field.fieldId());
                    assertEquals(MmseFields.Type.BOOLEAN, ctrl.type(), code + ":" + ctrl.fieldId());
                    assertFalse(field.applicable(Map.of()), code + ":" + field.fieldId());
                    assertTrue(field.applicable(Map.of(ctrl.fieldId(),
                            ans(ctrl.fieldId(), "default", JsonNodeFactory.instance.booleanNode(true)))),
                            code + ":" + field.fieldId());
                }
            }
        }
    }
}
