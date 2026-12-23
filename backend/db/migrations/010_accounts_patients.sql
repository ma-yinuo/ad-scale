CREATE TABLE hospital (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    code VARCHAR(32) NOT NULL UNIQUE,
    name VARCHAR(128) NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE account (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    username VARCHAR(64) NOT NULL UNIQUE,
    display_name VARCHAR(100) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE patient (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    hospital_id BIGINT NOT NULL,
    local_no VARCHAR(64) NOT NULL,
    name VARCHAR(100) NOT NULL,
    gender VARCHAR(20),
    birth_date DATE,
    id_card VARCHAR(32),
    address VARCHAR(255),
    phone_1 VARCHAR(32),
    phone_2 VARCHAR(32),
    wechat VARCHAR(64),
    case_source VARCHAR(64),
    revision BIGINT NOT NULL DEFAULT 0,
    created_at DATETIME(3) DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE (hospital_id, local_no),
    UNIQUE (hospital_id, id),
    INDEX (hospital_id, name),
    FOREIGN KEY (hospital_id) REFERENCES hospital(id)
);

CREATE TABLE access_grant (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    account_id BIGINT NOT NULL,
    hospital_id BIGINT NOT NULL,
    patient_id BIGINT,
    role VARCHAR(32) NOT NULL,
    actions JSON NOT NULL,
    scale_scope JSON,
    granted_by BIGINT,
    granted_at DATETIME(3) DEFAULT CURRENT_TIMESTAMP(3),
    revoked_at DATETIME(3),
    CHECK (role IN ('SYS_ADMIN','STAFF','DOCTOR','FAMILY','DATA_MANAGER')),
    CHECK ((role='FAMILY' AND patient_id IS NOT NULL AND scale_scope IS NOT NULL)
        OR (role<>'FAMILY' AND patient_id IS NULL)),
    CHECK (JSON_TYPE(actions)='ARRAY'),
    INDEX (account_id, revoked_at, hospital_id),
    FOREIGN KEY (account_id) REFERENCES account(id),
    FOREIGN KEY (granted_by) REFERENCES account(id),
    FOREIGN KEY (hospital_id) REFERENCES hospital(id),
    FOREIGN KEY (hospital_id, patient_id) REFERENCES patient(hospital_id, id)
);

CREATE TABLE sensitive_access_log (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    account_id BIGINT NOT NULL,
    patient_id BIGINT NOT NULL,
    fields JSON NOT NULL,
    accessed_at DATETIME(3) DEFAULT CURRENT_TIMESTAMP(3),
    request_id CHAR(36) NOT NULL,
    FOREIGN KEY (account_id) REFERENCES account(id),
    FOREIGN KEY (patient_id) REFERENCES patient(id)
);
