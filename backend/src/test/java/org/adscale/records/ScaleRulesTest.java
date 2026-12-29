package org.adscale.records;

import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.JsonNodeFactory;

import org.adscale.records.MmseFields.Entry;

import static org.junit.jupiter.api.Assertions.*;

class ScaleRulesTest {
    private static final ScaleCatalog CATALOG = loadCatalog();

    private static ScaleCatalog loadCatalog() {
        try {
            return new ScaleCatalog(new PathMatchingResourcePatternResolver(), JsonMapper.builder().build());
        } catch (Exception e) {
            throw new AssertionError(e);
        }
    }

    private static Entry ans(String fieldId, int value) {
        return new Entry(fieldId, MmseFields.DEFAULT, "ANSWERED", JsonNodeFactory.instance.numberNode(value));
    }

    private static Entry ans(String fieldId, BigDecimal value) {
        return new Entry(fieldId, MmseFields.DEFAULT, "ANSWERED", JsonNodeFactory.instance.numberNode(value));
    }

    private static Entry ans(String fieldId, String value) {
        return new Entry(fieldId, MmseFields.DEFAULT, "ANSWERED", JsonNodeFactory.instance.stringNode(value));
    }

    private static Entry unable(String fieldId) {
        return new Entry(fieldId, MmseFields.DEFAULT, "UNABLE_TO_COMPLETE", null);
    }

    private static Map<String, JsonNode> derivedMap(ScaleRules.Derived derived, ScaleCatalog.Scale scale) {
        var result = new LinkedHashMap<String, JsonNode>();
        for (Entry entry : derived.entries()) {
            if (scale.field(entry.fieldId()).type() == MmseFields.Type.DERIVED) {
                result.put(entry.fieldId(), entry.value());
            }
        }
        return result;
    }

    @Test
    void ecogDistinguishesPartialAllNaAndCompleteNumericMean() {
        var scale = CATALOG.find("ECOG", "1");
        assertNotNull(scale);
        assertEquals(19, scale.fields().size());

        // Partial: 11 items answered -> all derived fields absent
        var partial = new LinkedHashMap<String, Entry>();
        for (int i = 1; i <= 11; i++) {
            partial.put(String.format(Locale.ROOT, "ecog.item_%02d.answer", i),
                    ans(String.format(Locale.ROOT, "ecog.item_%02d.answer", i), 2));
        }
        assertTrue(derivedMap(scale.derive(partial), scale).isEmpty());

        // 11 numeric + 1 NA -> valid_count=11, score_sum/mean_score/total_score absent
        partial.put("ecog.item_12.answer", ans("ecog.item_12.answer", "NA"));
        var withNa = derivedMap(scale.derive(partial), scale);
        assertEquals(11, withNa.get("ecog.valid_count").asInt());
        assertFalse(withNa.containsKey("ecog.score_sum"));
        assertFalse(withNa.containsKey("ecog.mean_score"));
        assertFalse(withNa.containsKey("ecog.total_score"));

        // All 12 NA -> valid_count=0, others absent
        var allNa = new LinkedHashMap<String, Entry>();
        for (int i = 1; i <= 12; i++) {
            String id = String.format(Locale.ROOT, "ecog.item_%02d.answer", i);
            allNa.put(id, ans(id, "NA"));
        }
        var naDerived = derivedMap(scale.derive(allNa), scale);
        assertEquals(0, naDerived.get("ecog.valid_count").asInt());
        assertEquals(1, naDerived.size());

        // All 12 numeric (sum = 28 -> mean = 2.33)
        var complete = new LinkedHashMap<String, Entry>();
        for (int i = 1; i <= 12; i++) {
            String id = String.format(Locale.ROOT, "ecog.item_%02d.answer", i);
            complete.put(id, ans(id, i <= 4 ? 3 : 2));
        }
        var full = derivedMap(scale.derive(complete), scale);
        assertEquals(12, full.get("ecog.valid_count").asInt());
        assertEquals(28, full.get("ecog.score_sum").asInt());
        assertEquals(28, full.get("ecog.total_score").asInt());
        assertEquals(new BigDecimal("2.33"), full.get("ecog.mean_score").decimalValue());
    }

    @Test
    void rbdsqAndScenarioRespectIndependentItemsAndManualTotal() {
        var rbdsq = CATALOG.find("RBDSQ", "1");
        assertNotNull(rbdsq);
        assertEquals(16, rbdsq.fields().size());
        assertNull(rbdsq.field("rbdsq.item_06_1.answer").conditionFieldId());
        assertTrue(rbdsq.field("rbdsq.total_score").accepts(ans("rbdsq.total_score", 0)));
        assertTrue(rbdsq.field("rbdsq.total_score").accepts(ans("rbdsq.total_score", 13)));
        assertFalse(rbdsq.field("rbdsq.total_score").accepts(ans("rbdsq.total_score", 14)));

        var scenario = CATALOG.find("SCENARIO", "1");
        assertNotNull(scenario);
        assertEquals(6, scenario.fields().size());
        assertNull(scenario.field("scenario.cog_02.answer"));
        assertTrue(scenario.field("scenario.cog_03.answer").accepts(ans("scenario.cog_03.answer", 5)));
        assertFalse(scenario.field("scenario.cog_03.answer").accepts(ans("scenario.cog_03.answer", 6)));
    }

    @Test
    void handednessValidatesPairsAndHandlesAmbidextrousBoundaries() {
        var scale = CATALOG.find("HANDEDNESS", "1");
        assertNotNull(scale);
        assertTrue(scale.professionalRatings());

        // Invalid pair (2, 1) -> validation failure
        var invalid = new LinkedHashMap<String, Entry>();
        invalid.put("handedness.item_01.left_score", ans("handedness.item_01.left_score", 2));
        invalid.put("handedness.item_01.right_score", ans("handedness.item_01.right_score", 1));
        assertThrows(MmseFailure.class, () -> ScaleRules.validate(scale, invalid));

        // 9 complete pairs -> no score, note = 分项未完成
        var nine = handednessPairs(7, 2, 0);
        var nineDerived = scale.derive(nine);
        assertTrue(derivedMap(nineDerived, scale).isEmpty());
        assertEquals("分项未完成", nineDerived.notes().get("handedness.laterality_score"));

        // (left=14, right=6) -> -40, 双利手
        var minusForty = scale.derive(handednessPairs(7, 0, 3));
        assertEquals(-40, derivedMap(minusForty, scale).get("handedness.laterality_score").asInt());
        assertEquals("双利手", minusForty.notes().get("handedness.laterality_score"));

        // (left=6, right=14) -> +40, 双利手
        var plusForty = scale.derive(handednessPairs(3, 0, 7));
        assertEquals(40, derivedMap(plusForty, scale).get("handedness.laterality_score").asInt());
        assertEquals("双利手", plusForty.notes().get("handedness.laterality_score"));

        // (left=15, right=5) -> -50, 左利手
        var leftHanded = scale.derive(handednessPairs(7, 1, 2));
        assertEquals(-50, derivedMap(leftHanded, scale).get("handedness.laterality_score").asInt());
        assertEquals("左利手", leftHanded.notes().get("handedness.laterality_score"));

        // (left=5, right=15) -> +50, 右利手
        var rightHanded = scale.derive(handednessPairs(2, 1, 7));
        assertEquals(50, derivedMap(rightHanded, scale).get("handedness.laterality_score").asInt());
        assertEquals("右利手", rightHanded.notes().get("handedness.laterality_score"));
    }

    private static Map<String, Entry> handednessPairs(int leftOnly, int both, int rightOnly) {
        var values = new LinkedHashMap<String, Entry>();
        int idx = 1;
        for (int i = 0; i < leftOnly; i++, idx++) {
            putPair(values, idx, 2, 0);
        }
        for (int i = 0; i < both; i++, idx++) {
            putPair(values, idx, 1, 1);
        }
        for (int i = 0; i < rightOnly; i++, idx++) {
            putPair(values, idx, 0, 2);
        }
        return values;
    }

    private static void putPair(Map<String, Entry> values, int item, int left, int right) {
        String p = String.format(Locale.ROOT, "handedness.item_%02d.", item);
        values.put(p + "left_score", ans(p + "left_score", left));
        values.put(p + "right_score", ans(p + "right_score", right));
    }

    @Test
    void npiComputesPatientAndDistressTotalsIndependently() {
        var scale = CATALOG.find("NPI", "1");
        assertNotNull(scale);
        assertTrue(scale.professionalRatings());
        assertEquals(64, scale.fields().size());

        // Case 1: All 12 domains absent (0) -> both totals 0, no notes
        var allAbsent = new LinkedHashMap<String, Entry>();
        for (int i = 1; i <= 12; i++) {
            String p = String.format(Locale.ROOT, "npi.domain_%02d.present", i);
            allAbsent.put(p, ans(p, 0));
        }
        var zeroRes = scale.derive(allAbsent);
        assertEquals(0, derivedMap(zeroRes, scale).get("npi.patient_total").asInt());
        assertEquals(0, derivedMap(zeroRes, scale).get("npi.distress_total").asInt());
        assertTrue(zeroRes.notes().isEmpty());

        // Case 2: Domain 1 present (freq=2, sev=3, distress=0) -> patient=6, distress=0
        allAbsent.put("npi.domain_01.present", ans("npi.domain_01.present", 1));
        allAbsent.put("npi.domain_01.frequency", ans("npi.domain_01.frequency", 2));
        allAbsent.put("npi.domain_01.severity", ans("npi.domain_01.severity", 3));
        allAbsent.put("npi.domain_01.distress_rating", ans("npi.domain_01.distress_rating", 0));
        var withZeroDistress = scale.derive(allAbsent);
        assertEquals(6, derivedMap(withZeroDistress, scale).get("npi.domain_01.patient_score").asInt());
        assertEquals(6, derivedMap(withZeroDistress, scale).get("npi.patient_total").asInt());
        assertEquals(0, derivedMap(withZeroDistress, scale).get("npi.distress_total").asInt());

        // Case 3: Domain 1 distress UNABLE_TO_COMPLETE -> patient=6, distress omitted with note
        allAbsent.put("npi.domain_01.distress_rating", unable("npi.domain_01.distress_rating"));
        var unableDistress = scale.derive(allAbsent);
        assertEquals(6, derivedMap(unableDistress, scale).get("npi.patient_total").asInt());
        assertFalse(derivedMap(unableDistress, scale).containsKey("npi.distress_total"));
        assertEquals("资料不足，无法汇总", unableDistress.notes().get("npi.distress_total"));

        // Case 4: Missing domain 12 -> both totals omitted with notes
        allAbsent.remove("npi.domain_12.present");
        var missing = scale.derive(allAbsent);
        assertFalse(derivedMap(missing, scale).containsKey("npi.patient_total"));
        assertFalse(derivedMap(missing, scale).containsKey("npi.distress_total"));
        assertEquals("资料不足，无法汇总", missing.notes().get("npi.patient_total"));
        assertEquals("资料不足，无法汇总", missing.notes().get("npi.distress_total"));
    }

    @Test
    void psqiCoversBoundariesCrossMidnightAndTimeAnomalies() {
        var scale = CATALOG.find("PSQI", "1");
        assertNotNull(scale);
        assertFalse(scale.professionalRatings());
        assertEquals(34, scale.fields().size());

        // Base valid PSQI: 23:00 -> 07:00 (8h in bed), q02=60, q05a=1, q04=6.8h (85% -> D=0, C=1)
        var values = basePsqi("23:00", "07:00", 60, new BigDecimal("6.8"));
        var d85 = scale.derive(values);
        var m85 = derivedMap(d85, scale);
        assertEquals(0, m85.get("psqi.component_a").asInt());
        assertEquals(1, m85.get("psqi.component_b").asInt()); // q02=60->2, q05a=1->0, sum=2 -> B=1
        assertEquals(1, m85.get("psqi.component_c").asInt()); // 6.8 in [6,7) -> C=1
        assertEquals(0, m85.get("psqi.component_d").asInt()); // 6.8/8 = 85% -> D=0
        assertEquals(0, m85.get("psqi.component_e").asInt());
        assertEquals(0, m85.get("psqi.component_f").asInt());
        assertEquals(0, m85.get("psqi.component_g").asInt());
        assertEquals(2, m85.get("psqi.total_score").asInt());
        assertTrue(d85.notes().isEmpty());

        // B boundary: q02=61, q05a=1 -> q02Score=3, sum=3 -> B=2; C boundary: q04=7 -> C=0
        values.put("psqi.q02", ans("psqi.q02", 61));
        values.put("psqi.q04", ans("psqi.q04", new BigDecimal("7")));
        var b2 = derivedMap(scale.derive(values), scale);
        assertEquals(2, b2.get("psqi.component_b").asInt());
        assertEquals(0, b2.get("psqi.component_c").asInt());
        assertEquals(0, b2.get("psqi.component_d").asInt());

        // D boundary: 6.0/8 = 75% -> D=1, C=1
        values.put("psqi.q04", ans("psqi.q04", new BigDecimal("6")));
        var d75 = derivedMap(scale.derive(values), scale);
        assertEquals(1, d75.get("psqi.component_c").asInt());
        assertEquals(1, d75.get("psqi.component_d").asInt());

        // D boundary: 5.2/8 = 65% -> D=2, C=2
        values.put("psqi.q04", ans("psqi.q04", new BigDecimal("5.2")));
        var d65 = derivedMap(scale.derive(values), scale);
        assertEquals(2, d65.get("psqi.component_c").asInt());
        assertEquals(2, d65.get("psqi.component_d").asInt());

        // D boundary: 5.0/8 = 62.5% -> D=3, C=2
        values.put("psqi.q04", ans("psqi.q04", new BigDecimal("5")));
        var dLow = derivedMap(scale.derive(values), scale);
        assertEquals(2, dLow.get("psqi.component_c").asInt());
        assertEquals(3, dLow.get("psqi.component_d").asInt());

        // Anomaly 1: sleep > time in bed (8.1h > 8h) -> D and total omitted, note = 时间数据异常
        values.put("psqi.q04", ans("psqi.q04", new BigDecimal("8.1")));
        var overBed = scale.derive(values);
        assertFalse(derivedMap(overBed, scale).containsKey("psqi.component_d"));
        assertFalse(derivedMap(overBed, scale).containsKey("psqi.total_score"));
        assertEquals("时间数据异常", overBed.notes().get("psqi.component_d"));
        assertEquals("时间数据异常", overBed.notes().get("psqi.total_score"));

        // Anomaly 2: wake == bed (23:00 == 23:00) -> D and total omitted, note = 时间数据异常
        values.put("psqi.q03", ans("psqi.q03", "23:00"));
        values.put("psqi.q04", ans("psqi.q04", new BigDecimal("6")));
        var zeroBed = scale.derive(values);
        assertFalse(derivedMap(zeroBed, scale).containsKey("psqi.component_d"));
        assertFalse(derivedMap(zeroBed, scale).containsKey("psqi.total_score"));
        assertEquals("时间数据异常", zeroBed.notes().get("psqi.component_d"));
    }

    private static Map<String, Entry> basePsqi(String bed, String wake, int latency, BigDecimal sleepHours) {
        var v = new LinkedHashMap<String, Entry>();
        v.put("psqi.q01", ans("psqi.q01", bed));
        v.put("psqi.q02", ans("psqi.q02", latency));
        v.put("psqi.q03", ans("psqi.q03", wake));
        v.put("psqi.q04", ans("psqi.q04", sleepHours));
        for (String s : new String[]{"a", "b", "c", "d", "e", "f", "g", "h", "i", "j"}) {
            v.put("psqi.q05" + s, ans("psqi.q05" + s, 1));
        }
        v.put("psqi.q06", ans("psqi.q06", 1));
        v.put("psqi.q07", ans("psqi.q07", 1));
        v.put("psqi.q08", ans("psqi.q08", 1));
        v.put("psqi.q09", ans("psqi.q09", 1));
        v.put("psqi.q10", ans("psqi.q10", 1));
        return v;
    }
}
