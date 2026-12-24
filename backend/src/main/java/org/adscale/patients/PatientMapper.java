package org.adscale.patients;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import org.apache.ibatis.annotations.*;

@Mapper
interface PatientMapper {
    String SCOPE = """
        FROM patient p JOIN hospital h ON h.id=p.hospital_id
        WHERE h.enabled AND EXISTS (
            SELECT 1 FROM access_grant g WHERE g.account_id=#{actor}
              AND g.hospital_id=p.hospital_id AND g.revoked_at IS NULL
              AND g.role IN ('STAFF','DOCTOR','FAMILY','DATA_MANAGER')
              AND (g.patient_id IS NULL OR g.patient_id=p.id)
              AND JSON_CONTAINS(g.actions, JSON_QUOTE('READ')))
        """;
    String FILTER = SCOPE + """
        AND (#{hospital} IS NULL OR p.hospital_id=#{hospital})
        AND (LOCATE(#{keyword},p.name)>0 OR LOCATE(#{keyword},p.local_no)>0)
        """;

    @Select("SELECT p.* " + SCOPE + " AND p.id=#{id}")
    Patient find(long actor, long id);

    @Select("SELECT p.* " + FILTER + " ORDER BY p.id LIMIT #{size} OFFSET #{offset}")
    List<Patient> list(long actor, Long hospital, String keyword, int size, long offset);

    @Select("SELECT COUNT(*) " + FILTER)
    long count(long actor, Long hospital, String keyword);

    @Insert("""
        INSERT INTO patient(hospital_id,local_no,name,gender,birth_date,id_card,address,phone_1,phone_2,wechat,case_source)
        VALUES(#{hospitalId},#{localNo},#{name},#{gender},#{birthDate},#{idCard},#{address},#{phone1},#{phone2},#{wechat},#{caseSource})
        """)
    @Options(useGeneratedKeys=true, keyProperty="id")
    int insert(Patient patient);

    record Created(String patientId, String hospitalId, String localNo, String name, String gender,
                   LocalDate birthDate, String caseSource, Instant createdAt, long revision) {}

    @Select("""
        SELECT id AS patient_id, hospital_id, local_no, name, gender, birth_date, case_source, created_at, revision
        FROM patient WHERE id=#{id} AND hospital_id=#{hospital}
        """)
    Created created(String id, String hospital);

    @Update("""
        UPDATE patient SET local_no=#{localNo}, name=#{name}, gender=#{gender}, birth_date=#{birthDate},
          id_card=#{idCard}, address=#{address}, phone_1=#{phone1}, phone_2=#{phone2}, wechat=#{wechat},
          case_source=#{caseSource}, revision=revision+1
        WHERE id=#{id} AND hospital_id=#{hospitalId} AND revision=#{revision}
        """)
    int update(Patient patient);

    @Insert("""
        INSERT INTO sensitive_access_log(account_id,patient_id,fields,request_id)
        VALUES(#{actor},#{id},JSON_ARRAY('id_card','address','phone_1','phone_2','wechat'),UUID())
        """)
    void audit(long actor, long id);
}
