package org.adscale.records;

import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Stateless PR #57 endpoints. SpeechTraffic checks access before reading the request. */
@RestController
class SpeechController {
    private final SpeechClient stt;
    private final HttpTtsClient tts;

    SpeechController(SpeechClient stt, HttpTtsClient tts) {
        this.stt = stt;
        this.tts = tts;
    }

    @PostMapping("/speech/transcribe")
    ResponseEntity<?> transcribe(HttpServletRequest request, @RequestParam(required = false) Integer item) {
        if (item != null && item < 1) return error(400, "INVALID_REQUEST", "题号须为正整数");
        try {
            byte[] bytes = VoiceAudio.body(request);
            if (bytes.length == 0) return error(400, "EMPTY_AUDIO", "请上传音频数据");
            var audio = VoiceAudio.read(bytes, request.getContentType());
            var result = stt.transcribe(audio.bytes(), audio.mediaType());
            var body = new LinkedHashMap<String, Object>();
            body.put("text", result.text());
            body.put("language", result.language());
            body.put("durationSeconds", result.durationSeconds());
            body.put("model", result.model());
            body.put("device", result.device());
            if (item != null) body.put("item", item);
            return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
        } catch (MmseFailure failure) {
            return failure.status == 413 ? tooLarge() : invalidAudio();
        } catch (SpeechClient.InvalidAudio failure) {
            return invalidAudio();
        } catch (SpeechClient.TooLong failure) {
            return error(413, "AUDIO_TOO_LONG", "录音时长不能超过 120 秒");
        } catch (SpeechClient.TooLarge failure) {
            return tooLarge();
        } catch (SpeechClient.TranscriptionFailed failure) {
            return error(500, "TRANSCRIPTION_FAILED", "语音识别失败");
        } catch (SpeechClient.Unavailable failure) {
            return error(503, "SPEECH_UNAVAILABLE", "语音识别服务暂不可用");
        }
    }

    @GetMapping("/api/speech/tts")
    ResponseEntity<?> speak(@RequestParam(defaultValue = "") String text,
                            @RequestParam(defaultValue = HttpTtsClient.DEFAULT_VOICE) String voice,
                            @RequestParam(defaultValue = "auto") String engine) {
        text = text.replaceAll("(?U)\\s+", " ").trim();
        voice = voice.trim();
        engine = engine.toLowerCase(Locale.ROOT);
        if (text.isEmpty()) return error(400, "TEXT_REQUIRED", "朗读文本不能为空");
        if (text.codePointCount(0, text.length()) > 500) return error(400, "TEXT_TOO_LONG", "朗读文本不能超过 500 字");
        if (!voice.matches("zh-CN-[A-Za-z]+Neural")) return error(400, "VOICE_INVALID", "音色参数无效");
        if (!engine.matches("auto|edge|piper")) return error(400, "INVALID_REQUEST", "语音引擎参数无效");
        long started = System.nanoTime();
        var audio = tts.synthesize(text, voice, engine);
        var response = ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .contentType(MediaType.parseMediaType(audio.mediaType()))
                .header("X-TTS-Source", audio.source())
                .header("X-TTS-Cache", audio.cache())
                .header("X-TTS-Voice", voice)
                .header("X-TTS-Elapsed-Ms", Long.toString((System.nanoTime() - started) / 1_000_000));
        if (audio.fallback()) response.header("X-TTS-Fallback", "1");
        return response.body(audio.data());
    }

    @GetMapping("/api/speech/health")
    Map<String, Object> health() {
        return tts.health();
    }

    @GetMapping("/api/speech/manifest")
    tools.jackson.databind.JsonNode manifest() {
        return tts.manifest();
    }

    @ExceptionHandler(HttpTtsClient.Unavailable.class)
    ResponseEntity<?> unavailable(HttpTtsClient.Unavailable failure) {
        return failure instanceof HttpTtsClient.EdgeUnavailable
                ? error(503, "EDGE_UNAVAILABLE", "在线语音未启用或暂不可用")
                : error(503, "TTS_UNAVAILABLE", "语音播报服务暂不可用");
    }

    private static ResponseEntity<?> tooLarge() {
        return error(413, "AUDIO_TOO_LARGE", "录音文件不能超过 20 MiB");
    }

    private static ResponseEntity<?> invalidAudio() {
        return error(400, "INVALID_AUDIO", "无法识别音频，请重新录制");
    }

    private static ResponseEntity<?> error(int status, String code, String message) {
        return ResponseEntity.status(status).cacheControl(CacheControl.noStore())
                .body(Map.of("error", code, "code", code, "message", message));
    }
}
