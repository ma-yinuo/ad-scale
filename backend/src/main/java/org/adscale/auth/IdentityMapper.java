package org.adscale.auth;

import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;

@Mapper
interface IdentityMapper {
    record User(long id, String displayName, String passwordHash, long sessionVersion) {}
    record Grant(String hospitalId, String patientId, String role, String actions, String scaleScope) {}

    @Select("SELECT id, display_name, password_hash, session_version FROM account WHERE enabled AND username=#{username}")
    User login(String username);

    @Select("SELECT display_name FROM account WHERE enabled AND id=#{id} AND session_version=#{version}")
    String activeName(long id, long version);

    record PatientScope(String hospitalId, String hospitalCode, String publicPatientId) {}
    record PatientProfile(java.time.LocalDate birthDate, long revision, String gender, String caseSource) {}

    @Select("""
        SELECT p.birth_date, p.revision, p.gender, p.case_source FROM patient p JOIN hospital h ON h.id=p.hospital_id
        WHERE p.id=#{id} AND h.enabled AND h.code=#{hospitalCode} AND p.public_patient_id=#{publicPatientId}
        """)
    PatientProfile patientProfile(long id, String hospitalCode, String publicPatientId);

    @Select("""
        SELECT h.id, h.code, p.public_patient_id
        FROM patient p JOIN hospital h ON p.hospital_id=h.id
        WHERE p.id=#{patientId} AND h.enabled
        """)
    PatientScope patientScope(long patientId);

    @Select("SELECT hospital_id FROM patient WHERE id=#{patientId}")
    String patientHospital(long patientId);

    @Select("""
        SELECT g.hospital_id, g.patient_id, g.role, g.actions, g.scale_scope
        FROM access_grant g JOIN hospital h ON h.id=g.hospital_id
        WHERE g.account_id=#{id} AND g.revoked_at IS NULL AND h.enabled
        """)
    List<Grant> grants(long id);
}
