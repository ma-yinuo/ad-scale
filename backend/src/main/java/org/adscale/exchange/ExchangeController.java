package org.adscale.exchange;

import java.io.IOException;
import java.security.Principal;
import java.util.List;
import java.util.Map;

import org.adscale.records.ExchangeRecords;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.multipart.support.MissingServletRequestPartException;
import tools.jackson.databind.JsonNode;

@RestController
@RequestMapping("/api/exchange")
class ExchangeController {
    private final ExchangeService service;
    private final ExchangeExport exports;

    ExchangeController(ExchangeService service, ExchangeExport exports) {
        this.service = service;
        this.exports = exports;
    }

    @GetMapping("/export")
    ResponseEntity<byte[]> export(Principal principal, @RequestParam MultiValueMap<String, String> params)
            throws IOException {
        var file = exports.export(principal, params);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .contentType(MediaType.parseMediaType(file.type()))
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=exchange." + file.extension())
                .body(file.body());
    }

    @PostMapping(value = "/imports", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, Object> receive(Principal principal, @RequestParam String targetHospitalId,
                                @RequestParam MultipartFile file) throws IOException {
        // Keep the 1 MiB import-package limit even though attachments allow 20 MiB uploads.
        if (file.getSize() > 1_048_576) throw new MaxUploadSizeExceededException(1_048_576);
        return service.receive(principal, targetHospitalId, file.getBytes());
    }

    @ExceptionHandler({ExchangeFormat.Invalid.class, MissingServletRequestPartException.class})
    @ResponseStatus(HttpStatus.UNPROCESSABLE_CONTENT)
    Map<String, Object> invalid(Exception error) {
        String path = error instanceof ExchangeFormat.Invalid invalid ? invalid.path : "/file";
        return Map.of("code", "PACKAGE_INVALID", "message", "交换包格式或版本无效",
                "fieldErrors", List.of(Map.of("path", path, "code", "INVALID", "message", "请检查交换包")));
    }

    @GetMapping("/conflicts")
    Map<String, Object> conflicts(Principal principal, @RequestParam(required = false) String targetHospitalId,
                                  @RequestParam(required = false) String status) {
        var items = service.conflicts(principal, targetHospitalId, status);
        return Map.of("items", items, "total", items.size());
    }

    @PostMapping("/conflicts/{conflictId}/resolution")
    Map<String, Object> resolve(Principal principal, @PathVariable String conflictId, @RequestBody JsonNode request) {
        try {
            return service.resolve(principal, conflictId, request);
        } catch (ExchangeFormat.Invalid | ExchangeRecords.Invalid invalid) {
            throw new ExchangeService.InvalidResolution("/incomingContent");
        }
    }

    @ExceptionHandler(ExchangeService.InvalidResolution.class)
    @ResponseStatus(HttpStatus.UNPROCESSABLE_CONTENT)
    Map<String, Object> invalidResolution(ExchangeService.InvalidResolution invalid) {
        return Map.of("code", "VALIDATION_FAILED", "message", "冲突处理校验失败",
                "fieldErrors", List.of(Map.of("path", invalid.getMessage(), "code", "INVALID",
                        "message", "请检查处理方式、原因、修订号和来件关联")));
    }
}
