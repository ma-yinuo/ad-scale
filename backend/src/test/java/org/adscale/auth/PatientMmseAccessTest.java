package org.adscale.auth;

import java.util.List;
import org.adscale.assessments.MmseAccess.Action;
import org.junit.jupiter.api.Test;
import org.springframework.security.core.Authentication;
import tools.jackson.databind.json.JsonMapper;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class PatientMmseAccessTest {
    private final AccessGuard guard = mock(AccessGuard.class);
    private final IdentityMapper users = mock(IdentityMapper.class);
    private final Authentication session = mock(Authentication.class);
    private final PatientMmseAccess access = new PatientMmseAccess(guard, users);

    private void grants(AccessGuard.Grant... grants) {
        when(guard.current(session)).thenReturn(new AccessGuard.Actor("1", "Demo", List.of(grants)));
        when(users.patientScope(7)).thenReturn(new IdentityMapper.PatientScope("1", "HA", "anonymous"));
    }

    @Test
    void fieldGrantDoesNotExpandWhenAnotherGrantReadsTheWholeScale() {
        String first = "mmse.item_01.score";
        var narrow = new AccessGuard.Grant("1",null,"STAFF",List.of("READ","ASSESS"),
                new JsonMapper().valueToTree(List.of(first)));
        assertTrue(GrantPolicy.valid("STAFF",null,narrow.actions(),List.of(first)));
        assertFalse(GrantPolicy.valid("STAFF",null,narrow.actions(),List.of("mmse.total_score")));
        assertFalse(GrantPolicy.valid("STAFF",null,List.of("READ","SUBMIT"),List.of(first)));
        grants(narrow);
        var one = access.lookup(session,"7").orElseThrow();
        assertEquals(java.util.Set.of(first),one.readableFields());
        assertTrue(one.canAssess(first));
        grants(narrow, new AccessGuard.Grant("1",null,"STAFF",List.of("READ"),null));
        var mixed = access.lookup(session,"7").orElseThrow();
        assertEquals(64,mixed.readableFields().size());
        assertEquals(java.util.Set.of(first),mixed.assessableFields());
        assertFalse(mixed.canAssess("mmse.item_01.answer"));
        assertFalse(mixed.canAssess("mmse.item_02.score"));
    }

    @Test
    void scopesCannotCombineUnrelatedHospitalsScalesOrActions() {
        grants(new AccessGuard.Grant("1",null,"STAFF",List.of("READ","EDIT"),null),
                new AccessGuard.Grant("1",null,"DOCTOR",List.of("REVIEW"),null),
                new AccessGuard.Grant("2",null,"DOCTOR",List.of("READ","REVIEW"),null),
                new AccessGuard.Grant("1",null,"STAFF",List.of("READ","ASSESS"),
                        new JsonMapper().valueToTree(List.of("FAQ"))));
        var scope = access.lookup(session,"7").orElseThrow();
        assertEquals("HA", scope.hospitalCode());
        assertEquals("anonymous", scope.publicPatientId());
        assertTrue(scope.allows(Action.CREATE));
        assertFalse(scope.allows(Action.REVIEW));
        assertFalse(scope.canAssess("mmse.item_01.score"));
        assertTrue(access.lookup(session,"07").isEmpty());
        assertTrue(access.lookup(session,"other").isEmpty());
    }

    @Test
    void scaleScopedDoctorCanOperateOnlyThatScale() {
        var scoped = new AccessGuard.Grant("1",null,"DOCTOR",
                List.of("READ","EDIT","ASSESS","SUBMIT","REVIEW","GRANT"),
                new JsonMapper().valueToTree(List.of("MMSE")));
        grants(scoped);
        var scope = access.lookup(session,"7").orElseThrow();
        assertEquals(64,scope.readableFields().size());
        assertTrue(scope.allows(Action.CREATE));
        assertTrue(scope.allows(Action.SUBMIT));
        assertTrue(scope.allows(Action.REVIEW));
        assertTrue(scope.canAssess("mmse.item_01.score"));
        var actor = new AccessGuard.Actor("1","Demo",List.of(scoped));
        assertEquals(403,assertThrows(AccessGuard.Failure.class,() ->
                actor.requirePatientCreation("1")).status);
        assertFalse(actor.medical("1","EDIT"));
        assertFalse(actor.medical("1","GRANT"));
    }

    @Test
    void assessDoesNotGrantCreateReviewOrDerivedWrites() {
        grants(new AccessGuard.Grant("1",null,"DOCTOR",List.of("READ","ASSESS"),null));
        var scope = access.lookup(session,"7").orElseThrow();
        assertFalse(scope.allows(Action.CREATE));
        assertFalse(scope.allows(Action.REVIEW));
        assertTrue(scope.canAssess("mmse.item_01.score"));
        assertTrue(scope.canAssess("mmse.item_11.retries"));
        assertFalse(scope.canAssess("mmse.total_score"));
        assertFalse(scope.canAssess("mmse.item_31.score"));
        grants();
        assertTrue(access.lookup(session,"7").isEmpty());
    }
}
