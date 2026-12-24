CREATE TABLE IF NOT EXISTS t013_assessment (
    assessment_id CHAR(36) PRIMARY KEY,
    patient_id VARCHAR(40) NOT NULL,
    assessed_at DATETIME(3) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS t013_scale_record (
    record_id CHAR(36) PRIMARY KEY,
    assessment_id CHAR(36) NOT NULL UNIQUE,
    scale_code VARCHAR(32) NOT NULL,
    scale_version VARCHAR(12) NOT NULL,
    rule_version VARCHAR(48) NOT NULL,
    revision INT NOT NULL,
    FOREIGN KEY (assessment_id) REFERENCES t013_assessment (assessment_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS t013_answer (
    record_id CHAR(36) NOT NULL,
    field_id VARCHAR(48) NOT NULL,
    occurrence_key VARCHAR(16) NOT NULL,
    answer_state VARCHAR(24) NOT NULL,
    number_value INT NULL,
    text_value VARCHAR(2000) NULL,
    PRIMARY KEY (record_id, field_id, occurrence_key),
    FOREIGN KEY (record_id) REFERENCES t013_scale_record (record_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS t013_answer_event (
    event_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    record_id CHAR(36) NOT NULL,
    revision INT NOT NULL,
    field_id VARCHAR(48) NOT NULL,
    occurrence_key VARCHAR(16) NOT NULL,
    previous_state VARCHAR(24) NOT NULL,
    previous_number INT NULL,
    previous_text VARCHAR(2000) NULL,
    next_state VARCHAR(24) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (record_id) REFERENCES t013_scale_record (record_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
