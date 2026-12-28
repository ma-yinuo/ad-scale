package org.adscale.auth;

import java.util.List;
import java.util.Set;
import org.adscale.assessments.MmseAccess.Action;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import tools.jackson.databind.json.JsonMapper;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class AccessGuardTest {
    @Test
    void creationAndMaskedIdUseOnlyTheTargetHospitalsGrants() {
        var actor = new AccessGuard.Actor("4","mixed",List.of(
                new AccessGuard.Grant("1",null,"DATA_MANAGER",List.of("READ"),null),
                new AccessGuard.Grant("2","9","FAMILY",List.of("READ","EDIT"),null),
                new AccessGuard.Grant("3",null,"STAFF",List.of("READ"),null),
                new AccessGuard.Grant("4",null,"DOCTOR",List.of("READ","EDIT"),null)));
        assertTrue(actor.canReadMaskedId("1","5"));
        assertFalse(actor.canReadMaskedId("2","9"));
        assertEquals(404,assertThrows(AccessGuard.Failure.class,() -> actor.requirePatientCreation("1")).status);
        assertEquals(404,assertThrows(AccessGuard.Failure.class,() -> actor.requirePatientCreation("5")).status);
        assertEquals(403,assertThrows(AccessGuard.Failure.class,() -> actor.requirePatientCreation("3")).status);
        actor.requirePatientCreation("4");
    }

    private final JsonMapper json = new JsonMapper();
    private final IdentityMapper users = mock(IdentityMapper.class);
    private final RecordScopeMapper db = mock(RecordScopeMapper.class);
    private final AccessGuard guard = new AccessGuard(users,json,db);

    private AccessGuard.Grant family(String patient, String field, String... actions) {
        return new AccessGuard.Grant("1",patient,"FAMILY",List.of(actions),json.valueToTree(List.of(field)));
    }

    private void record(String code) {
        when(db.find("rec-9")).thenReturn(new RecordScopeMapper.Row("1","2","3","1970-01-01T00:00Z","rec-9",code,"DRAFT","LOCAL","1","test",0,null));
    }

    private void edit(AccessGuard.Actor actor, String field, AccessGuard.FieldKind kind) {
        guard.requireFields(actor,"rec-9",List.of(new AccessGuard.Field(field,kind)));
    }

    @Test
    void familyScopeCannotBeCombinedAcrossPatientsOrExpandedToHospital() {
        record("DEMOGRAPHICS");
        var actor = new AccessGuard.Actor("4","family",List.of(
                family("2","demographics.a2","READ","EDIT"),
                family("2","demographics.a4","READ"),
                family("3","demographics.*","READ","EDIT")));
        assertEquals(Set.of(),guard.hospitalFilter(actor,"READ"));
        edit(actor,"demographics.a2",AccessGuard.FieldKind.ORDINARY);
        assertEquals(403,assertThrows(AccessGuard.Failure.class,() ->
                edit(actor,"demographics.a4",AccessGuard.FieldKind.ORDINARY)).status);
        assertFalse(guard.canReadField(actor,db.find("rec-9"),"demographics.a6"));
        assertEquals(403,assertThrows(AccessGuard.Failure.class,() -> guard.requireRecord(actor,"rec-9","SUBMIT")).status);
        record("MMSE");
        assertEquals(404,assertThrows(AccessGuard.Failure.class,() -> guard.requireRecord(actor,"rec-9","READ")).status);
    }

    @Test
    void wildcardStillUsesFrozenWhitelist() {
        record("DEMOGRAPHICS");
        var actor = new AccessGuard.Actor("4","family",List.of(family("2","DEMOGRAPHICS","READ","EDIT")));
        edit(actor,"demographics.a7_other",AccessGuard.FieldKind.ORDINARY);
        assertFalse(guard.canReadField(actor,db.find("rec-9"),"demographics.phone_1"));
        assertFalse(guard.canReadField(actor,db.find("rec-9"),"demographics.future"));
        assertFalse(GrantPolicy.valid("FAMILY",2L,List.of("READ","SUBMIT"),List.of("LIFESTYLE")));
    }

    @Test
    void clinicalActionsRequireRoleAndActionOnSameGrant() {
        record("MMSE");
        var staff = new AccessGuard.Actor("5","staff",List.of(
                new AccessGuard.Grant("1",null,"STAFF",List.of("READ","EDIT","REVIEW"),null),
                new AccessGuard.Grant("2",null,"DOCTOR",List.of("READ","EDIT","ASSESS"),null)));
        assertEquals(403,assertThrows(AccessGuard.Failure.class,() ->
                edit(staff,"mmse.item_01.score",AccessGuard.FieldKind.ASSESSMENT)).status);
        assertThrows(AccessGuard.Failure.class,() -> guard.requireRecord(staff,"rec-9","REVIEW"));
        var doctor = new AccessGuard.Actor("6","doctor",List.of(
                new AccessGuard.Grant("1",null,"DOCTOR",List.of("READ","EDIT","ASSESS","REVIEW"),null)));
        edit(doctor,"mmse.item_01.score",AccessGuard.FieldKind.ASSESSMENT);
        guard.requireRecord(doctor,"rec-9","REVIEW");
    }

    @Test
    void assessmentAndOrdinaryEditsAreIndependent() {
        record("MMSE");
        var assessor = new AccessGuard.Actor("6","doctor",List.of(
                new AccessGuard.Grant("1",null,"DOCTOR",List.of("READ","ASSESS"),null)));
        edit(assessor,"mmse.item_01.score",AccessGuard.FieldKind.ASSESSMENT);
        assertEquals(403,assertThrows(AccessGuard.Failure.class,() ->
                edit(assessor,"ordinary",AccessGuard.FieldKind.ORDINARY)).status);
        assertEquals(403,assertThrows(AccessGuard.Failure.class,() ->
                edit(assessor,"diagnosis",AccessGuard.FieldKind.DIAGNOSIS)).status);
    }

    @Test
    void attachmentsRequireMedicalAccessToTheSameScaleAndHospital() {
        var actor = UsernamePasswordAuthenticationToken.authenticated("7", null, List.of());
        actor.setDetails(1L);
        when(users.activeName(7L, 1L)).thenReturn("staff");
        when(users.patientScope(9L)).thenReturn(new IdentityMapper.PatientScope("1", "A", "p9"));
        when(users.grants(7L)).thenReturn(List.of(
                new IdentityMapper.Grant("1", null, "STAFF", "[\"READ\",\"EDIT\"]", "[\"FAQ\"]"),
                new IdentityMapper.Grant("2", null, "STAFF", "[\"READ\",\"ASSESS\"]", null),
                new IdentityMapper.Grant("1", null, "DOCTOR", "[\"READ\",\"ASSESS\"]", "[\"BNT\"]"),
                new IdentityMapper.Grant("1", null, "DATA_MANAGER", "[\"READ\"]", null)));
        var reader = guard.ordinaryScaleScope(actor, "9", "FAQ", List.of()).orElseThrow();
        assertTrue(reader.allows(Action.READ_EVIDENCE));
        assertFalse(reader.allows(Action.ASSESS_EVIDENCE));
        var assessor = guard.ordinaryScaleScope(actor, "9", "BNT", List.of()).orElseThrow();
        assertTrue(assessor.allows(Action.ASSESS_EVIDENCE));
        assertFalse(assessor.allows(Action.EDIT));
        var manager = guard.ordinaryScaleScope(actor, "9", "OTHER", List.of()).orElseThrow();
        assertFalse(manager.allows(Action.READ_EVIDENCE));
    }

    @Test
    void wholeHospitalMedicalActionsRequireOneUnscopedGrant() {
        when(users.patientHospital(9L)).thenReturn("1");
        var limited = new AccessGuard.Actor("4","limited",List.of(
                new AccessGuard.Grant("1",null,"STAFF",List.of("READ","EDIT","GRANT"),
                        json.valueToTree(List.of("MMSE")))));
        assertEquals(403,assertThrows(AccessGuard.Failure.class,() ->
                limited.requirePatientCreation("1")).status);
        assertEquals("1",guard.requirePatient(limited,9,"READ"));
        assertEquals(403,assertThrows(AccessGuard.Failure.class,() ->
                guard.requirePatient(limited,9,"EDIT")).status);
        assertEquals(403,assertThrows(AccessGuard.Failure.class,() ->
                guard.requirePatient(limited,9,"GRANT")).status);

        var mixed = new AccessGuard.Actor("5","mixed",List.of(
                new AccessGuard.Grant("1",null,"STAFF",List.of("READ"),null),
                new AccessGuard.Grant("1",null,"STAFF",List.of("READ","EDIT","GRANT"),
                        json.valueToTree(List.of("MMSE")))));
        assertEquals(403,assertThrows(AccessGuard.Failure.class,() ->
                mixed.requirePatientCreation("1")).status);
        assertEquals(403,assertThrows(AccessGuard.Failure.class,() ->
                guard.requirePatient(mixed,9,"EDIT")).status);

        var doctor = new AccessGuard.Actor("6","doctor",List.of(
                new AccessGuard.Grant("1",null,"DOCTOR",List.of("READ","EDIT","GRANT"),null)));
        doctor.requirePatientCreation("1");
        assertEquals("1",guard.requirePatient(doctor,9,"EDIT"));
        assertEquals("1",guard.requirePatient(doctor,9,"GRANT"));
    }
}
