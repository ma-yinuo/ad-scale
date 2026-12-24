package org.adscale.records;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Locale;
import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageInputStream;
import org.springframework.web.multipart.MultipartFile;

record EvidenceImage(String mediaType, byte[] bytes) {
    private static final int MAX_BYTES = 1_048_576;
    private static final long MAX_PIXELS = 12_000_000;

    static EvidenceImage read(MultipartFile file) {
        if (file.isEmpty() || file.getSize() > MAX_BYTES) throw invalid();
        try {
            byte[] bytes = file.getBytes();
            if (bytes.length == 0 || bytes.length > MAX_BYTES) throw invalid();
            try (var image = new MemoryCacheImageInputStream(new ByteArrayInputStream(bytes))) {
                var readers = ImageIO.getImageReaders(image);
                if (!readers.hasNext()) throw invalid();
                var reader = readers.next();
                try {
                    String format = reader.getFormatName().toLowerCase(Locale.ROOT);
                    if (!"png".equals(format) && !"jpeg".equals(format)) throw invalid();
                    reader.setInput(image, true, true);
                    if ((long) reader.getWidth(0) * reader.getHeight(0) > MAX_PIXELS || reader.read(0) == null) {
                        throw invalid();
                    }
                    return new EvidenceImage("image/" + format, bytes);
                } finally {
                    reader.dispose();
                }
            }
        } catch (IOException | IllegalArgumentException e) {
            throw invalid();
        }
    }

    private static MmseFailure invalid() {
        return MmseFailure.parameter("file", "请上传有效的 PNG 或 JPEG，大小不超过 1 MiB");
    }
}
