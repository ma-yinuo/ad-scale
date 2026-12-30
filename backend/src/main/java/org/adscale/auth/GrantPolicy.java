package org.adscale.auth;

import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import tools.jackson.databind.JsonNode;

/** T-003 角色上限和 T-012 首版家属白名单。新增字典字段不会自动获得权限。 */
final class GrantPolicy {
    // 与 T-018 的 MMSE v1 配置保持一致，派生总分只能读取。
    static final Set<String> MMSE_INPUTS = mmseInputs();
    static final String MMSE_TOTAL = "mmse.total_score";

    private static Set<String> mmseInputs() {
        var fields = new HashSet<String>();
        for (int i = 1; i <= 30; i++) {
            String prefix = String.format(Locale.ROOT, "mmse.item_%02d.", i);
            fields.add(prefix + "answer");
            fields.add(prefix + "score");
            if (i >= 11 && i <= 13) fields.add(prefix + "retries");
        }
        return Set.copyOf(fields);
    }

    private static final Map<String, Set<String>> ACTIONS = Map.of(
            "SYS_ADMIN", Set.of("GRANT"),
            "STAFF", Set.of("READ","EDIT","SUBMIT","ASSESS","QUERY","STAT","GRANT"),
            "DOCTOR", Set.of("READ","EDIT","SUBMIT","ASSESS","REVIEW","QUERY","STAT","EXPORT","GRANT"),
            "DATA_MANAGER", Set.of("READ","QUERY","STAT","IMPORT","EXPORT"),
            "FAMILY", Set.of("READ","EDIT"));

    private static final Map<String, Set<String>> FAMILY = Map.of(
            "MES", Set.of("conflict.video", "go_no_go.video", "motor.video"),
            "DEMOGRAPHICS", Set.of("a2","a4","a5","a6","a7","a7_other","a7_1","a8",
                    "a9_1","a9_2","a9_3","a9_4","a9_5"),
            "LIFESTYLE", Set.of("c1","c1_1","c1_2","c1_3","c1_4","c2","c2_1.beer","c2_1.liquor",
                    "c2_1.red_wine","c2_2","c2_3","c2_3_1","c3_1","c3_2","c3_2_1","c3_3",
                    "c3_3_1","c3_4","c3_4_1","c3_5","c3_5_1"));

    static boolean allows(String role, String action) {
        return ACTIONS.getOrDefault(role, Set.of()).contains(action);
    }

    static boolean valid(String role, Long patient, List<String> actions, List<String> scope) {
        if (actions.isEmpty() || actions.stream().anyMatch(a -> !allows(role, a))) return false;
        if (role.equals("FAMILY")) {
            return patient != null && actions.contains("READ") && scope != null && !scope.isEmpty()
                    && scope.stream().allMatch(item -> FAMILY.keySet().stream().anyMatch(code ->
                            matchesFamily(code, item, null)));
        }
        if (scope != null && scope.stream().anyMatch(MMSE_INPUTS::contains)) {
            // 单字段授权不能顺带授予整表提交、复核、建档等权限。
            return patient == null && (role.equals("STAFF") || role.equals("DOCTOR"))
                    && actions.contains("READ") && Set.of("READ","ASSESS").containsAll(actions)
                    && MMSE_INPUTS.containsAll(scope);
        }
        return patient == null && (scope == null || (!scope.isEmpty() && !role.equals("SYS_ADMIN")
                && scope.stream().allMatch(s -> s.matches("[A-Z][A-Za-z0-9_-]{0,63}"))));
    }

    private static boolean matchesFamily(String code, String item, String field) {
        var allowed = FAMILY.get(code);
        if (allowed == null) return false;
        String prefix = code.toLowerCase(java.util.Locale.ROOT) + ".";
        if (field != null && (!field.startsWith(prefix) || !allowed.contains(field.substring(prefix.length()))))
            return false;
        if ("MES".equals(code)) return item.equals(code);
        return item.equals(code) || item.equals(prefix + "*") || (item.startsWith(prefix)
                && allowed.contains(item.substring(prefix.length())) && (field == null || item.equals(field)));
    }

    static boolean includes(AccessGuard.Grant grant, String code, String field) {
        JsonNode scope = grant.scaleScope();
        boolean family = grant.role().equals("FAMILY");
        if (scope == null || scope.isNull()) return !family;
        if (!scope.isArray()) return false;
        for (var item : scope) {
            if (!item.isString()) continue;
            String key = item.asString();
            if (family ? matchesFamily(code, key, field) : code.equals(key)) return true;
            if (grant.medical() && "MMSE".equals(code) && MMSE_INPUTS.contains(key)
                    && (field == null || field.equals(key))) return true;
        }
        return false;
    }
}
