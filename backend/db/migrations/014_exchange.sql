-- T-021. Apply after 001-003 and 010-013. Keep local snapshots and public results untouched.
CREATE TABLE import_batch (
    batch_id CHAR(36) PRIMARY KEY,
    package_id VARCHAR(128) NOT NULL,
    source_hospital_code VARCHAR(32) NOT NULL,
    target_hospital_id BIGINT NOT NULL,
    dictionary_version VARCHAR(64) NOT NULL,
    format_version VARCHAR(32) NOT NULL,
    exported_at VARCHAR(40) NOT NULL,
    expected_rows INT NOT NULL CHECK (expected_rows BETWEEN 1 AND 100),
    imported_by BIGINT NOT NULL,
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    FOREIGN KEY (target_hospital_id) REFERENCES hospital(id),
    FOREIGN KEY (imported_by) REFERENCES account(id)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;

CREATE TABLE exchange_identity (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    source_hospital_code VARCHAR(32) NOT NULL,
    record_type ENUM('patient','assessment','scaleRecord') NOT NULL,
    source_id VARCHAR(128) NOT NULL,
    target_hospital_id BIGINT NOT NULL,
    local_id VARCHAR(128),
    content_hash CHAR(64) NOT NULL,
    source_snapshot JSON NOT NULL,
    first_batch_id CHAR(36) NOT NULL,
    UNIQUE (source_hospital_code, record_type, source_id),
    UNIQUE (record_type, local_id),
    FOREIGN KEY (target_hospital_id) REFERENCES hospital(id),
    FOREIGN KEY (first_batch_id) REFERENCES import_batch(batch_id)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;

CREATE TABLE exchange_conflict (
    conflict_id CHAR(36) PRIMARY KEY,
    identity_id BIGINT NOT NULL,
    existing_hash CHAR(64) NOT NULL,
    incoming_hash CHAR(64) NOT NULL,
    incoming_content JSON NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'OPEN',
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    UNIQUE (identity_id, incoming_hash),
    FOREIGN KEY (identity_id) REFERENCES exchange_identity(id)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;

CREATE TABLE import_row_result (
    batch_id CHAR(36) NOT NULL,
    row_no INT NOT NULL,
    result ENUM('CREATED','DUPLICATE','CONFLICT','ERROR') NOT NULL,
    report JSON NOT NULL,
    PRIMARY KEY (batch_id, row_no),
    FOREIGN KEY (batch_id) REFERENCES import_batch(batch_id)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;
