CREATE TABLE scale_record_change (
    record_id VARCHAR(128) NOT NULL,
    revision BIGINT NOT NULL CHECK (revision > 0),
    operation ENUM('SAVE', 'SUBMIT', 'RETURN', 'APPROVE') NOT NULL,
    actor_id VARCHAR(128) NOT NULL,
    previous_status ENUM('DRAFT', 'PENDING_REVIEW', 'RETURNED', 'APPROVED') NOT NULL,
    current_status ENUM('DRAFT', 'PENDING_REVIEW', 'RETURNED', 'APPROVED') NOT NULL,
    submission_id VARCHAR(128),
    previous_fields JSON NOT NULL,
    current_fields JSON NOT NULL,
    changed_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (record_id, revision),
    FOREIGN KEY (record_id) REFERENCES scale_record (record_id),
    FOREIGN KEY (submission_id) REFERENCES scale_submission (submission_id)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;
