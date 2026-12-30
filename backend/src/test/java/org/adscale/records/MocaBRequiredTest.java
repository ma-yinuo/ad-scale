package org.adscale.records;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.JsonNodeFactory;

import org.adscale.records.MmseFields.Entry;

/** T-028：moca-b-v1 补齐 80 个 required 源字段；条件必填字段仅在 when 适用时参与提交校验。 */
class MocaBRequiredTest {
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

    @Test
    void eightyRequiredSourceFieldsAndControlsNotRequired() {
        var moca = CATALOG.find("MOCA-B", "1");
        assertEquals(105, moca.fields().size());
        assertEquals(80, moca.fields().stream().filter(MmseFields.Field::required).count());
        assertTrue(moca.field("moca_b.recall.immediate_1.word_01.mark").required());
        assertTrue(moca.field("moca_b.recall.choice.word_01.mark").required());
        assertTrue(moca.field("moca_b.naming.score").required());
        // 控制项与明确选填字段不设必填
        assertFalse(moca.field("moca_b.recall.immediate_1.administered").required());
        assertFalse(moca.field("moca_b.recall.category.word_01.mark").required());
        assertFalse(moca.field("moca_b.recall.choice.spoken").required());
        assertFalse(moca.field("moca_b.total_score").required());
        assertFalse(moca.field("moca_b.fluency.period_1.words").required());
        assertFalse(moca.field("moca_b.abstraction.practice").required());
    }

    @Test
    void conditionalRequiredFieldsOnlyCheckedWhenApplicable() {
        var moca = CATALOG.find("MOCA-B", "1");
        // 未设置阶段控制项：条件必填字段不适用 → requireComplete 不拦截
        assertTrue(missing(moca, new LinkedHashMap<>()).stream()
                .noneMatch(e -> e.fieldId().startsWith("moca_b.recall.immediate_1.")));
        // 阶段控制项为 true：其 6 个必填条件字段参与提交校验
        Map<String, Entry> values = new LinkedHashMap<>();
        values.put("moca_b.recall.immediate_1.administered", answered("moca_b.recall.immediate_1.administered", true));
        List<MmseFailure.FieldError> immediateMissing = missing(moca, values).stream()
                .filter(e -> e.fieldId().startsWith("moca_b.recall.immediate_1.")).toList();
        assertEquals(6, immediateMissing.size());
        assertEquals(List.of("moca_b.recall.immediate_1.spoken", "moca_b.recall.immediate_1.word_01.mark"),
                immediateMissing.stream().map(MmseFailure.FieldError::fieldId).limit(2).toList());
        // 控制项关闭：旧作答降为 NOT_APPLICABLE，不再要求
        values.put("moca_b.recall.immediate_1.administered", answered("moca_b.recall.immediate_1.administered", false));
        assertTrue(missing(moca, values).stream()
                .noneMatch(e -> e.fieldId().startsWith("moca_b.recall.immediate_1.")));
    }

    private static List<MmseFailure.FieldError> missing(ScaleCatalog.Scale scale, Map<String, Entry> values) {
        return scale.fields().stream()
                .filter(field -> field.required() && field.applicable(values))
                .filter(field -> {
                    Entry answer = values.get(field.fieldId());
                    return answer == null || "UNANSWERED".equals(answer.answerState());
                })
                .map(field -> new MmseFailure.FieldError(field.fieldId(), MmseFields.DEFAULT, null, "必填"))
                .toList();
    }
}
