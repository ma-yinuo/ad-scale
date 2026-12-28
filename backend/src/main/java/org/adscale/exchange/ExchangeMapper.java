package org.adscale.exchange;

import java.time.LocalDate;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
interface ExchangeMapper {
    record Hospital(String id, String code) {}
    record PatientRow(String publicId, String localNo, String name, String gender, LocalDate birthDate,
                      String caseSource) {}
    record Identity(long id, String target, String localId, String hash, String snapshot) {}
    record Source(String code, String snapshot) {}
    record Parent(long id, String localId, String sourcePatientId) {}

    @Select("SELECT id, code FROM hospital WHERE enabled AND code COLLATE utf8mb4_0900_bin=#{code}")
    Hospital source(String code);

    @Select("SELECT id, code FROM hospital WHERE enabled AND id=#{id}")
    Hospital target(String id);

    @Select("""
            SELECT public_patient_id, local_no, name, gender, birth_date, case_source
            FROM patient WHERE id=#{id} AND hospital_id=#{hospital}
            """)
    PatientRow patient(String id, String hospital);

    @Select("""
            SELECT source_hospital_code, source_snapshot FROM exchange_identity
            WHERE record_type=#{type} AND local_id=#{local} AND target_hospital_id=#{target}
            """)
    Source original(String type, String local, String target);

    @Insert("""
            INSERT INTO import_batch(batch_id, package_id, source_hospital_code, target_hospital_id,
                                     format_version, dictionary_version, exported_at, imported_by, expected_rows)
            VALUES(#{batch},#{header.packageId},#{header.source},#{target},#{format},#{dictionary},
                   #{header.exportedAt},#{actor},#{expected})
            """)
    void batch(String batch, ExchangeFormat.Envelope header, String target, String format, String dictionary,
               String actor, int expected);

    @Insert("""
            INSERT INTO import_row_result(batch_id,row_no,result,report)
            VALUES(#{batch},#{number},#{result},#{report})
            """)
    void report(String batch, int number, String result, String report);

    // 唯一键上的无变更更新取得排他锁。已有行绝不替换快照或目标医院。
    @Insert("""
            INSERT INTO exchange_identity(source_hospital_code, record_type, source_id, target_hospital_id,
                                          content_hash, source_snapshot, first_batch_id)
            VALUES(#{source},#{type},#{id},#{target},#{hash},#{snapshot},#{batch})
            ON DUPLICATE KEY UPDATE id=id
            """)
    void reserve(String source, String type, String id, String target, String hash, String snapshot, String batch);

    @Select("""
            SELECT id,target_hospital_id,local_id,content_hash,source_snapshot FROM exchange_identity
            WHERE source_hospital_code=#{source} AND record_type=#{type} AND source_id=#{id} FOR UPDATE
            """)
    Identity locked(String source, String type, String id);

    @Update("UPDATE exchange_identity SET local_id=#{local} WHERE id=#{id} AND local_id IS NULL")
    int bind(long id, String local);

    @Select("""
            SELECT x.id, x.local_id, x.source_snapshot->>'$.sourcePatientId' AS source_patient_id
            FROM exchange_identity x WHERE x.source_hospital_code=#{source}
            AND x.record_type=#{type} AND x.source_id=#{id} AND x.target_hospital_id=#{target}
            FOR SHARE
            """)
    Parent parent(String source, String type, String id, String target);

    @Select("SELECT EXISTS(SELECT 1 FROM exchange_conflict WHERE identity_id=#{id} AND status='OPEN')")
    boolean disputed(long id);

    @Select("""
            SELECT a.assessment_id FROM assessment a
            JOIN hospital h ON h.code COLLATE utf8mb4_0900_bin=a.hospital_code AND h.enabled
            JOIN patient p ON p.hospital_id=h.id
                AND CAST(p.id AS CHAR CHARACTER SET utf8mb4) COLLATE utf8mb4_0900_bin=a.patient_id
                AND CONVERT(p.public_patient_id USING utf8mb4) COLLATE utf8mb4_0900_bin=a.public_patient_id
            WHERE a.assessment_id=#{id} AND a.patient_id=#{patient} AND h.id=#{target}
            FOR UPDATE OF a FOR SHARE OF h, p
            """)
    String lockAssessment(String id, String patient, String target);

    @Select("""
            SELECT record_id FROM scale_record WHERE assessment_id=#{assessment}
            AND scale_code=#{code} LIMIT 1 FOR UPDATE
            """)
    String existingScale(String assessment, String code);

    @Insert("""
            INSERT INTO exchange_conflict(conflict_id,identity_id,existing_hash,incoming_hash,incoming_content)
            VALUES(#{conflict},#{identity.id},#{identity.hash},#{hash},#{snapshot})
            ON DUPLICATE KEY UPDATE conflict_id=conflict_id
            """)
    void conflict(String conflict, Identity identity, String hash, String snapshot);

    @Select("SELECT conflict_id FROM exchange_conflict WHERE identity_id=#{id} AND incoming_hash=#{hash} FOR UPDATE")
    String conflictId(long id, String hash);

    @Select("""
            SELECT EXISTS(SELECT 1 FROM patient WHERE hospital_id=#{target}
                          AND name=#{profile.name} AND birth_date=#{profile.birthDate})
            """)
    boolean possibleMatch(String target, ExchangeFormat.Profile profile);

    @Insert("""
            INSERT INTO patient(hospital_id,local_no,name,gender,birth_date,case_source)
            VALUES(#{target},#{localNo},#{profile.name},#{profile.gender},#{profile.birthDate},#{profile.caseSource})
            """)
    void insertPatient(String target, String localNo, ExchangeFormat.Profile profile);

    @Select("SELECT LAST_INSERT_ID()")
    String patientId();
}
