package org.adscale.auth;

import java.security.Principal;
import java.util.List;
import java.util.Map;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.authentication.logout.CookieClearingLogoutHandler;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.csrf.HttpSessionCsrfTokenRepository;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
class SessionController {
    private final IdentityMapper users;
    private final AccessGuard guard;
    private final PasswordEncoder encoder;
    private final String dummy;
    private final CookieClearingLogoutHandler clearSessionCookie = new CookieClearingLogoutHandler("JSESSIONID");

    SessionController(IdentityMapper users, AccessGuard guard, PasswordEncoder encoder) {
        this.users = users;
        this.guard = guard;
        this.encoder = encoder;
        this.dummy = encoder.encode(java.util.UUID.randomUUID().toString());
    }

    record Credentials(String username, String password) {}

    @PostMapping("/login")
    AccessGuard.Actor login(@RequestBody Credentials input, HttpServletRequest req, HttpServletResponse res) {
        var user = users.login(input.username());
        String hash = user == null ? dummy : user.passwordHash();
        // 兼容早期 T-017 数据，只允许 BCrypt，不接受其他编码标识。
        if (hash.startsWith("$2")) hash = "{bcrypt}" + hash;
        if (input.password() == null || input.password().getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 72
                || !hash.startsWith("{bcrypt}") || !encoder.matches(input.password(), hash) || user == null) {
            throw new AccessGuard.Failure(401, "AUTH_REQUIRED");
        }
        var auth = UsernamePasswordAuthenticationToken.authenticated(Long.toString(user.id()), null, List.of());
        auth.setDetails(user.sessionVersion());
        var actor = guard.current(auth);
        req.changeSessionId();
        new HttpSessionCsrfTokenRepository().saveToken(null, req, res);
        var context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(auth);
        SecurityContextHolder.setContext(context);
        new HttpSessionSecurityContextRepository().saveContext(context, req, res);
        return actor;
    }

    @GetMapping("/me")
    AccessGuard.Actor me(Principal principal) {
        return guard.current(principal);
    }

    @PostMapping("/logout")
    void logout(HttpServletRequest request, HttpServletResponse response) {
        clearSessionCookie.logout(request, response, SecurityContextHolder.getContext().getAuthentication());
        request.getSession().invalidate();
        SecurityContextHolder.clearContext();
    }
}

@RestControllerAdvice
class AccessErrors {
    @ExceptionHandler(org.springframework.web.multipart.MaxUploadSizeExceededException.class)
    ResponseEntity<?> oversizedUpload() {
        return ResponseEntity.status(413).body(Map.of("code", "UPLOAD_TOO_LARGE", "message", "上传文件或请求超过大小限制"));
    }

    @ExceptionHandler({org.springframework.http.converter.HttpMessageNotReadableException.class,
            org.springframework.web.method.annotation.MethodArgumentTypeMismatchException.class,
            org.springframework.web.bind.MissingServletRequestParameterException.class})
    ResponseEntity<?> invalidRequest() {
        return ResponseEntity.badRequest().body(Map.of("code","INVALID_REQUEST","message","请求格式错误"));
    }

    @ExceptionHandler(org.springframework.web.bind.MethodArgumentNotValidException.class)
    ResponseEntity<?> validation(org.springframework.web.bind.MethodArgumentNotValidException error) {
        var fields = error.getBindingResult().getFieldErrors().stream()
                .map(f -> Map.of("path",f.getField(),"code","INVALID","message","请检查字段值")).toList();
        return ResponseEntity.status(422).body(Map.of("code","VALIDATION_FAILED","message","字段校验失败",
                "fieldErrors",fields));
    }

    @ExceptionHandler(org.springframework.dao.DataAccessException.class)
    ResponseEntity<?> databaseFailure(org.springframework.dao.DataAccessException error) {
        String requestId = java.util.UUID.randomUUID().toString();
        org.slf4j.LoggerFactory.getLogger(AccessErrors.class).error(
                "Database operation failed, requestId={}, type={}", requestId, error.getClass().getSimpleName());
        return ResponseEntity.internalServerError().body(Map.of("code","INTERNAL_ERROR",
                "message","请稍后重试","requestId",requestId));
    }

    @ExceptionHandler(AccessGuard.Failure.class)
    ResponseEntity<?> failure(AccessGuard.Failure error, HttpServletRequest request) {
        if (error.status == 401 && request.getSession(false) != null) request.getSession().invalidate();
        String message = switch (error.getMessage()) {
            case "AUTH_REQUIRED" -> "账号或密码错误";
            case "SESSION_EXPIRED" -> "请重新登录";
            case "NOT_FOUND" -> "记录不存在";
            case "LOCAL_NO_CONFLICT" -> "院内编号重复";
            case "INVALID_REQUEST" -> "请求格式或分页参数错误";
            case "VALIDATION_FAILED" -> "字段值或授权范围无效";
            case "REVISION_CONFLICT" -> "档案已修改，请重新获取后核对";
            case "STATE_CONFLICT" -> "编号已存在或当前状态不允许此操作";
            case "CONFIGURATION_UNAVAILABLE" -> "评估数据结构尚未就绪";
            case "SPEECH_RATE_LIMITED" -> "语音请求过于频繁，请稍后重试";
            case "SPEECH_BUSY" -> "语音服务正在处理其他请求，请稍后重试";
            default -> "请求未获授权";
        };
        return ResponseEntity.status(error.status).body(Map.of("code", error.getMessage(), "message", message));
    }
}
