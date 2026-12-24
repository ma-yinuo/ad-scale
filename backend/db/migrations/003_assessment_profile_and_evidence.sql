ALTER TABLE assessment
    ADD COLUMN profile_snapshot JSON,
    ADD COLUMN age_at_assessment SMALLINT;

ALTER TABLE scale_record
    ADD COLUMN reuse_sources JSON;

CREATE TABLE mmse_evidence (
    attachment_id CHAR(36) PRIMARY KEY,
    record_id VARCHAR(128) NOT NULL,
    media_type VARCHAR(32) NOT NULL,
    byte_count INT NOT NULL,
    content MEDIUMBLOB NOT NULL,
    uploaded_by VARCHAR(128) NOT NULL,
    uploaded_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    CHECK (media_type IN ('image/png','image/jpeg')),
    CHECK (byte_count BETWEEN 1 AND 1048576 AND byte_count = OCTET_LENGTH(content)),
    FOREIGN KEY (record_id) REFERENCES scale_record (record_id),
    INDEX mmse_evidence_record_idx (record_id)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;
