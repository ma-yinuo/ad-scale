CREATE TABLE assessment (
    assessment_id VARCHAR(128) PRIMARY KEY,
    hospital_code VARCHAR(96) NOT NULL,
    patient_id VARCHAR(128) NOT NULL,
    public_patient_id VARCHAR(128) NOT NULL,
    assessed_at VARCHAR(40) NOT NULL,
    assessment_date DATE NOT NULL,
    created_by VARCHAR(128) NOT NULL,
    INDEX assessment_patient_idx (hospital_code, patient_id)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;

CREATE TABLE scale_record (
    record_id VARCHAR(128) PRIMARY KEY,
    assessment_id VARCHAR(128) NOT NULL,
    scale_code VARCHAR(64) NOT NULL,
    scale_version VARCHAR(32) NOT NULL,
    rule_version VARCHAR(64) NOT NULL,
    status ENUM('DRAFT', 'PENDING_REVIEW', 'RETURNED', 'APPROVED') NOT NULL,
    revision BIGINT NOT NULL DEFAULT 0 CHECK (revision >= 0),
    draft JSON NOT NULL,
    updated_by VARCHAR(128) NOT NULL,
    FOREIGN KEY (assessment_id) REFERENCES assessment (assessment_id)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;

CREATE TABLE scale_submission (
    submission_id VARCHAR(128) PRIMARY KEY,
    record_id VARCHAR(128) NOT NULL,
    submitted_from_revision BIGINT NOT NULL,
    snapshot JSON NOT NULL,
    submitted_by VARCHAR(128) NOT NULL,
    submitted_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    review_id VARCHAR(128),
    decision ENUM('APPROVE', 'RETURN'),
    reason VARCHAR(1000),
    reviewed_by VARCHAR(128),
    reviewed_at TIMESTAMP(6),
    UNIQUE (record_id, submitted_from_revision),
    FOREIGN KEY (record_id) REFERENCES scale_record (record_id)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;
