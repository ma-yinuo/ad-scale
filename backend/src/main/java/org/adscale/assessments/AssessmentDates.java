package org.adscale.assessments;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;

public final class AssessmentDates {
    private static final ZoneId REPORT_ZONE = ZoneId.of("Asia/Shanghai");

    public static LocalDate reportingDate(Instant assessedAt) {
        return assessedAt.atZone(REPORT_ZONE).toLocalDate();
    }

    private AssessmentDates() {}
}
