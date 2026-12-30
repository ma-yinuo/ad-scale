package org.adscale.records;

import java.util.Set;

import org.adscale.assessments.MmseAccess;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class SpeechAccessTest {
    @Test
    void transcriptionAllowsAssessingStaffAndReviewingDoctorsButNotReadOnlyOrFamily() {
        assertTrue(MmseService.canTranscribe(scope(MmseAccess.Role.STAFF,
                Set.of(MmseAccess.Action.READ_EVIDENCE, MmseAccess.Action.ASSESS_EVIDENCE))));
        assertTrue(MmseService.canTranscribe(scope(MmseAccess.Role.DOCTOR,
                Set.of(MmseAccess.Action.READ_EVIDENCE, MmseAccess.Action.REVIEW))));
        assertFalse(MmseService.canTranscribe(scope(MmseAccess.Role.STAFF,
                Set.of(MmseAccess.Action.READ_EVIDENCE))));
        assertFalse(MmseService.canTranscribe(scope(MmseAccess.Role.OTHER,
                Set.of(MmseAccess.Action.READ_EVIDENCE, MmseAccess.Action.ASSESS_EVIDENCE))));
    }

    private static MmseAccess.Scope scope(MmseAccess.Role role, Set<MmseAccess.Action> actions) {
        return new MmseAccess.Scope("H", "P", role, actions, Set.of(), Set.of(), Set.of());
    }
}
