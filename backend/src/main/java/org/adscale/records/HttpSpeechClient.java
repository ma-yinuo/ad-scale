package org.adscale.records;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Calls the local HTTP STT service. The service has no authentication and must bind to loopback only. */
@Component
class HttpSpeechClient implements SpeechClient {
    private final URI endpoint;
    private final Duration timeout;
    private final HttpClient client;
    private final JsonMapper json;

    HttpSpeechClient(@Value("${ad-scale.stt-url:http://127.0.0.1:8090}") String baseUrl,
                     @Value("${ad-scale.stt-timeout-ms:120000}") long timeoutMs, JsonMapper json) {
        String base = baseUrl == null ? "" : baseUrl.trim().replaceAll("/+$", "");
        URI target = null;
        if (!base.isEmpty()) {
            try {
                target = URI.create(base + "/transcribe");
            } catch (IllegalArgumentException ignored) {
                // A bad URL behaves like an unavailable service and must not prevent backend startup.
            }
        }
        this.endpoint = target;
        this.timeout = Duration.ofMillis(timeoutMs > 0 ? timeoutMs : 120_000);
        this.client = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .followRedirects(HttpClient.Redirect.NEVER)
                .build();
        this.json = json;
    }

    @Override
    public Result transcribe(byte[] audio, String mediaType) {
        if (endpoint == null) throw new Unavailable();
        HttpRequest request = HttpRequest.newBuilder(endpoint)
                .timeout(timeout)
                .header("Content-Type", mediaType)
                .header("Accept", "application/json")
                .POST(HttpRequest.BodyPublishers.ofByteArray(audio))
                .build();
        HttpResponse<String> response;
        try {
            response = client.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new Unavailable();
        } catch (IOException | IllegalArgumentException e) {
            throw new Unavailable();
        }
        if (response.statusCode() == 400) throw new InvalidAudio();
        if (response.statusCode() == 413) {
            if ("AUDIO_TOO_LONG".equals(errorCode(response.body()))) throw new TooLong();
            throw new TooLarge();
        }
        if (response.statusCode() == 500 && "TRANSCRIPTION_FAILED".equals(errorCode(response.body()))) {
            throw new TranscriptionFailed();
        }
        if (response.statusCode() != 200) throw new Unavailable();
        JsonNode body;
        try {
            body = json.readTree(response.body());
        } catch (RuntimeException e) {
            throw new Unavailable();
        }
        JsonNode text = body == null ? null : body.get("text");
        if (text == null || !text.isString()) throw new Unavailable();
        JsonNode language = body.get("language");
        JsonNode duration = body.get("durationSeconds");
        double seconds = duration != null && duration.isNumber() ? duration.asDouble() : 0.0;
        if (seconds > 120) throw new TooLong();
        if (!Double.isFinite(seconds) || seconds < 0) throw new Unavailable();
        return new Result(text.asString(),
                language != null && language.isString() ? language.asString() : "",
                seconds, body.path("model").asString(""), body.path("device").asString(""));
    }

    private String errorCode(String body) {
        try {
            return json.readTree(body).path("code").asString("");
        } catch (RuntimeException malformed) {
            return "";
        }
    }
}
