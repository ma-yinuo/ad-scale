package org.adscale.assessments;

import java.util.Optional;
import java.util.Set;

import org.springframework.security.core.Authentication;

/** Adapter supplied by the patient and authorization service. Scope is evaluated on each request. */
public interface MmseAccess {
    Optional<Scope> lookup(Authentication account, String patientId);

    enum Action { READ, CREATE, ASSESS, SUBMIT, REVIEW }
    enum Role { STAFF, DOCTOR, OTHER }

    record Scope(String hospitalCode, String publicPatientId, Role role, Set<Action> actions,
                 Set<String> readableFields, Set<String> assessableFields) {
        public boolean allows(Action action) {
            if (!actions.contains(action)) {
                return false;
            }
            return switch (action) {
                case READ -> true;
                case REVIEW -> role == Role.DOCTOR;
                case CREATE, ASSESS, SUBMIT -> role == Role.STAFF || role == Role.DOCTOR;
            };
        }

        public boolean canAssess(String fieldId) {
            return allows(Action.ASSESS) && readableFields.contains(fieldId) && assessableFields.contains(fieldId);
        }
    }
}
