package org.adscale.records;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** PR #57 synthesis engine. The origin and paths are fixed by the server, never by the browser. */
@Component
class HttpTtsClient {
    static final String DEFAULT_VOICE = "zh-CN-XiaoxiaoNeural";
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build();
    private final String base;
    private final boolean allowEdge;
    private final JsonMapper json;

    record Audio(byte[] data, String mediaType, String source, String cache, boolean fallback) {}
    private record Key(String text, String voice, String engine) {}
    // Bounded in-memory audio cache for short prompts. Never stores recordings or transcripts.
    private final Map<Key, Audio> cache = new LinkedHashMap<>(32, 0.75f, true) {
        @Override protected boolean removeEldestEntry(Map.Entry<Key, Audio> eldest) {
            return size() > 32;
        }
    };

    HttpTtsClient(@Value("${ad-scale.tts-port:8787}") int port,
                  @Value("${ad-scale.tts-allow-edge:false}") boolean allowEdge, JsonMapper json) {
        this.base = "http://127.0.0.1:" + port + "/api/speech/";
        this.allowEdge = allowEdge;
        this.json = json;
    }

    static class Unavailable extends RuntimeException {}
    static final class EdgeUnavailable extends Unavailable {}

    private HttpResponse<byte[]> get(String path) {
        try {
            var request = HttpRequest.newBuilder(URI.create(base + path)).timeout(Duration.ofSeconds(30)).GET().build();
            return http.send(request, HttpResponse.BodyHandlers.ofByteArray());
        } catch (IOException | IllegalArgumentException failure) {
            throw new Unavailable();
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new Unavailable();
        }
    }

    Audio synthesize(String text, String voice, String engine) {
        if (!allowEdge && engine.equals("edge")) throw new EdgeUnavailable();
        String selected = allowEdge ? engine : "piper";
        var key = new Key(text, voice, selected);
        synchronized (cache) {
            Audio hit = cache.get(key);
            if (hit != null) return new Audio(hit.data(), hit.mediaType(), hit.source(), "hit", hit.fallback());
        }
        var reply = get("tts?text=" + URLEncoder.encode(text, StandardCharsets.UTF_8)
                + "&voice=" + voice + "&engine=" + selected);
        if (reply.statusCode() != 200 || reply.body().length == 0) {
            if (selected.equals("edge")) throw new EdgeUnavailable();
            throw new Unavailable();
        }
        var headers = reply.headers();
        String source = headers.firstValue("X-TTS-Source").orElse("");
        String type = headers.firstValue("Content-Type").orElse("").split(";", 2)[0].trim();
        if (!(selected.equals("auto") || selected.equals(source))
                || !(source.equals("piper") && type.equals("audio/wav")
                || source.equals("edge") && type.equals("audio/mpeg"))) throw new Unavailable();
        boolean fallback = headers.firstValue("X-TTS-Fallback").orElse("").equals("1");
        var audio = new Audio(reply.body(), type, source,
                headers.firstValue("X-TTS-Cache").filter("hit"::equals).orElse("miss"), fallback);
        if (!fallback && audio.data().length <= 1024 * 1024) {
            synchronized (cache) {
                cache.put(key, audio);
            }
        }
        return audio;
    }

    private JsonNode metadata(String path) {
        var reply = get(path);
        if (reply.statusCode() != 200) throw new Unavailable();
        try {
            var body = json.readTree(reply.body());
            if (!body.isObject()) throw new Unavailable();
            return body;
        } catch (RuntimeException invalid) {
            throw new Unavailable();
        }
    }

    JsonNode manifest() {
        var body = metadata("manifest");
        if (!body.path("items").isArray()) throw new Unavailable();
        return body;
    }

    Map<String, Object> health() {
        var body = metadata("health");
        // Do not expose the engine's model path or raw exception messages.
        return Map.of("edge", allowEdge && body.path("edge").asBoolean(false),
                "piper", body.path("piper").asBoolean(false),
                "defaultVoice", body.path("defaultVoice").asString(DEFAULT_VOICE));
    }
}
