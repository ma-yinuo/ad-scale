package org.adscale.records;

/** Abstraction over the local faster-whisper service so record permissions stay in the Java backend. */
interface SpeechClient {
    record Result(String text, String language, double durationSeconds, String model, String device) {}

    Result transcribe(byte[] audio, String mediaType);

    class Unavailable extends RuntimeException {}
    final class TranscriptionFailed extends Unavailable {}

    final class InvalidAudio extends RuntimeException {}

    class TooLarge extends RuntimeException {}
    final class TooLong extends TooLarge {}
}
