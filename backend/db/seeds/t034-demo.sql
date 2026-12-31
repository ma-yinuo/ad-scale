-- Local disposable demo database only. Same fictional password as the T-017 HTTP fixture.
START TRANSACTION;
INSERT INTO hospital(code, name) VALUES ('T034', '虚构试运行医院');
SET @demo_hospital = LAST_INSERT_ID();
INSERT INTO account(username, display_name, password_hash)
VALUES ('t034-doctor', '试运行医生', '{bcrypt}$2b$12$.j0MRklGs1XQ3Lg9bmPyrubnzK6sKXiJzPSgI9wFFTgNIVmYG/Z0u');
INSERT INTO access_grant(account_id, hospital_id, role, actions)
VALUES (LAST_INSERT_ID(), @demo_hospital, 'DOCTOR', '["READ","EDIT","ASSESS","SUBMIT","REVIEW","QUERY","STAT"]');
COMMIT;
