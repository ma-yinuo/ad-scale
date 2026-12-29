package org.adscale.reports;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.adscale.auth.RecordScopeMapper;
import org.apache.ibatis.annotations.MapKey;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;

@Mapper
interface ReportMapper {
    record Row(String recordId, String assessmentId, String patientId, String hospitalId,
               String scaleVersion, String ruleVersion, String origin, String sourceStatus,
               String assessedAt, String scaleCode, String status, long revision, Instant submittedAt) {
        Instant assessmentTime() {
            return OffsetDateTime.parse(assessedAt).toInstant();
        }

        boolean submitted() {
            return "PENDING_REVIEW".equals(status) || "APPROVED".equals(status);
        }
    }

    // assessment_date 已在创建和导入时按上海日历日写入，assessed_at 保留原时区偏移。
    @Select("""
            <script>
            SELECT r.record_id, a.assessment_id, a.patient_id, h.id AS hospital_id,
                   r.scale_version, r.rule_version, IF(x.id IS NULL,'LOCAL','IMPORT') AS origin,
                   JSON_UNQUOTE(JSON_EXTRACT(x.source_snapshot,'$.status')) AS source_status,
                   a.assessed_at, r.scale_code, r.status, r.revision,
                   (SELECT s.submitted_at FROM scale_submission s WHERE s.record_id=r.record_id
                    ORDER BY s.submitted_from_revision DESC LIMIT 1) AS submitted_at
            """ + RecordScopeMapper.RECORDS + """
            WHERE h.id IN
            <foreach collection="hospitals" item="id" open="(" separator="," close=")">#{id}</foreach>
            <if test="filter.patientId != null">AND a.patient_id=#{filter.patientId}</if>
            <if test="filter.from != null">AND a.assessment_date &gt;= #{filter.from}</if>
            <if test="filter.to != null">AND a.assessment_date &lt;= #{filter.to}</if>
            <if test="filter.scaleCode != null">AND r.scale_code=#{filter.scaleCode}</if>
            <if test="filter.status != null">AND r.status=#{filter.status}</if>
            </script>
            """)
    List<Row> candidates(Set<Long> hospitals, ReportFilter filter);

    record Answers(String recordId, String entries) {}

    @MapKey("recordId")
    @Select("""
            <script>
            SELECT r.record_id,
                   CASE WHEN r.status IN ('PENDING_REVIEW','APPROVED') THEN
                       (SELECT s.snapshot FROM scale_submission s WHERE s.record_id=r.record_id
                        ORDER BY s.submitted_from_revision DESC LIMIT 1)
                   ELSE r.draft END AS entries
            FROM scale_record r WHERE r.record_id IN
            <foreach collection="ids" item="id" open="(" separator="," close=")">#{id}</foreach>
            </script>
            """)
    Map<String, Answers> answers(List<String> ids);
}
