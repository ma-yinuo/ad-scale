package org.adscale.records;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import jakarta.servlet.http.HttpServletRequest;
import org.adscale.attachments.AttachmentStore;
import org.slf4j.LoggerFactory;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.dao.DataAccessException;
import org.springframework.http.ResponseEntity;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.multipart.support.MissingServletRequestPartException;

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

    @PostMapping(path = "/attachments", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    ResponseEntity<Map<String, Object>> uploadEvidence(Authentication actor, @RequestParam String recordId,
                                                       @RequestParam MultipartFile file) {
        return ResponseEntity.status(201).cacheControl(CacheControl.noStore())
                .body(service.uploadEvidence(actor, recordId, file));
    }

    @GetMapping(RECORD + "/attachments")
    ResponseEntity<List<Map<String, Object>>> attachments(Authentication actor, @PathVariable String recordId) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(service.attachments(actor, recordId));
    }

    @GetMapping(RECORD + "/attachments/unreferenced")
    ResponseEntity<List<Map<String, Object>>> unreferencedEvidence(Authentication actor, @PathVariable String recordId) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(service.unreferencedEvidence(actor, recordId));
    }

    @DeleteMapping(RECORD + "/attachments/{attachmentId}")
    ResponseEntity<Void> discardEvidence(Authentication actor, @PathVariable String recordId,
                                         @PathVariable String attachmentId) {
        service.discardEvidence(actor, recordId, attachmentId);
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }

    @GetMapping("/attachments/{attachmentId}")
    ResponseEntity<Map<String, Object>> evidenceMetadata(Authentication actor, @PathVariable String attachmentId) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.evidenceMetadata(actor, attachmentId));
    }

    @GetMapping("/attachments/{attachmentId}/content")
    ResponseEntity<Resource> evidenceContent(Authentication actor, @PathVariable String attachmentId) {
        var evidence = service.evidenceContent(actor, attachmentId);
        String extension = switch (evidence.mediaType()) {
            case "image/png" -> ".png";
            case "image/jpeg" -> ".jpg";
            case "audio/webm", "video/webm" -> ".webm";
            case "video/mp4" -> ".mp4";
            case "audio/ogg" -> ".ogg";
            case "audio/mp4" -> ".m4a";
            case "audio/wav" -> ".wav";
            case "audio/mpeg" -> ".mp3";
            default -> ".bin";
        };
        var disposition = evidence.mediaType().startsWith("audio/") || evidence.mediaType().startsWith("video/")
                ? ContentDisposition.inline() : ContentDisposition.attachment();
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(evidence.mediaType()))
                .cacheControl(CacheControl.noStore())
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition
                        .filename(evidence.id() + extension).build().toString())
                .header("X-Content-Type-Options", "nosniff")
                .body(new ByteArrayResource(evidence.content()));
    }

    @PostMapping(path = RECORD + "/speech/transcribe", consumes = {"audio/*", "application/octet-stream"})
    ResponseEntity<Map<String, Object>> transcribe(Authentication actor, @PathVariable String recordId,
                                                    HttpServletRequest request) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(service.transcribe(actor, recordId, VoiceAudio.body(request), request.getContentType()));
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

    @ExceptionHandler(AttachmentStore.Unavailable.class)
    ResponseEntity<Map<String, Object>> unavailable() {
        return ResponseEntity.status(503).body(Map.of("code", "ATTACHMENT_UNAVAILABLE",
                "message", "附件或录音存储不可用或文件损坏，请联系管理员检查"));
    }

    @ExceptionHandler({HttpMessageNotReadableException.class, MissingServletRequestPartException.class})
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
