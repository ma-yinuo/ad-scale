package org.adscale.prototype;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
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
class DraftController {
    private final DraftService service;

    DraftController(DraftService service) {
        this.service = service;
    }

    @GetMapping("/patients/{patientId}/assessments")
    DraftService.AssessmentList list(@PathVariable String patientId) {
        return service.list(patientId);
    }

    @PostMapping("/patients/{patientId}/assessments")
    ResponseEntity<DraftService.Created> create(@PathVariable String patientId,
                                                  @RequestBody DraftService.Create request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.create(patientId, request));
    }

    @GetMapping("/scale-records/{recordId}")
    DraftService.Draft read(@PathVariable String recordId) {
        return service.read(recordId);
    }

    @PatchMapping("/scale-records/{recordId}/answers")
    DraftService.Draft save(@PathVariable String recordId, @RequestBody DraftService.Patch request) {
        return service.save(recordId, request);
    }

    @ExceptionHandler(DraftService.Failure.class)
    ResponseEntity<DraftService.ErrorBody> failure(DraftService.Failure failure) {
        return ResponseEntity.status(failure.status).body(failure.body);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    ResponseEntity<DraftService.ErrorBody> malformed() {
        return failure(DraftService.failure(400, "INVALID_REQUEST", "请求内容无法读取"));
    }
}
