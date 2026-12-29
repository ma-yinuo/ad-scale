package org.adscale.records;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Arrays;
import javax.imageio.ImageIO;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

import static org.junit.jupiter.api.Assertions.*;

class EvidenceImageTest {
    @Test
    void acceptsDecodedPngAndJpegWithoutTrustingFileNames() throws IOException {
        for (String format : new String[]{"png", "jpeg"}) {
            byte[] bytes = encoded(format);
            var file = new MockMultipartFile("file", "../scan", "application/octet-stream", bytes);
            var image = EvidenceImage.read(file);
            assertEquals("image/" + format, image.mediaType());
            assertArrayEquals(bytes, image.bytes());
        }
    }

    @Test
    void rejectsWrongMediaTypeTruncatedAndOversizedImages() throws IOException {
        byte[] bytes = encoded("jpeg");
        assertThrows(MmseFailure.class, () -> EvidenceImage.read(
                new MockMultipartFile("file", "scan.png", "image/png", bytes)));
        for (int size : new int[]{0, bytes.length - 2, 1_048_577}) {
            var file = new MockMultipartFile("file", "scan.jpg", "image/jpeg", Arrays.copyOf(bytes, size));
            assertThrows(MmseFailure.class, () -> EvidenceImage.read(file));
        }
    }

    private static byte[] encoded(String format) throws IOException {
        var output = new ByteArrayOutputStream();
        assertTrue(ImageIO.write(new BufferedImage(2, 2, BufferedImage.TYPE_INT_RGB), format, output));
        return output.toByteArray();
    }
}
