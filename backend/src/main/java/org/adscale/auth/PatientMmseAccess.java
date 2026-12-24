package org.adscale.auth;

import java.util.EnumSet;
import java.util.HashSet;
import java.util.Optional;
import java.util.Set;

import org.adscale.assessments.MmseAccess;
import org.springframework.context.annotation.Fallback;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;

/** T-018 的测试上下文有自己的测试授权。正常打包仅有本实现。 */
@Service
@Fallback
final class PatientMmseAccess implements MmseAccess {
    private final AccessGuard guard;
    private final IdentityMapper users;

    PatientMmseAccess(AccessGuard guard, IdentityMapper users) {
        this.guard = guard;
        this.users = users;
    }

    @Override
    public Optional<Scope> lookup(Authentication account, String patientId) {
        var actor = guard.current(account);
        Long id = AccessGuard.patientKey(patientId);
        if (id == null) return Optional.empty();
        var patient = users.patientScope(id);
        if (patient == null) return Optional.empty();

        var actions = EnumSet.noneOf(Action.class);
        var readable = new HashSet<String>();
        var assessable = new HashSet<String>();
        Role role = Role.OTHER;
        for (var g : actor.grants()) {
            if (!g.covers(patient.hospitalId(), patientId, "READ")
                    || !GrantPolicy.includes(g, "MMSE", null)) continue;
            actions.add(Action.READ);
            for (String field : GrantPolicy.MMSE_INPUTS) {
                if (!GrantPolicy.includes(g, "MMSE", field)) continue;
                readable.add(field);
                if (g.medical() && g.permits("ASSESS")) assessable.add(field);
            }
            // 判断整表范围时只看本条授权，不能把另一条 READ 扩展成全表 ASSESS。
            boolean wholeScale = GrantPolicy.includes(g, "MMSE", GrantPolicy.MMSE_TOTAL);
            if (wholeScale) readable.add(GrantPolicy.MMSE_TOTAL);
            if (!g.medical()) continue;
            if (g.role().equals("DOCTOR")) role = Role.DOCTOR;
            else if (role == Role.OTHER) role = Role.STAFF;
            if (!wholeScale) continue;
            actions.add(Action.READ_EVIDENCE);
            if (g.permits("ASSESS")) actions.add(Action.ASSESS_EVIDENCE);
            // T-003 没有独立 CREATE 动作，按同院、同量表的医务 EDIT 判断。
            if (g.permits("EDIT")) actions.add(Action.CREATE);
            if (g.permits("SUBMIT")) actions.add(Action.SUBMIT);
            if (g.permits("REVIEW")) actions.add(Action.REVIEW);
        }
        if (!actions.contains(Action.READ)) return Optional.empty();
        if (actor.medical(patient.hospitalId(), "READ")) actions.add(Action.READ_PROFILE);
        if (!assessable.isEmpty()) actions.add(Action.ASSESS);
        return Optional.of(new Scope(patient.hospitalCode(), patient.publicPatientId(), role,
                Set.copyOf(actions), Set.copyOf(readable), Set.copyOf(assessable)));
    }
}
