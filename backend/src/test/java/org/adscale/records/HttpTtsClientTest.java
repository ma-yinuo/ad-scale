package org.adscale.records;

import java.net.InetSocketAddress;
import java.util.concurrent.atomic.AtomicInteger;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

import static org.junit.jupiter.api.Assertions.*;

class HttpTtsClientTest {
    @Test
    void edgeIsOptInAndTemporaryFallbackIsNotCached() throws Exception {
        var calls = new AtomicInteger();
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/api/speech/tts", exchange -> {
            try (exchange) {
                int count = calls.incrementAndGet();
                String query = exchange.getRequestURI().getQuery();
                if (query.endsWith("engine=edge")) {
                    exchange.sendResponseHeaders(503, -1);
                    return;
                }
                if (!query.endsWith("engine=auto")) {
                    exchange.sendResponseHeaders(400, -1);
                    return;
                }
                var headers = exchange.getResponseHeaders();
                headers.add("Content-Type", count == 1 ? "audio/wav" : "audio/mpeg");
                headers.add("X-TTS-Source", count == 1 ? "piper" : "edge");
                if (count == 1) headers.add("X-TTS-Fallback", "1");
                exchange.sendResponseHeaders(200, 1);
                exchange.getResponseBody().write(1);
            }
        });
        server.start();
        try {
            int port = server.getAddress().getPort();
            var offline = new HttpTtsClient(port, false, new JsonMapper());
            var online = new HttpTtsClient(port, true, new JsonMapper());
            String voice = HttpTtsClient.DEFAULT_VOICE;
            assertThrows(HttpTtsClient.EdgeUnavailable.class, () -> offline.synthesize("示例", voice, "edge"));
            assertEquals(0, calls.get());
            assertTrue(online.synthesize("示例", voice, "auto").fallback());
            assertEquals("edge", online.synthesize("示例", voice, "auto").source());
            assertEquals("hit", online.synthesize("示例", voice, "auto").cache());
            assertEquals(2, calls.get());
            assertThrows(HttpTtsClient.EdgeUnavailable.class, () -> online.synthesize("示例", voice, "edge"));
        } finally {
            server.stop(0);
        }
    }
}
