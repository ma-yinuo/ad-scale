package org.adscale.records;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Arrays;
import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

import static org.junit.jupiter.api.Assertions.*;

class EvidenceFileTest {
    @Test
    void acceptsImagesAndAudioWithGenericOrMatchingContentTypes() throws IOException {
        byte[] image = image();
        byte[] audio = new byte[]{'O', 'g', 'g', 'S'};
        assertEquals("image/png", EvidenceFile.read(
                new MockMultipartFile("file", "scan.png", "image/png", image)).mediaType());
        assertEquals("image/png", EvidenceFile.read(
                new MockMultipartFile("file", "scan.bin", "application/octet-stream", image)).mediaType());
        assertEquals("audio/ogg", EvidenceFile.read(
                new MockMultipartFile("file", "voice.webm", "audio/ogg", audio)).mediaType());
        assertEquals("audio/ogg", EvidenceFile.read(
                new MockMultipartFile("file", "voice.bin", "application/octet-stream", audio)).mediaType());
    }

    @Test
    void rejectsWrongClaimedTypesAndEmptyFiles() throws IOException {
        byte[] image = image();
        byte[] audio = new byte[]{'O', 'g', 'g', 'S'};
        assertThrows(MmseFailure.class, () -> EvidenceFile.read(
                new MockMultipartFile("file", "voice.webm", "audio/webm", audio)));
        assertThrows(MmseFailure.class, () -> EvidenceFile.read(
                new MockMultipartFile("file", "scan.png", "audio/webm", image)));
        assertThrows(MmseFailure.class, () -> EvidenceFile.read(
                new MockMultipartFile("file", "voice.webm", "video/webm", audio)));
        assertThrows(MmseFailure.class, () -> EvidenceFile.read(
                new MockMultipartFile("file", "empty.webm", "audio/webm", new byte[0])));
    }

    @Test
    void reportsImageAndAudioSizeLimitsSeparately() throws IOException {
        byte[] image = Arrays.copyOf(image(), EvidenceImage.MAX_BYTES + 1);
        var imageFailure = assertThrows(MmseFailure.class, () -> EvidenceFile.read(
                new MockMultipartFile("file", "big.png", "image/png", image)));
        assertEquals(413, imageFailure.status);
        assertEquals("UPLOAD_TOO_LARGE", imageFailure.code);
        byte[] audio = Arrays.copyOf(new byte[]{'O', 'g', 'g', 'S'}, VoiceAudio.MAX_BYTES + 1);
        var audioFailure = assertThrows(MmseFailure.class, () -> EvidenceFile.read(
                new MockMultipartFile("file", "big.webm", "audio/webm", audio)));
        assertEquals(413, audioFailure.status);
        assertEquals("UPLOAD_TOO_LARGE", audioFailure.code);
    }

    private static byte[] image() throws IOException {
        var output = new ByteArrayOutputStream();
        assertTrue(ImageIO.write(new BufferedImage(2, 2, BufferedImage.TYPE_INT_RGB), "png", output));
        return output.toByteArray();
    }
}
