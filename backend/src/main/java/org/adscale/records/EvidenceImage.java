package org.adscale.records;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Arrays;
import java.util.Locale;
import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageInputStream;
import org.springframework.web.multipart.MultipartFile;

record EvidenceImage(String mediaType, byte[] bytes) {
    static final int MAX_BYTES = 1_048_576;
    private static final long MAX_PIXELS = 12_000_000;
    private static final byte[] PNG_END = {0, 0, 0, 0, 'I', 'E', 'N', 'D', (byte) 174, 66, 96, (byte) 130};
    private static final byte[] JPEG_END = {(byte) 255, (byte) 217};

    static EvidenceImage read(MultipartFile file) {
        if (file == null || file.isEmpty() || file.getSize() > MAX_BYTES) throw invalid();
        try {
            return read(file.getBytes(), file.getContentType());
        } catch (IOException e) {
            throw invalid();
        }
    }

    static EvidenceImage read(byte[] bytes, String claimedContentType) {
        if (bytes == null || bytes.length == 0 || bytes.length > MAX_BYTES) throw invalid();
        try (var image = new MemoryCacheImageInputStream(new ByteArrayInputStream(bytes))) {
            var readers = ImageIO.getImageReaders(image);
            if (!readers.hasNext()) throw invalid();
            var reader = readers.next();
            try {
                String format = reader.getFormatName().toLowerCase(Locale.ROOT);
                if (!"png".equals(format) && !"jpeg".equals(format)) throw invalid();
                String mediaType = "image/" + format;
                String claimed = baseType(claimedContentType);
                if (claimed != null && !"application/octet-stream".equals(claimed)
                        && !mediaType.equals(claimed)) throw invalid();
                // ImageIO can decode a truncated image without reporting an error.
                byte[] end = "png".equals(format) ? PNG_END : JPEG_END;
                if (bytes.length < end.length || !Arrays.equals(bytes, bytes.length - end.length, bytes.length,
                        end, 0, end.length)) throw invalid();
                reader.setInput(image, true, true);
                if ((long) reader.getWidth(0) * reader.getHeight(0) > MAX_PIXELS || reader.read(0) == null) {
                    throw invalid();
                }
                return new EvidenceImage(mediaType, bytes);
            } finally {
                reader.dispose();
            }
        } catch (IOException | IllegalArgumentException e) {
            throw invalid();
        }
    }

    private static String baseType(String contentType) {
        if (contentType == null) return null;
        String base = contentType.split(";", 2)[0].trim().toLowerCase(Locale.ROOT);
        return base.isEmpty() ? null : base;
    }

    private static MmseFailure invalid() {
        return MmseFailure.parameter("file", "请上传有效的 PNG 或 JPEG，大小不超过 1 MiB");
    }
}
