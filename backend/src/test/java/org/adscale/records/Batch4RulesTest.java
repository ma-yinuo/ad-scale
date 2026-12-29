package org.adscale.records;

import java.util.LinkedHashMap;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.JsonNodeFactory;

import org.adscale.records.MmseFields.Entry;

import static org.junit.jupiter.api.Assertions.*;

class Batch4RulesTest {
    private static final ScaleCatalog CATALOG = loadCatalog();

    private static ScaleCatalog loadCatalog() {
        try {
            return new ScaleCatalog(new PathMatchingResourcePatternResolver(), JsonMapper.builder().build());
        } catch (Exception e) {
            throw new AssertionError(e);
        }
    }

    private static Entry ans(String id, String val) {
        return new Entry(id, MmseFields.DEFAULT, "ANSWERED", JsonNodeFactory.instance.stringNode(val));
    }

    private static Entry ans(String id, int val) {
        return new Entry(id, MmseFields.DEFAULT, "ANSWERED", JsonNodeFactory.instance.numberNode(val));
    }

    @Test
    void integerOrNaAcceptsZeroTo99AndLiteralNaOnly() {
        var scale = CATALOG.find("SCD-INTERVIEW-PAT", "1");
        assertNotNull(scale);
        assertEquals(36, scale.fields().size());
        var field = scale.field("scd_interview.p1.first_told_months");
        assertTrue(field.accepts(ans("scd_interview.p1.first_told_months", 0)));
        assertTrue(field.accepts(ans("scd_interview.p1.first_told_months", 99)));
        assertTrue(field.accepts(ans("scd_interview.p1.first_told_months", "NA")));
        assertFalse(field.accepts(ans("scd_interview.p1.first_told_months", 100)));
        assertFalse(field.accepts(ans("scd_interview.p1.first_told_months", "unknown")));
    }

    @Test
    void informantNullStatusExceptionAppliesAndBlocks() {
        var scale = CATALOG.find("SCD-INTERVIEW-INF", "1");
        assertNotNull(scale);
        assertEquals(20, scale.fields().size());
        var values = new LinkedHashMap<String, Entry>();
        // When status is absent/UNANSWERED, relation and q1..q6 are applicable
        assertTrue(scale.field("scd_informant.relation").applicable(values));
        assertTrue(scale.field("scd_informant.q1").applicable(values));
        assertFalse(scale.field("scd_informant.q1.onset").applicable(values));

        values.put("scd_informant.q1", ans("scd_informant.q1", 1));
        assertTrue(scale.field("scd_informant.q1.onset").applicable(values));

        // Blocking status disables relation & q1..q6
        values.put("scd_informant.status", ans("scd_informant.status", 1));
        assertFalse(scale.field("scd_informant.relation").applicable(values));
        assertFalse(scale.field("scd_informant.q1").applicable(values));
    }

    @Test
    void labsNotCheckedAndCoverConstraintsWork() {
        var labs = CATALOG.find("LABS", "1");
        assertNotNull(labs);
        assertTrue(labs.field("labs.g1").accepts(new Entry("labs.g1", MmseFields.DEFAULT, "NOT_CHECKED", null)));
        assertTrue(labs.field("labs.g1").accepts(ans("labs.g1", 2)));

        var cover = CATALOG.find("MAIN-COVER", "1");
        assertNotNull(cover);
        assertTrue(Boolean.TRUE.equals(cover.field("cover.institution_printed").spec().readOnly()));
        assertTrue(Boolean.TRUE.equals(cover.field("cover.diagnosis_text").spec().doctorOnly()));
        assertTrue(cover.field("cover.id_card").accepts(ans("cover.id_card", "11010119600101123X")));
        assertFalse(cover.field("cover.id_card").accepts(ans("cover.id_card", "123")));

        var diagnosis = CATALOG.find("DIAGNOSIS", "1");
        assertNotNull(diagnosis);
        assertTrue(Boolean.TRUE.equals(diagnosis.field("diagnosis.j").spec().doctorOnly()));
    }
}
