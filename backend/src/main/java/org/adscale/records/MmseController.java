package org.adscale.records;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
class MmseController {
    private static final String RECORD = "/scale-records/{recordId}";
    private static final String SUBMISSION = RECORD + "/submissions/{submissionId}";
    private final MmseService service;

    MmseController(MmseService service) {
        this.service = service;
    }

    @PostMapping("/patients/{patientId}/assessments")
    ResponseEntity<Map<String, Object>> create(Authentication actor, @PathVariable String patientId,
                                               @RequestBody MmseService.CreateRequest request) {
        return ResponseEntity.status(201).body(service.create(actor, patientId, request));
    }

    @GetMapping(RECORD)
    Map<String, Object> detail(Authentication actor, @PathVariable String recordId) {
        return service.detail(actor, recordId);
    }

    @GetMapping(RECORD + "/configuration")
    Map<String, Object> configuration(Authentication actor, @PathVariable String recordId) {
        return service.configuration(actor, recordId);
    }

    @PatchMapping(RECORD + "/answers")
    Map<String, Object> save(Authentication actor, @PathVariable String recordId,
                             @RequestBody MmseService.SaveRequest request) {
        return service.save(actor, recordId, request);
    }

    @PostMapping(RECORD + "/submissions")
    ResponseEntity<Map<String, Object>> submit(Authentication actor, @PathVariable String recordId,
                                               @RequestBody MmseService.SubmitRequest request) {
        return response(service.submit(actor, recordId, request));
    }

    @GetMapping(SUBMISSION)
    Map<String, Object> snapshot(Authentication actor, @PathVariable String recordId,
                                 @PathVariable String submissionId) {
        return service.snapshot(actor, recordId, submissionId);
    }

    @PostMapping(SUBMISSION + "/review")
    ResponseEntity<Map<String, Object>> review(Authentication actor, @PathVariable String recordId,
                                               @PathVariable String submissionId,
                                               @RequestBody MmseService.ReviewRequest request) {
        return response(service.review(actor, recordId, submissionId, request));
    }

    private static ResponseEntity<Map<String, Object>> response(MmseService.Result result) {
        return ResponseEntity.status(result.created() ? 201 : 200).body(result.body());
    }

    @ExceptionHandler(MmseFailure.class)
    ResponseEntity<Map<String, Object>> businessFailure(MmseFailure failure) {
        var response = new LinkedHashMap<String, Object>();
        response.put("code", failure.code);
        response.put("message", failure.getMessage());
        if (!failure.errors.isEmpty()) {
            response.put("fieldErrors", failure.errors);
        }
        return ResponseEntity.status(failure.status).body(response);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    ResponseEntity<Map<String, Object>> unreadableRequest() {
        return businessFailure(MmseFailure.invalid());
    }

    @ExceptionHandler(DataAccessException.class)
    ResponseEntity<Map<String, Object>> databaseFailure(DataAccessException failure) {
        String requestId = UUID.randomUUID().toString();
        LoggerFactory.getLogger(MmseController.class).error("MMSE database operation failed, requestId={}, type={}",
                requestId, failure.getClass().getSimpleName());
        return ResponseEntity.internalServerError().body(Map.of("code", "INTERNAL_ERROR",
                "message", "请稍后重试", "requestId", requestId));
    }
}
