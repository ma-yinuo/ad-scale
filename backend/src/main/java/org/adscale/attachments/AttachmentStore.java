package org.adscale.attachments;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Optional;
import java.util.UUID;

import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/** 调用方持有记录锁并校验施测权限。读取内容前必须按元信息中的 recordId 重新授权。 */
@Repository
public class AttachmentStore {
    public record Metadata(String id, String recordId, String mediaType, int byteCount, String sha256) {}
    public static final class Unavailable extends RuntimeException {}

    private final JdbcTemplate db;
    private final Path directory;

    public AttachmentStore(JdbcTemplate db, @Value("${ad-scale.upload-dir}") String directory) {
        if (directory.isBlank()) throw new IllegalArgumentException("Missing attachment directory");
        this.db = db;
        this.directory = Path.of(directory).toAbsolutePath().normalize();
    }

    public int count(String recordId) {
        return db.queryForObject("""
                SELECT (SELECT COUNT(*) FROM attachment WHERE record_id = ?)
                     + (SELECT COUNT(*) FROM mmse_evidence WHERE record_id = ?)
                """, Integer.class, recordId, recordId);
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public Metadata save(String recordId, String originalName, String mediaType, byte[] bytes, String actor) {
        String id = UUID.randomUUID().toString();
        String hash = sha256(bytes);
        Path file = directory.resolve(id);
        try {
            Files.createDirectories(directory);
            try (var output = Files.newOutputStream(file, StandardOpenOption.CREATE_NEW)) {
                // Never remove a pre-existing file on name collision. A write failure also rolls back.
                TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                    @Override
                    public void afterCompletion(int status) {
                        if (status != STATUS_ROLLED_BACK) return;
                        try {
                            Files.deleteIfExists(file);
                        } catch (IOException e) {
                            LoggerFactory.getLogger(AttachmentStore.class).warn("Attachment cleanup failed for {}", id);
                        }
                    }
                });
                output.write(bytes);
            }
        } catch (IOException e) {
            throw new Unavailable();
        }
        db.update("""
                INSERT INTO attachment (attachment_id, record_id, original_name, media_type, byte_count, sha256, uploaded_by)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """, id, recordId, basename(originalName), mediaType, bytes.length, hash, actor);
        return new Metadata(id, recordId, mediaType, bytes.length, hash);
    }

    public Optional<Metadata> find(String id) {
        return db.query("""
                SELECT attachment_id, record_id, media_type, byte_count, sha256 FROM attachment WHERE attachment_id = ?
                UNION ALL
                SELECT attachment_id, record_id, media_type, byte_count, NULL FROM mmse_evidence WHERE attachment_id = ?
                """, (rs, row) -> new Metadata(rs.getString(1), rs.getString(2), rs.getString(3),
                rs.getInt(4), rs.getString(5)), id, id).stream().findFirst();
    }

    public byte[] read(Metadata item) {
        if (item.sha256() == null) {
            return db.queryForObject("SELECT content FROM mmse_evidence WHERE attachment_id = ? AND record_id = ?",
                    byte[].class, item.id(), item.recordId());
        }
        Path file = directory.resolve(UUID.fromString(item.id()).toString());
        try (var input = Files.newInputStream(file, LinkOption.NOFOLLOW_LINKS)) {
            byte[] bytes = input.readNBytes(item.byteCount() + 1);
            if (bytes.length != item.byteCount() || !sha256(bytes).equals(item.sha256())) throw new Unavailable();
            return bytes;
        } catch (IOException e) {
            throw new Unavailable();
        }
    }

    private static String basename(String original) {
        if (original == null) return "";
        String name = original.substring(1 + Math.max(original.lastIndexOf('/'), original.lastIndexOf('\\')));
        name = name.replaceAll("\\p{Cc}", "");
        return name.substring(0, name.offsetByCodePoints(0, Math.min(255, name.codePointCount(0, name.length()))));
    }

    private static String sha256(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
