package org.adscale.exchange;

import java.security.Principal;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.Set;

import org.adscale.auth.AccessGuard;
import org.adscale.auth.AccessGuard.Failure;
import org.adscale.exchange.ExchangeFormat.Invalid;
import org.adscale.exchange.ExchangeFormat.Row;
import org.adscale.exchange.ExchangeMapper.Hospital;
import org.adscale.records.ExchangeRecords;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Service
class ExchangeService {
    private static final int MAX_ROW_ATTEMPTS = 3;
    private final AccessGuard guard;
    private final ExchangeMapper db;
    private final ExchangeFormat format;
    private final ExchangeRecords records;
    private final TransactionTemplate transaction;
    private final JsonMapper json;

    ExchangeService(AccessGuard guard, ExchangeMapper db, ExchangeFormat format, ExchangeRecords records,
                    TransactionTemplate transaction, JsonMapper json) {
        this.guard = guard;
        this.db = db;
        this.format = format;
        this.records = records;
        this.transaction = transaction;
        this.json = json;
    }

    private record ParentKey(String type, String id) {}

    // 同包声明过的父项必须全部成功，不能在乱序、冲突或校验失败时退回库中的旧关联。
    private record Batch(String id, String source, Hospital target, String actor, Map<ParentKey, Integer> pending) {
        static Map<ParentKey, Integer> declarations(JsonNode rows) {
            var counts = new HashMap<ParentKey, Integer>();
            for (var item : rows) {
                var type = item.path("recordType");
                if (!type.isString()) continue;
                String key = switch (type.asString()) {
                    case "patient" -> "sourcePatientId";
                    case "assessment" -> "sourceAssessmentId";
                    default -> null;
                };
                if (key != null && item.path(key).isString()) {
                    counts.merge(new ParentKey(type.asString(), item.get(key).asString()), 1, Integer::sum);
                }
            }
            return counts;
        }

        void accepted(Row row) {
            pending.computeIfPresent(new ParentKey(row.type(), row.id()), (key, count) -> count - 1);
        }
    }

    Map<String, Object> receive(Principal principal, String targetId, byte[] bytes) {
        var actor = guard.current(principal);
        var hospitals = importHospitals(actor);
        var header = ExchangeFormat.parse(bytes);
        var source = db.source(header.source());
        if (source == null || !hospitals.contains(source.id()) || !hospitals.contains(targetId)
                || source.id().equals(targetId)) throw new Failure(403, "IMPORT_SCOPE_DENIED");
        var target = db.target(targetId);
        if (target == null) throw new Failure(403, "IMPORT_SCOPE_DENIED");
        var batch = new Batch(UUID.randomUUID().toString(), source.code(), target, actor.accountId(),
                Batch.declarations(header.rows()));
        db.batch(batch.id(), header, targetId, ExchangeFormat.FORMAT, ExchangeFormat.DICTIONARY,
                actor.accountId(), header.rows().size());

        var rows = new ArrayList<Map<String, Object>>();
        for (var item : header.rows()) {
            rows.add(process(batch, rows.size() + 1, item));
        }
        return Map.of("batchId", batch.id(), "rows", rows, "created", count(rows, "CREATED"),
                "duplicate", count(rows, "DUPLICATE"), "conflict", count(rows, "CONFLICT"), "error", count(rows, "ERROR"));
    }

    private static long count(List<Map<String, Object>> rows, String result) {
        return rows.stream().filter(row -> result.equals(row.get("result"))).count();
    }

    private Map<String, Object> process(Batch batch, int number, JsonNode input) {
        // 在事务之外重试，避免沿用已经回滚的本地 ID、冲突编号或父项确认。
        for (int attempt = 1; ; attempt++) {
            try {
                return processOnce(batch, number, input);
            } catch (PessimisticLockingFailureException locked) {
                if (attempt < MAX_ROW_ATTEMPTS) continue;
                Map<String, Object> report = Map.of("rowNo", number, "result", "ERROR",
                        "fieldErrors", List.of(Map.of("code", "ROW_LOCK_CONFLICT", "path", "/records",
                                "message", "并发写入冲突，请稍后重传该行")));
                log(batch, number, report);
                return report;
            }
        }
    }

    private Map<String, Object> processOnce(Batch batch, int number, JsonNode input) {
        var report = new LinkedHashMap<String, Object>();
        report.put("rowNo", number);
        Row row;
        try {
            row = format.normalize(input);
        } catch (Invalid invalid) {
            reportInvalid(report, invalid);
            var link = ExchangeFormat.assessmentLink(input);
            transaction.executeWithoutResult(tx -> {
                if (link != null) recordInvalidLink(batch, link, report);
                log(batch, number, report);
            });
            return report;
        } catch (ExchangeRecords.Invalid invalid) {
            reportInvalid(report, invalid);
            log(batch, number, report);
            return report;
        }
        report.put("identityKey", row.identity(batch.source()));
        try {
            transaction.executeWithoutResult(tx -> {
                apply(batch, row, report);
                log(batch, number, report);
            });
            if ("CREATED".equals(report.get("result")) || "DUPLICATE".equals(report.get("result"))) {
                batch.accepted(row);
            }
        } catch (ExchangeRecords.Invalid invalid) {
            reportInvalid(report, invalid);
            log(batch, number, report);
        } catch (Invalid invalid) {
            reportInvalid(report, invalid);
            log(batch, number, report);
        }
        return report;
    }

    private void recordInvalidLink(Batch batch, ExchangeFormat.AssessmentLink link, Map<String, Object> report) {
        // 只核对本院已有绑定，不为无效行占用源身份。
        var identity = db.locked(batch.source(), "assessment", link.sourceAssessmentId());
        if (identity == null || identity.localId() == null || !batch.target().id().equals(identity.target())
                || link.sourcePatientId().equals(json.readTree(identity.snapshot()).get("sourcePatientId").asString())) {
            return;
        }
        JsonNode snapshot = json.valueToTree(link);
        report.put("conflictId", conflict(identity, ExchangeFormat.hash(snapshot), json.writeValueAsString(snapshot)));
    }

    private void log(Batch batch, int number, Map<String, Object> report) {
        db.report(batch.id(), number, report.get("result").toString(), json.writeValueAsString(report));
    }

    private static void reportInvalid(Map<String, Object> report, ExchangeRecords.Invalid invalid) {
        var issue = new LinkedHashMap<String, Object>();
        issue.put("code", invalid.getMessage());
        issue.put("fieldId", invalid.fieldId);
        issue.put("path", invalid.fieldId == null ? "/scaleVersion" : "/answers");
        issue.put("message", "请核对量表版本、字段和必填规则");
        report.put("fieldErrors", List.of(issue));
        report.put("result", "ERROR");
    }

    private static void reportInvalid(Map<String, Object> report, Invalid invalid) {
        report.put("result", "ERROR");
        report.put("fieldErrors", List.of(Map.of("code", invalid.getMessage(), "path", invalid.path,
                "message", "请检查记录格式和来源关联")));
    }

    private String conflict(ExchangeMapper.Identity identity, String hash, String snapshot) {
        db.conflict(UUID.randomUUID().toString(), identity, hash, snapshot);
        return db.conflictId(identity.id(), hash);
    }

    private void apply(Batch batch, Row row, Map<String, Object> report) {
        String target = batch.target().id();
        String hash = ExchangeFormat.hash(row.snapshot());
        String snapshot = json.writeValueAsString(row.snapshot());
        db.reserve(batch.source(), row.type(), row.id(), target, hash, snapshot, batch.id());
        var identity = db.locked(batch.source(), row.type(), row.id());
        if (!target.equals(identity.target())) throw new Invalid("SOURCE_SCOPE_MISMATCH", "/records");

        String local = identity.localId();
        String parent = null;
        if ("assessment".equals(row.type())) {
            String patientId = row.snapshot().get("sourcePatientId").asString();
            try {
                parent = parent(batch, "patient", patientId, "/sourcePatientId");
            } catch (Invalid invalid) {
                // 已绑定的评估改指尚未接收的患者时，保留归属争议，防止下一批单传量表误挂。
                if (local == null || patientId.equals(json.readTree(identity.snapshot()).get("sourcePatientId").asString())) {
                    throw invalid;
                }
                reportInvalid(report, invalid);
                report.put("conflictId", conflict(identity, hash, snapshot));
                return;
            }
        } else if ("scaleRecord".equals(row.type())) {
            parent = parent(batch, "assessment", row.snapshot().get("sourceAssessmentId").asString(), "/sourceAssessmentId");
        }
        if (row.draft() != null && (local == null || !identity.hash().equals(hash))) {
            validateContext(parent, row);
        }
        if (local == null) {
            local = create(batch, row, parent, report);
            if (db.bind(identity.id(), local) != 1) throw new IllegalStateException("Source already bound");
            report.put("result", "CREATED");
        } else if (identity.hash().equals(hash)) {
            report.put("result", "DUPLICATE");
        } else {
            report.put("result", "CONFLICT");
            report.put("conflictId", conflict(identity, hash, snapshot));
        }
        report.put("localId", local);
        if (row.draft() != null) {
            report.put("origin", "IMPORT");
            report.put("sourceStatus", json.readTree(identity.snapshot()).get("status"));
        }
    }

    private String parent(Batch batch, String type, String id, String path) {
        Integer pending = batch.pending().get(new ParentKey(type, id));
        if (pending != null && pending > 0) throw new Invalid("PARENT_NOT_ACCEPTED", path);
        var parent = db.parent(batch.source(), type, id, batch.target().id());
        if (parent == null || parent.localId() == null) throw new Invalid("MISSING_PARENT", path);
        // 即使省略评估，也要从已接收的评估快照追溯患者。先锁定整条关联，再读取冲突状态。
        if ("assessment".equals(type)) {
            String patient = parent(batch, "patient", parent.sourcePatientId(), "/sourcePatientId");
            if (db.lockAssessment(parent.localId(), patient, batch.target().id()) == null) {
                throw new Invalid("MISSING_PARENT", path);
            }
        }
        // 仅当前批次已核对的快照可放行，其他批次仍以未决冲突为准。
        if (pending == null && db.disputed(parent.id())) throw new Invalid("PARENT_NOT_ACCEPTED", path);
        return parent.localId();
    }

    private String create(Batch batch, Row row, String parent, Map<String, Object> report) {
        String target = batch.target().id();
        String id = UUID.randomUUID().toString();
        switch (row.type()) {
            case "patient" -> {
                var profile = json.treeToValue(row.snapshot().get("patient"), ExchangeFormat.Profile.class);
                if (profile.birthDate() != null && db.possibleMatch(target, profile)) {
                    report.put("warning", "POSSIBLE_SAME_PERSON");
                }
                // 源院编号仅随源快照留存，避免把同名或同号者合并到接收院既有档案。
                db.insertPatient(target, "IMP-" + id, profile);
                return db.patientId();
            }
            case "assessment" -> {
                var patient = db.patient(parent, target);
                if (patient == null) throw new Invalid("MISSING_PARENT", "/sourcePatientId");
                var at = OffsetDateTime.parse(row.snapshot().get("assessedAt").asString());
                records.createAssessment(id, parent, at, batch.target().code(), patient.publicId(),
                        patient.birthDate(), batch.actor());
            }
            case "scaleRecord" -> {
                // 与创建评估时的校验一致，同次评估不能重复选择同一种量表。
                if (db.existingScale(parent, row.snapshot().get("scaleCode").asString()) != null) {
                    throw new Invalid("DUPLICATE_SCALE", "/scaleCode");
                }
                records.createDraft(parent, id, row.draft(), batch.actor());
            }
            default -> throw new Invalid("/recordType");
        }
        return id;
    }

    private void validateContext(String assessment, Row row) {
        var context = db.context(assessment);
        records.validateContext(assessment, row.draft(), context.day(), context.age(), context.birth());
    }

    private Set<String> importHospitals(AccessGuard.Actor actor) {
        if (actor.grants().stream().noneMatch(g -> g.permits("IMPORT"))) throw new Failure(403, "FORBIDDEN");
        return guard.hospitalFilter(actor, "IMPORT");
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> conflicts(Principal principal, String target, String status) {
        var hospitals = importHospitals(guard.current(principal));
        if (target != null && !hospitals.contains(target)) throw new Failure(403, "IMPORT_SCOPE_DENIED");
        if (status != null && !Set.of("OPEN", "RESOLVED").contains(status)) throw new Failure(400, "INVALID_REQUEST");
        if (hospitals.isEmpty()) return List.of();
        return db.conflicts(hospitals, target, status, null).stream().map(this::view).toList();
    }

    private Map<String, Object> view(ExchangeMapper.Conflict row) {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("conflictId", row.conflictId());
        result.put("sourceHospitalCode", row.sourceHospitalCode());
        result.put("targetHospitalId", row.targetHospitalId());
        result.put("recordType", row.recordType());
        result.put("sourceId", row.sourceId());
        result.put("localId", row.localId());
        result.put("existingContent", json.readTree(row.existingContent()));
        result.put("incomingContent", json.readTree(row.incomingContent()));
        result.put("status", row.status());
        result.put("revision", row.revision());
        result.put("localStatus", row.localStatus());
        result.put("decision", row.decision());
        result.put("reason", row.reason());
        result.put("resolvedBy", row.resolvedBy());
        result.put("resolvedAt", row.resolvedAt());
        return result;
    }

    static class InvalidResolution extends RuntimeException {
        InvalidResolution(String path) { super(path); }
    }

    @Transactional
    public Map<String, Object> resolve(Principal principal, String id, JsonNode request) {
        var actor = guard.current(principal);
        var hospitals = importHospitals(actor);
        if (hospitals.isEmpty()) throw new Failure(403, "IMPORT_SCOPE_DENIED");
        var conflict = db.conflicts(hospitals, null, null, id).stream().findFirst()
                .orElseThrow(() -> new Failure(404, "NOT_FOUND"));
        String decision = request.path("decision").asString("");
        if (!Set.of("KEEP_EXISTING", "ACCEPT_INCOMING").contains(decision)) throw new InvalidResolution("/decision");
        if (!request.path("reason").isString()) throw new InvalidResolution("/reason");
        String reason = request.get("reason").asString().strip();
        if (reason.isEmpty() || reason.length() > 1000) throw new InvalidResolution("/reason");

        // 与导入保持相同的锁顺序。等锁后重新读取冲突状态、基线和当前源快照。
        var identity = db.locked(conflict.sourceHospitalCode(), conflict.recordType(), conflict.sourceId());
        var locked = db.lockConflict(id, identity.id());
        if (locked == null || !"OPEN".equals(locked.status())) throw new Failure(409, "STATE_CONFLICT");
        Map<String, Object> result = new LinkedHashMap<>();
        if ("ACCEPT_INCOMING".equals(decision)) {
            if (!"scaleRecord".equals(conflict.recordType())) throw new InvalidResolution("/decision");
            if (!identity.hash().equals(locked.existingHash())) throw new Failure(409, "STATE_CONFLICT");
            var revision = request.path("expectedRevision");
            if (!revision.isIntegralNumber() || !revision.canConvertToLong() || revision.asLong() < 0) {
                throw new InvalidResolution("/expectedRevision");
            }
            var incoming = format.normalize(json.readTree(conflict.incomingContent()));
            var accepted = json.readTree(identity.snapshot());
            String assessment = accepted.get("sourceAssessmentId").asString();
            if (!assessment.equals(incoming.snapshot().get("sourceAssessmentId").asString())) {
                throw new Failure(409, "STATE_CONFLICT");
            }
            var batch = new Batch(null, conflict.sourceHospitalCode(), db.target(identity.target()),
                    actor.accountId(), Map.of());
            String parent = parent(batch, "assessment", assessment, "/sourceAssessmentId");
            validateContext(parent, incoming);
            records.replace(parent, identity.localId(), incoming.draft(), revision.asLong(), actor.accountId());
            String hash = ExchangeFormat.hash(incoming.snapshot());
            String snapshot = json.writeValueAsString(incoming.snapshot());
            db.accept(identity.id(), hash, snapshot);
            db.refreshOpenConflicts(identity.id(), id, hash, snapshot);
            result.put("revision", revision.asLong() + 1);
            result.put("sourceStatus", incoming.snapshot().get("status"));
        }
        if (db.close(id, decision, reason, actor.accountId()) != 1) throw new Failure(409, "STATE_CONFLICT");
        result.put("conflictId", id);
        result.put("decision", decision);
        result.put("status", "RESOLVED");
        return result;
    }
}
