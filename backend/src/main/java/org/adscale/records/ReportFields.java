package org.adscale.records;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import org.adscale.auth.AccessGuard.Failure;
import org.adscale.records.MmseFields.Entry;
import org.springframework.stereotype.Service;
import tools.jackson.databind.json.JsonMapper;

@Service
public class ReportFields {
    private final ScaleCatalog catalog;
    private final JsonMapper json;

    ReportFields(ScaleCatalog catalog, JsonMapper json) {
        this.catalog = catalog;
        this.json = json;
    }

    public record State(String fieldId, String permissionFieldId, boolean evidence, String answerState) {}
    private record Instance(String fieldId, String occurrenceKey) {}

    /** 只按绑定配置枚举实例。旧草稿的补练控制、跳题与派生分数沿用详情页规则。 */
    public List<State> applicable(String code, String version, String rule, String entries, boolean submitted) {
        var scale = catalog.find(code, version);
        if (scale == null || !scale.ruleVersion().equals(rule)) throw new Failure(409, "CONFIGURATION_UNAVAILABLE");
        var defaults = new ArrayList<Entry>();
        var states = new HashMap<Instance, String>();
        for (var entry : json.readValue(entries, Entry[].class)) {
            if (MmseFields.DEFAULT.equals(entry.occurrenceKey())) defaults.add(entry);
            else states.put(new Instance(entry.fieldId(), entry.occurrenceKey()), entry.answerState());
        }
        var values = MmseService.draftValues(scale, defaults);
        var effective = submitted ? values.values() : scale.withTotal(values);
        for (var entry : effective) {
            states.put(new Instance(entry.fieldId(), entry.occurrenceKey()), entry.answerState());
        }

        var result = new ArrayList<State>();
        for (var field : scale.fields()) {
            if (!field.applicable(values)) continue;
            for (var occurrence : scale.occurrences(field)) {
                var key = new Instance(field.fieldId(), occurrence);
                String state = states.getOrDefault(key, "UNANSWERED");
                if (!"NOT_APPLICABLE".equals(state)) {
                    result.add(new State(field.fieldId(), field.permissionFieldId(),
                            field.type() == MmseFields.Type.ATTACHMENT, state));
                }
            }
        }
        return result;
    }
}
