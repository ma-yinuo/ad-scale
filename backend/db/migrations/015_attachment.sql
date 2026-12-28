-- The record FK determines assessment, hospital and patient. The UUID is the
-- relative file name under AD_SCALE_UPLOAD_DIR. Keep 003 for legacy reads.
CREATE TABLE attachment (
    attachment_id CHAR(36) PRIMARY KEY,
    record_id VARCHAR(128) NOT NULL,
    original_name VARCHAR(255) NOT NULL,
    media_type VARCHAR(32) NOT NULL,
    byte_count INT NOT NULL,
    sha256 CHAR(64) NOT NULL,
    uploaded_by VARCHAR(128) NOT NULL,
    uploaded_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    CHECK (media_type IN ('image/png','image/jpeg')),
    CHECK (byte_count BETWEEN 1 AND 1048576),
    FOREIGN KEY (record_id) REFERENCES scale_record (record_id),
    INDEX attachment_record_idx (record_id)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;
