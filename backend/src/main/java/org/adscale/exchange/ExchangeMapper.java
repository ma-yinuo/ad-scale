package org.adscale.exchange;

import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import org.adscale.auth.RecordScopeMapper;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
interface ExchangeMapper {
    @Select("""
            <script>
            """ + RecordScopeMapper.BASE + """
            WHERE h.id IN
            <foreach collection="hospitals" item="id" open="(" separator="," close=")">#{id}</foreach>
            <if test="filter.recordId != null">AND r.record_id=#{filter.recordId}</if>
            <if test="filter.hospitalId != null">AND h.id=#{filter.hospitalId}</if>
            <if test="filter.patientId != null">AND a.patient_id=#{filter.patientId}</if>
            <if test="filter.scaleCode != null">AND r.scale_code=#{filter.scaleCode}</if>
            <if test="filter.status != null">AND r.status=#{filter.status}</if>
            <if test="filter.from != null">AND a.assessment_date &gt;= #{filter.from}</if>
            <if test="filter.to != null">AND a.assessment_date &lt;= #{filter.to}</if>
            ORDER BY a.assessment_date DESC, a.assessment_id, r.record_id
            </script>
            """)
    List<RecordScopeMapper.Row> exportRows(Set<String> hospitals, ExchangeExport.Filter filter);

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

    record Context(LocalDate day, Integer age, LocalDate birth) {}

    @Select("""
            SELECT a.assessment_date, a.age_at_assessment, p.birth_date
            FROM assessment a JOIN patient p ON p.id=a.patient_id WHERE a.assessment_id=#{assessment}
            """)
    Context context(String assessment);

    @Select("""
            SELECT record_id FROM scale_record WHERE assessment_id=#{assessment}
            AND scale_code=#{code} LIMIT 1 FOR UPDATE
            """)
    String existingScale(String assessment, String code);

    @Insert("""
            INSERT INTO exchange_conflict(conflict_id,identity_id,existing_hash,incoming_hash,existing_content,incoming_content)
            VALUES(#{conflict},#{identity.id},#{identity.hash},#{hash},#{identity.snapshot},#{snapshot})
            ON DUPLICATE KEY UPDATE conflict_id=conflict_id
            """)
    void conflict(String conflict, Identity identity, String hash, String snapshot);

    @Select("""
            SELECT conflict_id FROM exchange_conflict
            WHERE identity_id=#{id} AND incoming_hash=#{hash} AND status='OPEN' FOR UPDATE
            """)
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

    record Conflict(String conflictId, String sourceHospitalCode, String targetHospitalId,
                    String recordType, String sourceId, String localId, String existingContent,
                    String incomingContent, String status, String decision, String reason, String resolvedBy,
                    String resolvedAt, Long revision, String localStatus, String existingHash) {}

    @Select("""
            <script>
            SELECT c.conflict_id, x.source_hospital_code, x.target_hospital_id,
                   x.record_type, x.source_id, x.local_id, c.existing_content, c.incoming_content,
                   c.status, c.resolution, c.reason, c.resolved_by, c.resolved_at, r.revision, r.status AS local_status,
                   c.existing_hash
            FROM exchange_conflict c JOIN exchange_identity x ON x.id=c.identity_id
            JOIN hospital s ON s.code COLLATE utf8mb4_0900_bin=x.source_hospital_code AND s.enabled
            JOIN hospital t ON t.id=x.target_hospital_id AND t.enabled
            LEFT JOIN scale_record r ON x.record_type='scaleRecord' AND r.record_id=x.local_id
            WHERE s.id IN
            <foreach collection="hospitals" item="id" open="(" separator="," close=")">#{id}</foreach>
            AND t.id IN
            <foreach collection="hospitals" item="id" open="(" separator="," close=")">#{id}</foreach>
            <if test="target != null"> AND t.id=#{target}</if>
            <if test="status != null"> AND c.status=#{status}</if>
            <if test="conflict != null"> AND c.conflict_id=#{conflict}</if>
            ORDER BY c.created_at DESC, c.conflict_id
            </script>
            """)
    List<Conflict> conflicts(Set<String> hospitals, String target, String status, String conflict);

    record LockedConflict(String status, String existingHash) {}

    @Select("""
            SELECT status, existing_hash FROM exchange_conflict
            WHERE conflict_id=#{id} AND identity_id=#{identity} FOR UPDATE
            """)
    LockedConflict lockConflict(String id, long identity);

    @Update("""
            UPDATE exchange_identity SET content_hash=#{hash}, source_snapshot=#{snapshot}
            WHERE id=#{id}
            """)
    void accept(long id, String hash, String snapshot);

    @Update("""
            UPDATE exchange_conflict SET existing_hash=#{hash}, existing_content=#{content}
            WHERE identity_id=#{identity} AND status='OPEN' AND conflict_id<>#{conflict}
            """)
    int refreshOpenConflicts(long identity, String conflict, String hash, String content);

    @Update("""
            UPDATE exchange_conflict SET status='RESOLVED', resolution=#{decision}, reason=#{reason},
                resolved_by=#{actor}, resolved_at=CURRENT_TIMESTAMP(6) WHERE conflict_id=#{id} AND status='OPEN'
            """)
    int close(String id, String decision, String reason, String actor);
}
