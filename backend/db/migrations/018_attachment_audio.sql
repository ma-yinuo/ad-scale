-- T-024 speech extension. Leave any experimental voice_recording rows and files untouched.
-- Replace only the two checks from 015 or the previous draft of 018.
-- Keep DROP and ADD in one atomic MySQL 8 ALTER, including on a retry.
SET @attachment_checks = (
    SELECT GROUP_CONCAT(CONCAT('DROP CHECK `', CONSTRAINT_NAME, '`') SEPARATOR ', ')
    FROM information_schema.TABLE_CONSTRAINTS
    WHERE CONSTRAINT_SCHEMA = DATABASE()
      AND TABLE_NAME = 'attachment'
      AND CONSTRAINT_TYPE = 'CHECK'
      AND CONSTRAINT_NAME IN ('attachment_chk_1', 'attachment_chk_2',
                              'attachment_media_type_check', 'attachment_byte_count_check')
);
SET @attachment_check_sql = CONCAT('ALTER TABLE attachment ',
    IFNULL(CONCAT(@attachment_checks, ', '), ''),
    'ADD CONSTRAINT attachment_media_type_check CHECK (
        media_type IN (''image/png'',''image/jpeg'',''audio/webm'',''audio/ogg'',''audio/mp4'',''audio/wav'',''audio/mpeg'')),
     ADD CONSTRAINT attachment_byte_count_check CHECK (
        byte_count BETWEEN 1 AND IF(media_type IN (''image/png'',''image/jpeg''), 1048576, 20971520))');
PREPARE attachment_check_statement FROM @attachment_check_sql;
EXECUTE attachment_check_statement;
DEALLOCATE PREPARE attachment_check_statement;
