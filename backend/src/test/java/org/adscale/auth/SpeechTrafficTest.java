package org.adscale.auth;

import java.security.Principal;
import java.util.List;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.web.servlet.HandlerMapping;
import tools.jackson.databind.json.JsonMapper;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class SpeechTrafficTest {
    private final AccessGuard guard = mock(AccessGuard.class);
    private final SpeechTraffic traffic = new SpeechTraffic(guard, 1);

    @Test
    void limitsArePerAccountAndExpire() {
        assertTrue(traffic.admit("1", 100));
        assertFalse(traffic.admit("1", 100));
        assertTrue(traffic.admit("2", 100));
        assertTrue(traffic.admit("1", 101));
    }

    @Test
    void mmseRequiresWholeScaleMedicalGrantAndRejectsExcessRequests() {
        Principal principal = () -> "42";
        var request = new MockHttpServletRequest();
        request.setUserPrincipal(principal);
        request.setAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE, "/speech/transcribe");
        var response = new MockHttpServletResponse();
        var json = new JsonMapper();
        for (var grant : List.of(
                new AccessGuard.Grant("1", "2", "FAMILY", List.of("READ", "EDIT"), null),
                new AccessGuard.Grant("1", null, "DOCTOR", List.of("READ", "ASSESS"),
                        json.readTree("[\"mmse.item_01.answer\"]")),
                new AccessGuard.Grant("1", null, "DOCTOR", List.of("READ", "REVIEW"),
                        json.readTree("[\"BNT\"]")))) {
            when(guard.current(principal)).thenReturn(new AccessGuard.Actor("42", "Test", List.of(grant)));
            assertEquals(403, assertThrows(AccessGuard.Failure.class,
                    () -> traffic.preHandle(request, response, this)).status);
        }
        var allowed = new AccessGuard.Grant("1", null, "DOCTOR", List.of("READ", "REVIEW"),
                json.readTree("[\"MMSE\"]"));
        when(guard.current(principal)).thenReturn(new AccessGuard.Actor("42", "Test", List.of(allowed)));
        assertTrue(traffic.preHandle(request, response, this));
        traffic.afterCompletion(request, response, this, null);
        assertEquals(429, assertThrows(AccessGuard.Failure.class,
                () -> traffic.preHandle(request, response, this)).status);
        assertNotNull(response.getHeader("Retry-After"));
    }

    @Test
    void queuedWorkStartsAfterRelease() throws Exception {
        var queue = new SpeechTraffic.Queue();
        assertTrue(queue.acquire());
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            var waiting = executor.submit(queue::acquire);
            assertThrows(java.util.concurrent.TimeoutException.class, () -> waiting.get(50, TimeUnit.MILLISECONDS));
            queue.release();
            assertTrue(waiting.get(2, TimeUnit.SECONDS));
            queue.release();
        }
    }
}
