package org.adscale.auth;

import java.time.Instant;
import java.util.List;
import org.apache.ibatis.annotations.*;

@Mapper
interface ManagementMapper {
    record Hospital(String hospitalId, String code, String name, boolean enabled) {}
    record Account(String accountId, String username, String displayName, boolean enabled) {}
    record GrantRow(String grantId, String accountId, String hospitalId, String patientId, String role,
                    String actions, String scaleScope, String grantedBy, Instant grantedAt, Instant revokedAt) {}

    @Select("SELECT id,code,name,enabled FROM hospital ORDER BY id LIMIT #{size} OFFSET #{offset}")
    List<Hospital> hospitals(long offset, int size);

    @Select("SELECT COUNT(*) FROM hospital")
    long hospitalCount();

    @Insert("INSERT INTO hospital(code,name) VALUES(#{code},#{name})")
    void createHospital(String code, String name);

    @Select("SELECT id,username,display_name,enabled FROM account ORDER BY id LIMIT #{size} OFFSET #{offset}")
    List<Account> accounts(long offset, int size);

    @Select("SELECT COUNT(*) FROM account")
    long accountCount();

    @Insert("INSERT INTO account(username,display_name,password_hash) VALUES(#{username},#{name},#{hash})")
    void createAccount(String username, String name, String hash);

    @Update("""
            UPDATE account SET display_name=COALESCE(#{name},display_name),
              session_version=session_version + IF(#{enabled}=0,1,0),
              enabled=COALESCE(#{enabled},enabled)
            WHERE id=#{id}
            """)
    int changeAccount(long id, String name, Boolean enabled);

    @Select("SELECT LAST_INSERT_ID()")
    String insertedId();

    @Select("SELECT EXISTS(SELECT 1 FROM hospital WHERE id=#{id} AND enabled)")
    boolean hospitalActive(long id);

    @Select("SELECT EXISTS(SELECT 1 FROM account WHERE id=#{id} AND enabled)")
    boolean accountActive(long id);

    String GRANT_COLUMNS = """
            SELECT g.id,g.account_id,g.hospital_id,g.patient_id,g.role,g.actions,g.scale_scope,
                   g.granted_by,g.granted_at,g.revoked_at
            """;
    String GRANT_FILTER = """
            FROM access_grant g WHERE (#{hospital} IS NULL OR g.hospital_id=#{hospital})
              AND (#{patient} IS NULL OR g.patient_id=#{patient})
              AND (#{admin} OR (g.role='FAMILY' AND EXISTS (
                  SELECT 1 FROM access_grant staff JOIN hospital h ON h.id=staff.hospital_id
                  WHERE staff.account_id=#{actor} AND staff.hospital_id=g.hospital_id AND h.enabled
                    AND staff.role IN ('STAFF','DOCTOR') AND staff.revoked_at IS NULL
                    AND staff.patient_id IS NULL AND staff.scale_scope IS NULL
                    AND JSON_CONTAINS(staff.actions,JSON_ARRAY('READ','GRANT')))))
            """;

    @Select(GRANT_COLUMNS + GRANT_FILTER + " ORDER BY g.id DESC LIMIT #{size} OFFSET #{offset}")
    List<GrantRow> grants(long actor, boolean admin, Long hospital, Long patient, long offset, int size);

    @Select("SELECT COUNT(*) " + GRANT_FILTER)
    long grantCount(long actor, boolean admin, Long hospital, Long patient);

    @Select(GRANT_COLUMNS + " FROM access_grant g WHERE g.id=#{id} FOR UPDATE")
    GrantRow lockGrant(long id);

    @Insert("""
            INSERT INTO access_grant(account_id,hospital_id,patient_id,role,actions,scale_scope,granted_by)
            VALUES(#{account},#{hospital},#{patient},#{role},#{actions},#{scope},#{actor})
            """)
    void grant(long account, long hospital, Long patient, String role, String actions, String scope, long actor);

    @Update("UPDATE access_grant SET revoked_at=UTC_TIMESTAMP(3) WHERE id=#{id} AND revoked_at IS NULL")
    void revoke(long id);
}
