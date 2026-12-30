package org.adscale.records;

import java.io.IOException;
import java.util.Locale;
import org.springframework.web.multipart.MultipartFile;

/** T-024 attachment validation: PNG/JPEG evidence (<=1 MiB) or a browser audio recording (<=20 MiB). */
record EvidenceFile(String mediaType, byte[] bytes) {
    static final int MAX_IMAGES_PER_RECORD = 8;
    static final int MAX_AUDIO_PER_RECORD = 64;

    static EvidenceFile read(MultipartFile file) {
        if (file == null || file.isEmpty()) throw invalid();
        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException e) {
            throw invalid();
        }
        if (bytes.length == 0) throw invalid();
        String claimed = file.getContentType();
        String base = baseType(claimed);
        boolean generic = base == null || "application/octet-stream".equals(base);
        boolean audio = (base != null && base.startsWith("audio/"))
                || (generic && VoiceAudio.detect(bytes) != null);
        if (audio) {
            if (bytes.length > VoiceAudio.MAX_BYTES) throw MmseFailure.tooLarge("录音文件不能超过 20 MiB");
            VoiceAudio voice = VoiceAudio.read(bytes, claimed);
            return new EvidenceFile(voice.mediaType(), voice.bytes());
        }
        if (bytes.length > EvidenceImage.MAX_BYTES) throw MmseFailure.tooLarge("图片文件不能超过 1 MiB");
        EvidenceImage image = EvidenceImage.read(bytes, claimed);
        return new EvidenceFile(image.mediaType(), image.bytes());
    }

    boolean audio() {
        return mediaType.startsWith("audio/");
    }

    private static String baseType(String contentType) {
        if (contentType == null) return null;
        String base = contentType.split(";", 2)[0].trim().toLowerCase(Locale.ROOT);
        return base.isEmpty() ? null : base;
    }

    private static MmseFailure invalid() {
        return MmseFailure.parameter("file",
                "请上传有效的 PNG、JPEG 图片（≤1 MiB）或音频文件（webm、ogg、mp4、wav、mp3，≤20 MiB）");
    }
}
