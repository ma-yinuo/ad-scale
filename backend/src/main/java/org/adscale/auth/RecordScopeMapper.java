package org.adscale.auth;

import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface RecordScopeMapper {
    record Row(String hospitalId, String patientId, String assessmentId, String assessedAt,
               String recordId, String scaleCode, String status, String origin,
               String scaleVersion, String ruleVersion, long revision, String latestSubmissionId) {}

    // 院内编号和公共患者标识均须匹配。来源只由导入事务登记。
    String RECORDS = """
            FROM assessment a JOIN scale_record r ON r.assessment_id=a.assessment_id
            JOIN hospital h ON h.code COLLATE utf8mb4_0900_bin=a.hospital_code AND h.enabled
            JOIN patient p ON p.hospital_id=h.id
                AND CAST(p.id AS CHAR CHARACTER SET utf8mb4) COLLATE utf8mb4_0900_bin=a.patient_id
                AND CONVERT(p.public_patient_id USING utf8mb4) COLLATE utf8mb4_0900_bin=a.public_patient_id
            LEFT JOIN exchange_identity x ON x.record_type='scaleRecord'
                AND x.local_id=r.record_id AND x.target_hospital_id=h.id
            """;

    String BASE = """
            SELECT h.id, a.patient_id, a.assessment_id, a.assessed_at,
                   r.record_id, r.scale_code, r.status, IF(x.id IS NULL,'LOCAL','IMPORT') AS origin,
                   r.scale_version, r.rule_version, r.revision,
                   (SELECT s.submission_id FROM scale_submission s WHERE s.record_id=r.record_id
                    ORDER BY s.submitted_from_revision DESC LIMIT 1) AS latest_submission_id
            """ + RECORDS;

    @Select(BASE + " WHERE r.record_id=#{recordId}")
    Row find(String recordId);

    @Select(BASE + """
            WHERE p.id=#{patientId} AND h.id=#{hospitalId}
            ORDER BY a.assessment_id, r.record_id
            """)
    List<Row> history(long patientId, long hospitalId);

    @Select("""
            SELECT COUNT(*)=4 FROM information_schema.tables
            WHERE table_schema=DATABASE() AND table_name IN ('assessment','scale_record','scale_submission','exchange_identity')
            """)
    boolean available();
}
