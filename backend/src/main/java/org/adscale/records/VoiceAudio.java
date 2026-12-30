package org.adscale.records;

import java.io.IOException;
import java.util.Locale;
import jakarta.servlet.http.HttpServletRequest;

/** Validates and identifies a browser-recorded audio container. Full decoding is done by the STT service. */
record VoiceAudio(String mediaType, byte[] bytes) {
    static final int MAX_BYTES = 20 * 1024 * 1024;

    static byte[] body(HttpServletRequest request) {
        if (request.getContentLengthLong() > MAX_BYTES) throw tooLarge();
        try (var input = request.getInputStream()) {
            byte[] bytes = input.readNBytes(MAX_BYTES + 1);
            if (bytes.length > MAX_BYTES) throw tooLarge();
            return bytes;
        } catch (IOException failure) {
            throw MmseFailure.invalid();
        }
    }

    static VoiceAudio read(byte[] bytes, String contentType) {
        if (bytes == null || bytes.length == 0) throw invalid();
        if (bytes.length > MAX_BYTES) throw tooLarge();
        String detected = detect(bytes);
        if (detected == null) throw invalid();
        String claimed = normalize(contentType);
        if (claimed != null && !claimed.equals(detected)) throw invalid();
        return new VoiceAudio(detected, bytes);
    }

    static String detect(byte[] bytes) {
        if (startsWith(bytes, 0x1A, 0x45, 0xDF, 0xA3)) return "audio/webm";
        if (startsWith(bytes, 'O', 'g', 'g', 'S')) return "audio/ogg";
        if (bytes.length >= 12 && startsWith(bytes, 'R', 'I', 'F', 'F')
                && bytes[8] == 'W' && bytes[9] == 'A' && bytes[10] == 'V' && bytes[11] == 'E') {
            return "audio/wav";
        }
        if (bytes.length >= 8 && bytes[4] == 'f' && bytes[5] == 't' && bytes[6] == 'y' && bytes[7] == 'p') {
            return "audio/mp4";
        }
        if (startsWith(bytes, 'I', 'D', '3')) return "audio/mpeg";
        if (bytes.length >= 2 && (bytes[0] & 0xFF) == 0xFF && (bytes[1] & 0xE0) == 0xE0) return "audio/mpeg";
        return null;
    }

    private static String normalize(String contentType) {
        if (contentType == null) return null;
        String base = contentType.split(";", 2)[0].trim().toLowerCase(Locale.ROOT);
        if (base.isEmpty() || "application/octet-stream".equals(base)) return null;
        return switch (base) {
            case "audio/webm" -> "audio/webm";
            case "audio/ogg" -> "audio/ogg";
            case "audio/mp4", "audio/m4a", "audio/x-m4a" -> "audio/mp4";
            case "audio/wav", "audio/x-wav", "audio/wave", "audio/vnd.wave" -> "audio/wav";
            case "audio/mpeg", "audio/mp3" -> "audio/mpeg";
            default -> throw invalid();
        };
    }

    private static boolean startsWith(byte[] bytes, int... prefix) {
        if (bytes.length < prefix.length) return false;
        for (int i = 0; i < prefix.length; i++) {
            if (bytes[i] != (byte) prefix[i]) return false;
        }
        return true;
    }

    private static MmseFailure invalid() {
        return MmseFailure.parameter("file", "请上传有效的音频文件（webm、ogg、mp4、wav 或 mp3）");
    }

    private static MmseFailure tooLarge() {
        return MmseFailure.tooLarge("音频文件不能超过 20 MiB");
    }
}
