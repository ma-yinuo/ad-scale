package org.adscale.attachments;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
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
    private static final RowMapper<Metadata> METADATA = (rs, row) -> new Metadata(
            rs.getString(1), rs.getString(2), rs.getString(3), rs.getInt(4), rs.getString(5));

    private final JdbcTemplate db;
    private final Path directory;

    public AttachmentStore(JdbcTemplate db, @Value("${ad-scale.upload-dir}") String directory) {
        if (directory.isBlank()) throw new IllegalArgumentException("Missing attachment directory");
        this.db = db;
        this.directory = Path.of(directory).toAbsolutePath().normalize();
    }

    public int countImages(String recordId) {
        return db.queryForObject("""
                SELECT (SELECT COUNT(*) FROM attachment WHERE record_id = ? AND media_type LIKE 'image/%')
                     + (SELECT COUNT(*) FROM mmse_evidence WHERE record_id = ?)
                """, Integer.class, recordId, recordId);
    }

    public int countAudio(String recordId) {
        return db.queryForObject("""
                SELECT COUNT(*) FROM attachment WHERE record_id = ? AND media_type LIKE 'audio/%'
                """, Integer.class, recordId);
    }

    public int countVideos(String recordId) {
        return db.queryForObject("""
                SELECT COUNT(*) FROM attachment WHERE record_id = ? AND media_type LIKE 'video/%'
                """, Integer.class, recordId);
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
                deleteFileOnCompletion(file, TransactionSynchronization.STATUS_ROLLED_BACK);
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
                """, METADATA, id, id).stream().findFirst();
    }

    public List<Metadata> forRecord(String recordId) {
        return db.query("""
                SELECT attachment_id, record_id, media_type, byte_count, sha256, uploaded_at
                FROM attachment WHERE record_id = ?
                UNION ALL
                SELECT attachment_id, record_id, media_type, byte_count, NULL, uploaded_at
                FROM mmse_evidence WHERE record_id = ?
                ORDER BY uploaded_at, attachment_id
                """, METADATA, recordId, recordId);
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public boolean discard(Metadata item) {
        if (item.sha256() == null) {
            return db.update("DELETE FROM mmse_evidence WHERE record_id = ? AND attachment_id = ?",
                    item.recordId(), item.id()) == 1;
        }
        int deleted = db.update("DELETE FROM attachment WHERE record_id = ? AND attachment_id = ?",
                item.recordId(), item.id());
        if (deleted == 0) return false;
        Path file = directory.resolve(UUID.fromString(item.id()).toString());
        deleteFileOnCompletion(file, TransactionSynchronization.STATUS_COMMITTED);
        return true;
    }

    private static void deleteFileOnCompletion(Path file, int expectedStatus) {
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCompletion(int status) {
                if (status != expectedStatus) return;
                try {
                    Files.deleteIfExists(file);
                } catch (IOException e) {
                    LoggerFactory.getLogger(AttachmentStore.class).warn("Attachment cleanup failed for {}", file.getFileName());
                }
            }
        });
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
