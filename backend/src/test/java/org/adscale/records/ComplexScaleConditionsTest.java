package org.adscale.records;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.JsonNodeFactory;

import org.adscale.records.MmseFields.Entry;

/**
 * T-028：BNT 60、MoCA-B 33、STT 10、LOGICAL-MEMORY 2 共 105 条 when 显示条件与控制字段。
 */
class ComplexScaleConditionsTest {
    private static final ScaleCatalog CATALOG = loadCatalog();

    private static ScaleCatalog loadCatalog() {
        try {
            return new ScaleCatalog(new PathMatchingResourcePatternResolver(), JsonMapper.builder().build());
        } catch (Exception e) {
            throw new AssertionError(e);
        }
    }

    private static Entry answered(String id, boolean value) {
        return new Entry(id, MmseFields.DEFAULT, "ANSWERED", JsonNodeFactory.instance.booleanNode(value));
    }

    private static Entry answered(String id, String value) {
        return new Entry(id, MmseFields.DEFAULT, "ANSWERED", JsonNodeFactory.instance.stringNode(value));
    }

    private static Map<String, Entry> values(Entry... entries) {
        var map = new LinkedHashMap<String, Entry>();
        for (Entry entry : entries) {
            map.put(entry.fieldId(), entry);
        }
        return map;
    }

    private static boolean isAppendedControl(MmseFields.Field field) {
        return field.type() == MmseFields.Type.BOOLEAN && field.spec() != null
                && (field.fieldId().endsWith(".administered") || field.fieldId().endsWith(".presented")
                || field.fieldId().endsWith(".prompted")
                || field.fieldId().endsWith(".cue_given") || field.fieldId().endsWith(".recognition_given"));
    }

    private static long conditionalCount(String code) {
        // 只统计源题条件字段；控制项自身挂接上级条件（如 MoCA-B 的 prompted 由自由回忆标记控制）不计入 105
        return CATALOG.find(code, "1").fields().stream()
                .filter(f -> f.conditionFieldId() != null && !isAppendedControl(f)).count();
    }

    @Test
    void exactlyOneHundredFiveConditionFieldsAcrossFourScales() {
        assertEquals(60, conditionalCount("BNT"));
        assertEquals(33, conditionalCount("MOCA-B"));
        assertEquals(10, conditionalCount("STT"));
        assertEquals(2, conditionalCount("LOGICAL-MEMORY"));
        assertEquals(105, conditionalCount("BNT") + conditionalCount("MOCA-B")
                + conditionalCount("STT") + conditionalCount("LOGICAL-MEMORY"));
    }

    @Test
    void bntCueAndRecognitionControlledByAppendedBooleanFields() {
        var bnt = CATALOG.find("BNT", "1");
        var cue = bnt.field("bnt.item_14.cue_attempts");
        var recognition = bnt.field("bnt.item_14.recognition_answer");
        assertNotNull(cue);
        assertEquals("bnt.item_14.cue_given", cue.conditionFieldId());
        assertEquals("bnt.item_14.recognition_given", recognition.conditionFieldId());
        // 控制项不是源题字段：无公共结果映射，也不作为必填字段
        for (String id : List.of("bnt.item_14.cue_given", "bnt.item_14.recognition_given")) {
            var control = bnt.field(id);
            assertNotNull(control);
            assertEquals(null, control.spec().publicCode());
            assertFalse(control.required());
            assertTrue(control.spec().when() == null);
        }
        // 未记录控制项 → 不适用
        assertFalse(cue.applicable(values()));
        assertFalse(recognition.applicable(values()));
        // 控制项为否 → 不适用
        assertFalse(cue.applicable(values(answered("bnt.item_14.cue_given", false))));
        assertFalse(recognition.applicable(values(answered("bnt.item_14.recognition_given", false))));
        // 控制项为是 → 适用
        var yes = values(answered("bnt.item_14.cue_given", true), answered("bnt.item_14.recognition_given", true));
        assertTrue(cue.applicable(yes));
        assertTrue(recognition.applicable(yes));
    }

    @Test
    void mocaRecallPhasesAndPromptChains() {
        var moca = CATALOG.find("MOCA-B", "1");
        var mark = moca.field("moca_b.recall.immediate_1.word_01.mark");
        assertEquals("moca_b.recall.immediate_1.administered", mark.conditionFieldId());
        assertFalse(mark.applicable(values()));
        assertTrue(mark.applicable(values(answered("moca_b.recall.immediate_1.administered", true))));

        // 延迟分类提示的词标记：先在自由回忆未回忆出，且实际给予该词提示
        var prompted = moca.field("moca_b.recall.category.word_02.prompted");
        var categoryMark = moca.field("moca_b.recall.category.word_02.mark");
        assertEquals("moca_b.recall.free.word_02.mark", prompted.conditionFieldId());
        assertEquals("moca_b.recall.category.word_02.prompted", categoryMark.conditionFieldId());
        assertFalse(prompted.applicable(values()));
        assertFalse(prompted.applicable(values(answered("moca_b.recall.free.word_02.mark", "正确"))));
        assertTrue(prompted.applicable(values(answered("moca_b.recall.free.word_02.mark", "错误"))));
        // 控制项为否（未实际提示）→ 不适用；为是 → 适用
        assertFalse(categoryMark.applicable(values(answered("moca_b.recall.category.word_02.prompted", false))));
        assertTrue(categoryMark.applicable(values(answered("moca_b.recall.category.word_02.prompted", true))));
        // 词未在自由回忆中回忆出时控制项才可用；自由回忆正确时控制项不适用
        assertFalse(prompted.applicable(values(answered("moca_b.recall.free.word_02.mark", "正确"))));

        // 注意力白底/黑底行
        var white = moca.field("moca_b.attention.white.read_digits");
        assertEquals("moca_b.attention.white.administered", white.conditionFieldId());
        var row1 = moca.field("moca_b.attention.black.row_1.read_digits");
        var row2 = moca.field("moca_b.attention.black.row_2.read_digits");
        assertEquals("moca_b.attention.black.row_1.presented", row1.conditionFieldId());
        assertEquals("moca_b.attention.black.row_2.presented", row2.conditionFieldId());
        assertFalse(row1.applicable(values(answered("moca_b.attention.black.row_2.presented", true))));
        assertTrue(row1.applicable(values(answered("moca_b.attention.black.row_1.presented", true))));
    }

    @Test
    void sttAndLogicalMemoryStageControls() {
        var stt = CATALOG.find("STT", "1");
        var seconds = stt.field("stt.b.test.elapsed_seconds");
        assertEquals("stt.b.test.administered", seconds.conditionFieldId());
        assertFalse(seconds.applicable(values()));
        assertTrue(seconds.applicable(values(answered("stt.b.test.administered", true))));
        // 未施测的 STT 字段无公共结果
        var control = stt.field("stt.b.test.administered");
        assertEquals(null, control.spec().publicCode());

        var lm = CATALOG.find("LOGICAL-MEMORY", "1");
        var immediate = lm.field("logical_memory.immediate.spoken");
        var delayed = lm.field("logical_memory.delayed.spoken");
        assertEquals("logical_memory.immediate.administered", immediate.conditionFieldId());
        assertEquals("logical_memory.delayed.administered", delayed.conditionFieldId());
        assertFalse(immediate.applicable(values(answered("logical_memory.delayed.administered", true))));
        assertTrue(delayed.applicable(values(answered("logical_memory.delayed.administered", true))));
    }

    @Test
    void mocaRequiredFieldsSkipConditionalNonRequiredFields() {
        var moca = CATALOG.find("MOCA-B", "1");
        long required = moca.fields().stream().filter(MmseFields.Field::required).count();
        assertEquals(80, required);
        assertTrue(moca.field("moca_b.recall.immediate_1.word_01.mark").required());
        assertFalse(moca.field("moca_b.recall.category.word_01.mark").required());
        assertFalse(moca.field("moca_b.recall.immediate_1.administered").required());
        assertFalse(moca.field("moca_b.fluency.period_1.words").required());
        assertFalse(moca.field("moca_b.total_score").required());
    }
}
