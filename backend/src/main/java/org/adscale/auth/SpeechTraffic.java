package org.adscale.auth;

import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.HandlerMapping;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/** Run after session/CSRF checks, before buffering any speech request body. */
@Component
class SpeechTraffic implements WebMvcConfigurer, HandlerInterceptor {
    private static final Logger log = LoggerFactory.getLogger(SpeechTraffic.class);
    private static final String SLOT = SpeechTraffic.class.getName() + ".slot";
    private static final String STT = "/speech/transcribe";
    private static final String RECORD_STT = "/api/scale-records/{recordId}/speech/transcribe";
    private final AccessGuard guard;
    private final int perMinute;
    private final Map<String, Integer> counts = new HashMap<>();
    private long window;
    private final Queue recognition = new Queue();
    private final Queue synthesis = new Queue();

    SpeechTraffic(AccessGuard guard, @Value("${ad-scale.speech-per-minute:60}") int perMinute) {
        this.guard = guard;
        this.perMinute = Math.max(1, perMinute);
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(this).addPathPatterns(STT, RECORD_STT,
                "/api/speech/tts", "/api/speech/manifest", "/api/speech/health");
    }

    synchronized boolean admit(String account, long minute) {
        if (minute != window) {
            counts.clear();
            window = minute;
        }
        int used = counts.getOrDefault(account, 0);
        if (used >= perMinute) return false;
        counts.put(account, used + 1);
        return true;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        String route = route(request);
        String account = request.getUserPrincipal().getName();
        response.setHeader("Cache-Control", "no-store");
        try {
            // The record endpoint continues to enforce its own exact patient/record scope.
            if (!RECORD_STT.equals(route)) {
                var actor = guard.current(request.getUserPrincipal());
                boolean allowed = actor.grants().stream().anyMatch(g -> g.permits("READ")
                        && (!STT.equals(route) || (g.medical() && (g.permits("ASSESS") || g.permits("REVIEW"))
                        && GrantPolicy.includes(g, "MMSE", GrantPolicy.MMSE_TOTAL))));
                if (!allowed) throw new AccessGuard.Failure(403, "FORBIDDEN");
            }
            if (!admit(account, System.currentTimeMillis() / 60_000)) {
                response.setHeader("Retry-After", "60");
                throw new AccessGuard.Failure(429, "SPEECH_RATE_LIMITED");
            }
            Queue queue = switch (route) {
                case STT, RECORD_STT -> recognition;
                case "/api/speech/tts" -> synthesis;
                default -> null;
            };
            if (queue != null) {
                if (!queue.acquire()) throw new AccessGuard.Failure(503, "SPEECH_BUSY");
                request.setAttribute(SLOT, queue);
            }
            return true;
        } catch (AccessGuard.Failure failure) {
            log.info("speech account={} route={} status={}", account, route, failure.status);
            throw failure;
        }
    }

    @Override
    public void afterCompletion(HttpServletRequest request, HttpServletResponse response, Object handler, Exception ex) {
        if (request.getAttribute(SLOT) instanceof Queue queue) queue.release();
        log.info("speech account={} route={} status={}", request.getUserPrincipal().getName(),
                route(request), response.getStatus());
    }

    private static String route(HttpServletRequest request) {
        return String.valueOf(request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE));
    }

    // Single local model per engine. One active call, at most four waiting requests.
    static final class Queue {
        private final Semaphore capacity = new Semaphore(5);
        private final Semaphore worker = new Semaphore(1, true);

        boolean acquire() {
            if (!capacity.tryAcquire()) return false;
            try {
                if (worker.tryAcquire(5, TimeUnit.SECONDS)) return true;
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
            }
            capacity.release();
            return false;
        }

        void release() {
            worker.release();
            capacity.release();
        }
    }
}
