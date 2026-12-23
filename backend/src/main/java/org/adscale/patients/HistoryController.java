package org.adscale.patients;

import java.security.Principal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.*;
import org.adscale.auth.AccessGuard;
import org.adscale.auth.AccessGuard.Failure;
import org.adscale.auth.RecordScopeMapper;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
public class HistoryController {
    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    private final AccessGuard guard;
    private final RecordScopeMapper records;

    HistoryController(AccessGuard guard, RecordScopeMapper records) {
        this.guard = guard;
        this.records = records;
    }

    record Entry(String recordId, String scaleCode, String status, String origin,
                 String scaleVersion, String ruleVersion, long revision, String latestSubmissionId) {}
    record Assessment(String assessmentId, Instant assessedAt, List<Entry> records, Map<String,Integer> statusCounts) {}

    @GetMapping("/api/patients/{patientId}/assessments")
    @Transactional(readOnly=true)
    public Map<String,Object> history(Principal principal, @PathVariable("patientId") String rawPatientId,
            @RequestParam(required=false) LocalDate from, @RequestParam(required=false) LocalDate to,
            @RequestParam(required=false) String scaleCode, @RequestParam(required=false) String status,
            @RequestParam(defaultValue="1") int page, @RequestParam(defaultValue="20") int size) {
        var actor = guard.current(principal);
        long patientId = AccessGuard.requirePatientKey(rawPatientId);
        String hospital = guard.requirePatient(actor,patientId,"READ");
        if (page < 1 || size < 1 || size > 100 || (from != null && to != null && from.isAfter(to)))
            throw new Failure(400,"INVALID_REQUEST");
        if (!records.available()) throw new Failure(409,"CONFIGURATION_UNAVAILABLE");

        // 仅处理一个患者的入口元数据。先鉴权，再分组计数和分页。
        var visible = new LinkedHashMap<String,Assessment>();
        for (var row : records.history(patientId,Long.parseLong(hospital))) {
            if (!guard.canRead(actor,row)) continue;
            var instant = OffsetDateTime.parse(row.assessedAt()).toInstant();
            var date = instant.atZone(ZONE).toLocalDate();
            if ((from != null && date.isBefore(from)) || (to != null && date.isAfter(to))
                    || (scaleCode != null && !scaleCode.equals(row.scaleCode()))
                    || (status != null && !status.equals(row.status()))) continue;
            var assessment = visible.computeIfAbsent(row.assessmentId(), id ->
                    new Assessment(id,instant,new ArrayList<>(), new LinkedHashMap<>()));
            assessment.records().add(new Entry(row.recordId(),row.scaleCode(),row.status(),row.origin(),
                    row.scaleVersion(),row.ruleVersion(),row.revision(),row.latestSubmissionId()));
            assessment.statusCounts().merge(row.status(),1,Integer::sum);
        }
        return Map.of("items",visible.values().stream()
                .sorted(Comparator.comparing(Assessment::assessedAt).reversed().thenComparing(Assessment::assessmentId))
                .skip((page-1L)*size).limit(size).toList(),
                "total",visible.size(),"page",page,"size",size);
    }
}
