package org.adscale.reports;

import java.security.Principal;
import java.util.List;
import java.util.Map;
import org.adscale.auth.AccessGuard;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/reports")
@Transactional(readOnly = true)
public class ReportController {
    private final AccessGuard guard;
    private final ReportService reports;

    ReportController(AccessGuard guard, ReportService reports) {
        this.guard = guard;
        this.reports = reports;
    }

    @GetMapping("/records")
    public ReportService.Page records(Principal principal, @RequestParam MultiValueMap<String, String> params) {
        var actor = guard.current(principal);
        var filter = ReportFilter.parse(params, true);
        var scope = guard.reportScope(actor, "QUERY", filter.hospitalId(), filter.patientId(), filter.scaleCode());
        return reports.records(scope, filter);
    }

    @GetMapping("/stats")
    public ReportService.Stats stats(Principal principal, @RequestParam MultiValueMap<String, String> params) {
        var actor = guard.current(principal);
        var filter = ReportFilter.parse(params, false);
        var scope = guard.reportScope(actor, "STAT", filter.hospitalId(), filter.patientId(), filter.scaleCode());
        return reports.stats(scope, filter);
    }

    @ExceptionHandler(ReportFilter.Invalid.class)
    ResponseEntity<?> invalid(ReportFilter.Invalid error) {
        return ResponseEntity.badRequest().body(Map.of("code", "INVALID_REQUEST", "message", "筛选或分页参数错误",
                "fieldErrors", List.of(Map.of("path", error.getMessage(), "code", "INVALID", "message", "请检查参数"))));
    }
}
