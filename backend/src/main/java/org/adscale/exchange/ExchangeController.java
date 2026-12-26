package org.adscale.exchange;

import java.io.IOException;
import java.security.Principal;
import java.util.List;
import java.util.Map;

import org.adscale.auth.AccessGuard.Failure;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.multipart.support.MissingServletRequestPartException;

@RestController
@RequestMapping("/api/exchange")
class ExchangeController {
    private final ExchangeService service;

    ExchangeController(ExchangeService service) {
        this.service = service;
    }

    @GetMapping(value = "/export", produces = MediaType.APPLICATION_JSON_VALUE)
    ResponseEntity<?> export(Principal principal, @RequestParam String hospitalId, @RequestParam String recordId,
                             @RequestParam(defaultValue = "json") String format) {
        if (!"json".equals(format)) throw new Failure(400, "INVALID_REQUEST");
        var body = service.export(principal, hospitalId, recordId);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=exchange.json").body(body);
    }

    @PostMapping(value = "/imports", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, Object> receive(Principal principal, @RequestParam String targetHospitalId,
                                @RequestParam MultipartFile file) throws IOException {
        return service.receive(principal, targetHospitalId, file.getBytes());
    }

    @ExceptionHandler({ExchangeFormat.Invalid.class, MissingServletRequestPartException.class})
    @ResponseStatus(HttpStatus.UNPROCESSABLE_CONTENT)
    Map<String, Object> invalid(Exception error) {
        String path = error instanceof ExchangeFormat.Invalid invalid ? invalid.path : "/file";
        return Map.of("code", "PACKAGE_INVALID", "message", "交换包格式或版本无效",
                "fieldErrors", List.of(Map.of("path", path, "code", "INVALID", "message", "请检查交换包")));
    }
}
