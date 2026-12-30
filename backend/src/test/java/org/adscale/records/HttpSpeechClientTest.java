package org.adscale.records;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicReference;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

import static org.junit.jupiter.api.Assertions.*;

class HttpSpeechClientTest {
    private HttpServer server;

    @AfterEach
    void stop() {
        if (server != null) server.stop(0);
    }

    @Test
    void sendsRawAudioAndParsesTranscription() throws Exception {
        var seen = new AtomicReference<String>();
        server = server(200, """
                {"text":"皮球、国旗、树木","language":"zh","durationSeconds":1.25,"model":"stub"}
                """, exchange -> {
            String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            seen.set(exchange.getRequestHeaders().getFirst("Content-Type") + ":" + body);
        });
        var client = new HttpSpeechClient(baseUrl() + "/", 5000, new JsonMapper());
        var result = client.transcribe("abc".getBytes(StandardCharsets.UTF_8), "audio/webm");
        assertEquals("皮球、国旗、树木", result.text());
        assertEquals("zh", result.language());
        assertEquals(1.25, result.durationSeconds());
        assertEquals("audio/webm:abc", seen.get());
    }

    @Test
    void mapsBadRequestOversizedAndServiceErrors() throws Exception {
        server = server(400, "{\"code\":\"INVALID_AUDIO\"}", exchange -> {});
        assertThrows(SpeechClient.InvalidAudio.class, () -> transcribe());
        server.stop(0);
        server = server(413, "{\"code\":\"AUDIO_TOO_LONG\"}", exchange -> {});
        assertThrows(SpeechClient.TooLarge.class, () -> transcribe());
        server.stop(0);
        server = server(500, "{\"code\":\"TRANSCRIPTION_FAILED\"}", exchange -> {});
        assertThrows(SpeechClient.Unavailable.class, () -> transcribe());
        server.stop(0);
        server = null;
    }

    @Test
    void malformedOrMissingResponseIsUnavailable() throws Exception {
        server = server(200, "not-json", exchange -> {});
        assertThrows(SpeechClient.Unavailable.class, () -> transcribe());
        server.stop(0);
        server = server(200, "{\"language\":\"zh\"}", exchange -> {});
        assertThrows(SpeechClient.Unavailable.class, () -> transcribe());
        server.stop(0);
        server = null;
    }

    @Test
    void invalidOrBlankServiceUrlDoesNotBreakBackendStartup() {
        for (String url : new String[]{"", "not a url"}) {
            var client = new HttpSpeechClient(url, 5000, new JsonMapper());
            assertThrows(SpeechClient.Unavailable.class, () -> client.transcribe(
                    new byte[]{'O', 'g', 'g', 'S'}, "audio/ogg"));
        }
    }

    private void transcribe() {
        new HttpSpeechClient(baseUrl(), 5000, new JsonMapper())
                .transcribe(new byte[]{'O', 'g', 'g', 'S'}, "audio/ogg");
    }

    private String baseUrl() {
        return "http://127.0.0.1:" + server.getAddress().getPort();
    }

    private HttpServer server(int status, String response, Handler before) throws Exception {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/transcribe", exchange -> {
            before.handle(exchange);
            byte[] bytes = response.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(status, bytes.length);
            try (var output = exchange.getResponseBody()) {
                output.write(bytes);
            }
        });
        server.start();
        return server;
    }

    @FunctionalInterface
    private interface Handler {
        void handle(com.sun.net.httpserver.HttpExchange exchange) throws java.io.IOException;
    }
}
