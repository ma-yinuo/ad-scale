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
