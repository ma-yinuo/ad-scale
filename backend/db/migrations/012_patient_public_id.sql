-- 院内稳定的脱敏标识。已有档案逐行补齐，新档案由数据库生成，不随院内编号修改。
ALTER TABLE patient ADD COLUMN public_patient_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin;
UPDATE patient SET public_patient_id = HEX(RANDOM_BYTES(16)) WHERE public_patient_id IS NULL;
ALTER TABLE patient
    MODIFY public_patient_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin
        NOT NULL DEFAULT (HEX(RANDOM_BYTES(16))),
    ADD UNIQUE KEY uq_patient_public (hospital_id, public_patient_id);
