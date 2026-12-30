package org.adscale.records;

import java.util.Arrays;
import java.util.List;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class VoiceAudioTest {
    @Test
    void detectsSupportedContainersAndAcceptsDeclaredParameters() {
        record Case(byte[] bytes, String contentType, String expected) {}
        List<Case> cases = List.of(
                new Case(new byte[]{0x1A, 0x45, (byte) 0xDF, (byte) 0xA3}, "audio/webm;codecs=opus", "audio/webm"),
                new Case(new byte[]{'O', 'g', 'g', 'S'}, "audio/ogg;codecs=opus", "audio/ogg"),
                new Case(new byte[]{'R', 'I', 'F', 'F', 0, 0, 0, 0, 'W', 'A', 'V', 'E'}, "audio/x-wav", "audio/wav"),
                new Case(new byte[]{0, 0, 0, 0, 'f', 't', 'y', 'p'}, "audio/m4a", "audio/mp4"),
                new Case(new byte[]{'I', 'D', '3'}, "audio/mpeg", "audio/mpeg"),
                new Case(new byte[]{'O', 'g', 'g', 'S'}, "application/octet-stream", "audio/ogg"));
        for (var item : cases) {
            var audio = VoiceAudio.read(item.bytes(), item.contentType());
            assertEquals(item.expected(), audio.mediaType());
            assertArrayEquals(item.bytes(), audio.bytes());
        }
    }

    @Test
    void rejectsEmptyUnknownMismatchedAndOversizedAudio() {
        assertThrows(MmseFailure.class, () -> VoiceAudio.read(new byte[0], "audio/webm"));
        assertThrows(MmseFailure.class, () -> VoiceAudio.read("not audio".getBytes(), "audio/webm"));
        assertThrows(MmseFailure.class, () -> VoiceAudio.read(
                new byte[]{'O', 'g', 'g', 'S'}, "audio/webm"));
        assertThrows(MmseFailure.class, () -> VoiceAudio.read(
                new byte[]{'O', 'g', 'g', 'S'}, "video/webm"));
        byte[] oversized = Arrays.copyOf(new byte[]{0x1A, 0x45, (byte) 0xDF, (byte) 0xA3},
                VoiceAudio.MAX_BYTES + 1);
        var failure = assertThrows(MmseFailure.class, () -> VoiceAudio.read(oversized, "audio/webm"));
        assertEquals(413, failure.status);
        assertEquals("UPLOAD_TOO_LARGE", failure.code);
    }
}
