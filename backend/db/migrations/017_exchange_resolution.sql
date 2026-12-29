-- T-026. Apply with imports paused. T-021 kept the accepted version in exchange_identity.
ALTER TABLE exchange_conflict
    ADD COLUMN existing_content JSON,
    ADD COLUMN resolution ENUM('KEEP_EXISTING','ACCEPT_INCOMING'),
    ADD COLUMN reason VARCHAR(1000),
    ADD COLUMN resolved_by BIGINT,
    ADD COLUMN resolved_at TIMESTAMP(6) NULL,
    ADD FOREIGN KEY (resolved_by) REFERENCES account(id);

UPDATE exchange_conflict c JOIN exchange_identity x ON x.id=c.identity_id
SET c.existing_content=x.source_snapshot WHERE c.existing_hash=x.content_hash;

ALTER TABLE exchange_conflict MODIFY existing_content JSON NOT NULL;

-- 同一来源来件只在未决期间去重；决议后再次导入同一内容会登记新的待处理冲突，保留历史决议。
ALTER TABLE exchange_conflict
    DROP INDEX identity_id,
    ADD COLUMN open_incoming_hash CHAR(64) GENERATED ALWAYS AS (IF(status='OPEN', incoming_hash, NULL)) STORED,
    ADD UNIQUE KEY uq_exchange_conflict_open (identity_id, open_incoming_hash);
