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

    /** 只按绑定配置枚举实例。旧草稿的补练控制、跳题与派生分数沿用详情页规则。 */
    public List<State> applicable(String code, String version, String rule, String entries, boolean submitted) {
        var scale = catalog.find(code, version);
        if (scale == null || !scale.ruleVersion().equals(rule)) throw new Failure(409, "CONFIGURATION_UNAVAILABLE");
        // 多评定人和多轮试验的派生分数需要所有实例共同参与计算。
        var values = MmseService.draftValues(scale, List.of(json.readValue(entries, Entry[].class)));
        var effective = submitted ? values.values() : scale.withTotal(values);
        var states = new HashMap<String, String>();
        for (var entry : effective) {
            states.put(entry.key(), entry.answerState());
        }

        var result = new ArrayList<State>();
        for (var field : scale.fields()) {
            if (field.profileOnly() || !field.applicable(values)) continue;
            for (var occurrence : scale.occurrences(field)) {
                var key = Entry.key(field.fieldId(), occurrence);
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
