package org.adscale.records;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import org.adscale.records.MmseFailure.FieldError;
import org.adscale.records.MmseFields.Entry;
import org.adscale.records.ScaleCatalog.Scale;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.JsonNodeFactory;

final class ScaleRules {
    private static final BigDecimal FIVE = BigDecimal.valueOf(5);
    private static final BigDecimal SIX = BigDecimal.valueOf(6);
    private static final BigDecimal SEVEN = BigDecimal.valueOf(7);
    private static final BigDecimal SIXTY_FIVE = BigDecimal.valueOf(65);
    private static final BigDecimal SEVENTY_FIVE = BigDecimal.valueOf(75);
    private static final BigDecimal EIGHTY_FIVE = BigDecimal.valueOf(85);
    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);
    private static final BigDecimal SECONDS_PER_HOUR = BigDecimal.valueOf(3600);
    private static final List<String> PSQI_E_SUFFIXES = List.of("b", "c", "d", "e", "f", "g", "h", "i", "j");

    record Derived(List<Entry> entries, Map<String, String> notes) {}

    static void validate(Scale scale, Map<String, Entry> values) {
        if ("HANDEDNESS".equals(scale.code())) {
            validateHandedness(values);
        }
    }

    static Derived derive(Scale scale, Map<String, Entry> values) {
        return switch (scale.code()) {
            case "ECOG" -> deriveEcog(values);
            case "HANDEDNESS" -> deriveHandedness(values);
            case "NPI" -> deriveNpi(values);
            case "PSQI" -> derivePsqi(values);
            case "ADAS-Cog" -> deriveAdas(values);
            case "CDR" -> deriveCdr(values);
            default -> new Derived(scale.defaultDerived(values), Map.of());
        };
    }

    private static void validateHandedness(Map<String, Entry> values) {
        var errors = new ArrayList<FieldError>();
        for (int i = 1; i <= 10; i++) {
            String prefix = String.format(Locale.ROOT, "handedness.item_%02d.", i);
            Entry left = answered(values, prefix + "left_score");
            Entry right = answered(values, prefix + "right_score");
            if (left != null && right != null && left.value().asInt() + right.value().asInt() != 2) {
                errors.add(new FieldError(prefix + "right_score", MmseFields.DEFAULT, null,
                        "同项目左右得分之和须为 2"));
            }
        }
        if (!errors.isEmpty()) {
            throw MmseFailure.validation(errors);
        }
    }

    private static Derived deriveEcog(Map<String, Entry> values) {
        var entries = new ArrayList<>(values.values());
        boolean allAnswered = true;
        int validCount = 0;
        int sum = 0;
        for (int i = 1; i <= 12; i++) {
            Entry entry = answered(values, String.format(Locale.ROOT, "ecog.item_%02d.answer", i));
            if (entry == null) {
                allAnswered = false;
                break;
            }
            String code = MmseFields.choiceCode(entry.value());
            if (!"NA".equals(code)) {
                validCount++;
                sum += Integer.parseInt(code);
            }
        }
        if (allAnswered) {
            entries.add(derived("ecog.valid_count", JsonNodeFactory.instance.numberNode(validCount)));
            if (validCount == 12) {
                entries.add(derived("ecog.score_sum", JsonNodeFactory.instance.numberNode(sum)));
                BigDecimal mean = BigDecimal.valueOf(sum).divide(BigDecimal.valueOf(12), 2, RoundingMode.HALF_UP);
                entries.add(derived("ecog.mean_score", JsonNodeFactory.instance.numberNode(mean)));
                entries.add(derived("ecog.total_score", JsonNodeFactory.instance.numberNode(sum)));
            }
        }
        return new Derived(entries, Map.of());
    }

    private static Derived deriveHandedness(Map<String, Entry> values) {
        var entries = new ArrayList<>(values.values());
        var notes = new LinkedHashMap<String, String>();
        int leftSum = 0;
        int rightSum = 0;
        int completePairs = 0;
        for (int i = 1; i <= 10; i++) {
            String prefix = String.format(Locale.ROOT, "handedness.item_%02d.", i);
            Entry left = answered(values, prefix + "left_score");
            Entry right = answered(values, prefix + "right_score");
            if (left != null && right != null && left.value().asInt() + right.value().asInt() == 2) {
                leftSum += left.value().asInt();
                rightSum += right.value().asInt();
                completePairs++;
            }
        }
        if (completePairs == 10) {
            int score = (rightSum - leftSum) * 5;
            entries.add(derived("handedness.laterality_score", JsonNodeFactory.instance.numberNode(score)));
            String category = score < -40 ? "左利手" : score > 40 ? "右利手" : "双利手";
            notes.put("handedness.laterality_score", category);
        } else {
            notes.put("handedness.laterality_score", "分项未完成");
        }
        return new Derived(entries, Map.copyOf(notes));
    }

    private static Derived deriveNpi(Map<String, Entry> values) {
        var entries = new ArrayList<>(values.values());
        var notes = new LinkedHashMap<String, String>();
        int patientTotal = 0;
        boolean patientComplete = true;
        int distressTotal = 0;
        boolean distressComplete = true;
        for (int i = 1; i <= 12; i++) {
            String prefix = String.format(Locale.ROOT, "npi.domain_%02d.", i);
            Entry present = answered(values, prefix + "present");
            if (present == null) {
                patientComplete = false;
                distressComplete = false;
                continue;
            }
            if (present.value().asInt() == 0) {
                continue;
            }
            Entry frequency = answered(values, prefix + "frequency");
            Entry severity = answered(values, prefix + "severity");
            if (frequency != null && severity != null) {
                int domainScore = frequency.value().asInt() * severity.value().asInt();
                entries.add(derived(prefix + "patient_score", JsonNodeFactory.instance.numberNode(domainScore)));
                patientTotal += domainScore;
            } else {
                patientComplete = false;
            }
            Entry distress = answered(values, prefix + "distress_rating");
            if (distress != null) {
                distressTotal += distress.value().asInt();
            } else {
                distressComplete = false;
            }
        }
        if (patientComplete) {
            entries.add(derived("npi.patient_total", JsonNodeFactory.instance.numberNode(patientTotal)));
        } else {
            notes.put("npi.patient_total", "资料不足，无法汇总");
        }
        if (distressComplete) {
            entries.add(derived("npi.distress_total", JsonNodeFactory.instance.numberNode(distressTotal)));
        } else {
            notes.put("npi.distress_total", "资料不足，无法汇总");
        }
        return new Derived(entries, Map.copyOf(notes));
    }

    private static Derived derivePsqi(Map<String, Entry> values) {
        var entries = new ArrayList<>(values.values());
        var notes = new LinkedHashMap<String, String>();
        Integer a = null;
        Integer b = null;
        Integer c = null;
        Integer d = null;
        Integer e = null;
        Integer f = null;
        Integer g = null;

        Entry q06 = answered(values, "psqi.q06");
        if (q06 != null) {
            a = q06.value().asInt() - 1;
            entries.add(derived("psqi.component_a", JsonNodeFactory.instance.numberNode(a)));
        }

        Entry q02 = answered(values, "psqi.q02");
        Entry q05a = answered(values, "psqi.q05a");
        if (q02 != null && q05a != null) {
            int minutes = q02.value().asInt();
            int q2Score = minutes <= 15 ? 0 : minutes <= 30 ? 1 : minutes <= 60 ? 2 : 3;
            b = bandZeroToSix(q2Score + (q05a.value().asInt() - 1));
            entries.add(derived("psqi.component_b", JsonNodeFactory.instance.numberNode(b)));
        }

        Entry q04 = answered(values, "psqi.q04");
        if (q04 != null) {
            BigDecimal hours = q04.value().decimalValue();
            c = hours.compareTo(SEVEN) >= 0 ? 0
                    : hours.compareTo(SIX) >= 0 ? 1
                    : hours.compareTo(FIVE) >= 0 ? 2 : 3;
            entries.add(derived("psqi.component_c", JsonNodeFactory.instance.numberNode(c)));
        }

        Entry q01 = answered(values, "psqi.q01");
        Entry q03 = answered(values, "psqi.q03");
        if (q01 != null && q03 != null && q04 != null) {
            long bedSeconds = LocalTime.parse(q03.value().asString()).toSecondOfDay()
                    - LocalTime.parse(q01.value().asString()).toSecondOfDay();
            if (bedSeconds == 0) {
                notes.put("psqi.component_d", "时间数据异常");
                notes.put("psqi.total_score", "时间数据异常");
            } else {
                if (bedSeconds < 0) {
                    bedSeconds += 86400;
                }
                BigDecimal sleepSeconds = q04.value().decimalValue().multiply(SECONDS_PER_HOUR);
                BigDecimal bedSecBd = BigDecimal.valueOf(bedSeconds);
                if (sleepSeconds.compareTo(bedSecBd) > 0) {
                    notes.put("psqi.component_d", "时间数据异常");
                    notes.put("psqi.total_score", "时间数据异常");
                } else {
                    BigDecimal pctScaled = sleepSeconds.multiply(HUNDRED);
                    d = pctScaled.compareTo(bedSecBd.multiply(EIGHTY_FIVE)) >= 0 ? 0
                            : pctScaled.compareTo(bedSecBd.multiply(SEVENTY_FIVE)) >= 0 ? 1
                            : pctScaled.compareTo(bedSecBd.multiply(SIXTY_FIVE)) >= 0 ? 2 : 3;
                    entries.add(derived("psqi.component_d", JsonNodeFactory.instance.numberNode(d)));
                }
            }
        }

        boolean eComplete = true;
        int sumE = 0;
        for (String suffix : PSQI_E_SUFFIXES) {
            Entry item = answered(values, "psqi.q05" + suffix);
            if (item == null) {
                eComplete = false;
                break;
            }
            sumE += item.value().asInt() - 1;
        }
        if (eComplete) {
            e = sumE == 0 ? 0 : sumE <= 9 ? 1 : sumE <= 18 ? 2 : 3;
            entries.add(derived("psqi.component_e", JsonNodeFactory.instance.numberNode(e)));
        }

        Entry q07 = answered(values, "psqi.q07");
        if (q07 != null) {
            f = q07.value().asInt() - 1;
            entries.add(derived("psqi.component_f", JsonNodeFactory.instance.numberNode(f)));
        }

        Entry q08 = answered(values, "psqi.q08");
        Entry q09 = answered(values, "psqi.q09");
        if (q08 != null && q09 != null) {
            g = bandZeroToSix((q08.value().asInt() - 1) + (q09.value().asInt() - 1));
            entries.add(derived("psqi.component_g", JsonNodeFactory.instance.numberNode(g)));
        }

        if (a != null && b != null && c != null && d != null && e != null && f != null && g != null) {
            entries.add(derived("psqi.total_score", JsonNodeFactory.instance.numberNode(a + b + c + d + e + f + g)));
        }
        return new Derived(entries, Map.copyOf(notes));
    }

    private static final BigDecimal THREE = BigDecimal.valueOf(3);

    private static Derived deriveAdas(Map<String, Entry> values) {
        var entries = new ArrayList<>(values.values());
        BigDecimal q1Ref = trialErrorMean(values, "adas.word_recall.trial_errors");
        if (q1Ref != null) {
            entries.add(derived("adas.word_recall.reference_mean", numberNode(q1Ref.setScale(2, RoundingMode.HALF_UP))));
        }
        BigDecimal q7Ref = trialErrorMean(values, "adas.word_recognition.trial_errors");
        if (q7Ref != null) {
            entries.add(derived("adas.word_recognition.reference_mean", numberNode(q7Ref.setScale(2, RoundingMode.HALF_UP))));
        }

        List<String> otherItems = List.of(
                "adas.naming", "adas.commands", "adas.construction",
                "adas.ideational", "adas.orientation", "adas.recall_instructions",
                "adas.spoken_language", "adas.word_finding", "adas.comprehension", "adas.attention");
        BigDecimal otherSum = BigDecimal.ZERO;
        boolean othersComplete = true;
        for (String id : otherItems) {
            Entry e = answered(values, id);
            if (e == null) {
                othersComplete = false;
                break;
            }
            otherSum = otherSum.add(e.value().decimalValue());
        }
        if (othersComplete) {
            Entry q1 = answered(values, "adas.word_recall");
            Entry q7 = answered(values, "adas.word_recognition");
            if (q1 != null && q7 != null) {
                BigDecimal total = otherSum.add(q1.value().decimalValue()).add(q7.value().decimalValue());
                entries.add(derived("adas.total", numberNode(total.setScale(2, RoundingMode.HALF_UP))));
            }
            if (q1Ref != null && q7Ref != null) {
                BigDecimal refTotal = otherSum.add(q1Ref).add(q7Ref);
                entries.add(derived("adas.reference_total", numberNode(refTotal.setScale(2, RoundingMode.HALF_UP))));
            }
        }
        return new Derived(entries, Map.of());
    }

    private static BigDecimal trialErrorMean(Map<String, Entry> values, String fieldId) {
        BigDecimal sum = BigDecimal.ZERO;
        for (int t = 1; t <= 3; t++) {
            Entry e = values.get(MmseFields.Entry.key(fieldId, "trial-" + t));
            if (e == null || !"ANSWERED".equals(e.answerState()) || e.value() == null) {
                return null;
            }
            sum = sum.add(e.value().decimalValue());
        }
        return sum.divide(THREE, 10, RoundingMode.HALF_UP);
    }

    private static JsonNode numberNode(BigDecimal value) {
        BigDecimal stripped = value.stripTrailingZeros();
        return stripped.scale() <= 0
                ? JsonNodeFactory.instance.numberNode(stripped.intValueExact())
                : JsonNodeFactory.instance.numberNode(stripped);
    }

    private static Derived deriveCdr(Map<String, Entry> values) {
        var entries = new ArrayList<>(values.values());
        List<String> domains = List.of(
                "cdr.domain.memory", "cdr.domain.orientation", "cdr.domain.judgment",
                "cdr.domain.social", "cdr.domain.home_hobby", "cdr.domain.selfcare");
        BigDecimal sb = BigDecimal.ZERO;
        for (String id : domains) {
            Entry e = answered(values, id);
            if (e == null) {
                return new Derived(entries, Map.of());
            }
            sb = sb.add(new BigDecimal(MmseFields.choiceCode(e.value())));
        }
        BigDecimal stripped = sb.stripTrailingZeros();
        JsonNode node = stripped.scale() <= 0
                ? JsonNodeFactory.instance.numberNode(stripped.intValueExact())
                : JsonNodeFactory.instance.numberNode(stripped);
        entries.add(derived("cdr.sb", node));
        return new Derived(entries, Map.of());
    }

    private static int bandZeroToSix(int sum) {
        return sum == 0 ? 0 : sum <= 2 ? 1 : sum <= 4 ? 2 : 3;
    }

    private static Entry answered(Map<String, Entry> values, String fieldId) {
        Entry entry = values.get(fieldId);
        return entry != null && "ANSWERED".equals(entry.answerState()) && entry.value() != null ? entry : null;
    }

    private static Entry derived(String fieldId, JsonNode value) {
        return new Entry(fieldId, MmseFields.DEFAULT, "ANSWERED", value);
    }

    private ScaleRules() {}
}
