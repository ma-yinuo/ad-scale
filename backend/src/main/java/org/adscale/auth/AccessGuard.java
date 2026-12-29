package org.adscale.auth;

import java.security.Principal;
import java.util.Collection;
import java.util.EnumSet;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;
import org.adscale.assessments.MmseAccess.Action;
import org.adscale.assessments.MmseAccess.Role;
import org.adscale.assessments.MmseAccess.Scope;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Service
public class AccessGuard {
    public record Grant(String hospitalId, String patientId, String role, List<String> actions, JsonNode scaleScope) {
        public boolean medical() {
            return role.equals("DOCTOR") || role.equals("STAFF");
        }

        public boolean permits(String action) {
            return GrantPolicy.allows(role, action) && actions.contains(action);
        }

        boolean hospitalWide() {
            return patientId == null && scaleScope == null;
        }

        boolean permitsHospitalMedical(String action) {
            return medical() && hospitalWide() && permits("READ") && permits(action);
        }

        public boolean covers(String hospital, String patient, String action) {
            return hospitalId.equals(hospital) && (patientId == null || patientId.equals(patient))
                    && permits(action);
        }
    }

    public record Actor(String accountId, String displayName, List<Grant> grants) {
        public boolean admin() {
            return grants.stream().anyMatch(g -> g.role().equals("SYS_ADMIN") && g.permits("GRANT"));
        }

        public boolean medical(String hospital, String action) {
            return grants.stream().anyMatch(g -> g.hospitalId().equals(hospital) && g.permitsHospitalMedical(action));
        }

        public void requirePatientCreation(String hospital) {
            if (grants.stream().noneMatch(g -> g.medical() && g.hospitalId().equals(hospital)
                    && g.patientId() == null)) throw new Failure(404, "NOT_FOUND");
            if (!medical(hospital, "EDIT")) throw new Failure(403, "FORBIDDEN");
        }

        public boolean canReadMaskedId(String hospital, String patient) {
            return grants.stream().anyMatch(g -> (g.medical() || g.role().equals("DATA_MANAGER"))
                    && g.covers(hospital, patient, "READ"));
        }
    }

    private final IdentityMapper users;
    private final JsonMapper json;
    private final RecordScopeMapper records;

    AccessGuard(IdentityMapper users, JsonMapper json, RecordScopeMapper records) {
        this.users = users;
        this.json = json;
        this.records = records;
    }

    public Actor current(Principal principal) {
        if (!(principal instanceof Authentication auth) || !auth.isAuthenticated()
                || !(auth.getDetails() instanceof Long version))
            throw new Failure(401, "SESSION_EXPIRED");
        long id = Long.parseLong(principal.getName());
        String name = users.activeName(id, version);
        if (name == null) throw new Failure(401, "SESSION_EXPIRED");
        var grants = users.grants(id).stream().map(g -> new Grant(g.hospitalId(), g.patientId(), g.role(),
                List.of(json.readValue(g.actions(), String[].class)),
                g.scaleScope() == null ? null : json.readTree(g.scaleScope()))).toList();
        return new Actor(principal.getName(), name, grants);
    }

    /** 仅返回具有整院范围的授权，患者级权限不能扩大为整院查询权限。 */
    public Set<String> hospitalFilter(Actor actor, String action) {
        return actor.grants().stream().filter(g -> g.hospitalWide()
                && !g.role().equals("SYS_ADMIN") && g.permits(action))
                .map(Grant::hospitalId).collect(Collectors.toUnmodifiableSet());
    }

    public record ReportScope(List<Grant> grants) {
        public Set<Long> hospitals() {
            return grants.stream().map(g -> Long.valueOf(g.hospitalId())).collect(Collectors.toSet());
        }

        public boolean allows(String hospital, String patient, String scale, String field, boolean evidence) {
            return grants.stream().anyMatch(g -> g.covers(hospital, patient, "READ")
                    && (!evidence || g.medical()) && GrantPolicy.includes(g, scale, field));
        }
    }

    /** 查询和统计分别校验。READ 与所需操作必须来自同一条授权。 */
    public ReportScope reportScope(Actor actor, String action, String hospital, String patient, String scale) {
        if (patient != null) {
            String owner = requirePatient(actor, requirePatientKey(patient), "READ");
            if (hospital != null && !hospital.equals(owner)) throw new Failure(404, "NOT_FOUND");
            hospital = owner;
        }
        String target = hospital;
        var visible = actor.grants().stream().filter(g -> g.permits("READ")
                && (target == null || target.equals(g.hospitalId()))
                && (patient == null || g.patientId() == null || patient.equals(g.patientId()))
                && (scale == null || GrantPolicy.includes(g, scale, null))).toList();
        if (visible.isEmpty() && (target != null || scale != null)) throw new Failure(404, "NOT_FOUND");
        var grants = visible.stream().filter(g -> g.permits(action)).toList();
        if (grants.isEmpty()) throw new Failure(403, "FORBIDDEN");
        if (!records.available()) throw new Failure(409, "CONFIGURATION_UNAVAILABLE");
        return new ReportScope(grants);
    }

    // 与 T-018 的路径参数一致，不让 01、+1 等别名解析到同一个档案。
    static Long patientKey(String raw) {
        try {
            long key = Long.parseLong(raw);
            return key > 0 && Long.toString(key).equals(raw) ? key : null;
        } catch (NumberFormatException invalid) {
            return null;
        }
    }

    public static long requirePatientKey(String raw) {
        Long key = patientKey(raw);
        if (key == null) throw new Failure(404,"NOT_FOUND");
        return key;
    }

    public String requirePatient(Actor actor, long patientId, String action) {
        String hospital = users.patientHospital(patientId);
        String patient = Long.toString(patientId);
        if (hospital == null || actor.grants().stream().noneMatch(g -> g.covers(hospital, patient, "READ")))
            throw new Failure(404, "NOT_FOUND");
        if (action.equals("READ")) return hospital;
        if (action.equals("EDIT") || action.equals("GRANT")) {
            if (actor.medical(hospital, action)) return hospital;
        } else if (action.equals("QUERY") && actor.grants().stream().anyMatch(g ->
                g.covers(hospital, patient, "READ") && (g.role().equals("FAMILY") || g.permits("QUERY"))))
            return hospital;
        throw new Failure(403, "FORBIDDEN");
    }

    public Optional<Scope> ordinaryScaleScope(Authentication principal, String patientId,
                                             String scaleCode, Collection<String> fields) {
        Actor actor = current(principal);
        Long id = patientKey(patientId);
        var patient = id == null ? null : users.patientScope(id);
        if (patient == null) return Optional.empty();
        var actions = EnumSet.noneOf(Action.class);
        var readable = new HashSet<String>();
        var editable = new HashSet<String>();
        var assessable = new HashSet<String>();
        Role role = Role.OTHER;
        for (Grant grant : actor.grants()) {
            if (!grant.covers(patient.hospitalId(), patientId, "READ")
                    || !GrantPolicy.includes(grant, scaleCode, null)) continue;
            actions.add(Action.READ);
            for (String field : fields) {
                if (!GrantPolicy.includes(grant, scaleCode, field)) continue;
                readable.add(field);
                if (grant.permits("EDIT")) editable.add(field);
                if (grant.medical() && grant.permits("ASSESS")) assessable.add(field);
            }
            if (!grant.medical()) continue;
            if (grant.role().equals("DOCTOR")) role = Role.DOCTOR;
            else if (role == Role.OTHER) role = Role.STAFF;
            // 普通量表的医务授权按整表授予，读和施测须来自同一条授权。
            actions.add(Action.READ_EVIDENCE);
            if (grant.permits("ASSESS")) actions.add(Action.ASSESS_EVIDENCE);
            if (grant.permits("EDIT")) actions.add(Action.CREATE);
            if (grant.permits("SUBMIT")) actions.add(Action.SUBMIT);
            if (grant.permits("REVIEW")) actions.add(Action.REVIEW);
        }
        if (!actions.contains(Action.READ)) return Optional.empty();
        if (!editable.isEmpty()) actions.add(Action.EDIT);
        if (!assessable.isEmpty()) actions.add(Action.ASSESS);
        if (actor.medical(patient.hospitalId(), "READ")) actions.add(Action.READ_PROFILE);
        return Optional.of(new Scope(patient.hospitalCode(), patient.publicPatientId(), role,
                Set.copyOf(actions), Set.copyOf(readable), Set.copyOf(assessable), Set.copyOf(editable)));
    }

    public record AssessmentProfile(java.time.LocalDate birthDate, long revision, String gender, String caseSource) {}

    public Optional<AssessmentProfile> assessmentProfile(String patientId, Scope scope) {
        Long id = patientKey(patientId);
        if (id == null) return Optional.empty();
        var profile = users.patientProfile(id, scope.hospitalCode(), scope.publicPatientId());
        return profile == null ? Optional.empty()
                : Optional.of(new AssessmentProfile(profile.birthDate(), profile.revision(), profile.gender(), profile.caseSource()));
    }

    private boolean allows(Grant g, RecordScopeMapper.Row row, String action, String field) {
        return g.covers(row.hospitalId(), row.patientId(), "READ") && g.permits(action)
                && GrantPolicy.includes(g, row.scaleCode(), field);
    }

    public boolean canExport(Actor actor, RecordScopeMapper.Row row) {
        return actor.grants().stream().anyMatch(g -> allows(g, row, "EXPORT", null));
    }

    public boolean canRead(Actor actor, RecordScopeMapper.Row row) {
        return actor.grants().stream().anyMatch(g -> allows(g,row,"READ",null));
    }

    public boolean canReadField(Actor actor, RecordScopeMapper.Row row, String field) {
        return actor.grants().stream().anyMatch(g -> allows(g,row,"READ",field));
    }

    public RecordScopeMapper.Row requireRecord(Actor actor, String recordId, String action) {
        var row = records.find(recordId);
        if (row == null || !canRead(actor,row)) throw new Failure(404,"NOT_FOUND");
        if (actor.grants().stream().noneMatch(g -> allows(g,row,action,null)))
            throw new Failure(403,"FORBIDDEN");
        return row;
    }

    public enum FieldKind { ORDINARY, ASSESSMENT, DIAGNOSIS }
    public record Field(String fieldId, FieldKind kind) {}

    /** 字段类型由 BE1 根据绑定版本解析，不接收浏览器指定的角色或类型。 */
    public void requireFields(Actor actor, String recordId, Collection<Field> changes) {
        var row = requireRecord(actor, recordId, "READ");
        if (changes == null || changes.isEmpty()) throw new Failure(400,"INVALID_REQUEST");
        for (Field field : changes) {
            if (field == null || field.kind() == null || field.fieldId() == null || field.fieldId().isBlank())
                throw new Failure(400,"INVALID_REQUEST");
            if ("MMSE".equals(row.scaleCode()) && (field.kind() != FieldKind.ASSESSMENT
                    || !GrantPolicy.MMSE_INPUTS.contains(field.fieldId()))) throw new Failure(403,"FORBIDDEN");
            boolean authorized = actor.grants().stream().anyMatch(g ->
                    allows(g, row, field.kind() == FieldKind.ASSESSMENT ? "ASSESS" : "EDIT",
                            field.fieldId()) && switch (field.kind()) {
                        case ORDINARY -> true;
                        case ASSESSMENT -> g.medical();
                        case DIAGNOSIS -> g.role().equals("DOCTOR");
                    });
            if (!authorized) throw new Failure(403,"FORBIDDEN");
        }
    }

    public static class Failure extends RuntimeException {
        public final int status;
        public Failure(int status, String code) {
            super(code);
            this.status = status;
        }
    }
}
