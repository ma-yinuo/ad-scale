package org.adscale.exchange;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.Principal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.stream.Collectors;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import org.adscale.auth.AccessGuard;
import org.adscale.auth.AccessGuard.Failure;
import org.adscale.auth.RecordScopeMapper.Row;
import org.adscale.records.ExchangeRecords;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.MultiValueMap;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Service
class ExchangeExport {
    private final AccessGuard guard;
    private final ExchangeMapper db;
    private final ExchangeRecords records;
    private final JsonMapper json;

    ExchangeExport(AccessGuard guard, ExchangeMapper db, ExchangeRecords records, JsonMapper json) {
        this.guard = guard;
        this.db = db;
        this.records = records;
        this.json = json;
    }

    record Download(String extension, String type, byte[] body) {}
    record Filter(String recordId, String hospitalId, String patientId, String scaleCode, String status,
                  LocalDate from, LocalDate to) {
        static Filter parse(MultiValueMap<String, String> params) {
            var keys = Set.of("recordId", "hospitalId", "patientId", "scaleCode", "status", "from", "to", "format");
            params.forEach((name, values) -> {
                if (!keys.contains(name) || values.size() != 1 || values.getFirst().isBlank()) throw invalid();
            });
            String status = params.getFirst("status");
            String scale = params.getFirst("scaleCode");
            if (status != null && !Set.of("DRAFT", "RETURNED", "APPROVED", "PENDING_REVIEW").contains(status)) {
                throw invalid();
            }
            if (scale != null && !scale.matches("[A-Z][A-Za-z0-9_-]{0,63}")) throw invalid();
            var from = date(params.getFirst("from"));
            var to = date(params.getFirst("to"));
            if (from != null && to != null && from.isAfter(to)) throw invalid();
            return new Filter(params.getFirst("recordId"), id(params.getFirst("hospitalId")),
                    id(params.getFirst("patientId")), scale, status, from, to);
        }

        private static String id(String value) {
            if (value == null) return null;
            try {
                long key = Long.parseLong(value);
                if (key > 0 && Long.toString(key).equals(value)) return value;
            } catch (NumberFormatException invalid) {
                throw invalid();
            }
            throw invalid();
        }

        private static LocalDate date(String value) {
            if (value == null) return null;
            try {
                var date = LocalDate.parse(value);
                if (date.getYear() < 1000 || date.getYear() > 9999) throw invalid();
                return date;
            } catch (DateTimeParseException invalid) {
                throw invalid();
            }
        }

        private static Failure invalid() { return new Failure(400, "INVALID_REQUEST"); }
    }

    @Transactional(readOnly = true)
    public Download export(Principal principal, MultiValueMap<String, String> params) throws IOException {
        var actor = guard.current(principal);
        var filter = Filter.parse(params);
        String format = params.getFirst("format");
        if (format != null && !Set.of("json", "csv").contains(format)) throw new Failure(400, "INVALID_REQUEST");
        if (filter.recordId() != null) guard.requireRecord(actor, filter.recordId(), "EXPORT");
        var hospitals = actor.grants().stream().filter(g -> g.permits("READ") && g.permits("EXPORT"))
                .map(AccessGuard.Grant::hospitalId).collect(Collectors.toSet());
        if (hospitals.isEmpty()) throw new Failure(403, "FORBIDDEN");
        if (filter.hospitalId() != null && !hospitals.contains(filter.hospitalId())) throw new Failure(404, "NOT_FOUND");
        var rows = db.exportRows(hospitals, filter).stream().filter(row -> guard.canExport(actor, row)).toList();
        if (rows.isEmpty()) throw new Failure(404, "NOT_FOUND");
        if ("csv".equals(format)) return csv(rows);
        var groups = new LinkedHashMap<String, List<Source>>();
        for (var row : rows) {
            var source = source(row);
            groups.computeIfAbsent(source.code(), ignored -> new ArrayList<>()).add(source);
        }
        var packages = new ArrayList<byte[]>();
        groups.forEach((code, group) -> pack(code, group, packages));
        if (packages.size() == 1) return new Download("json", "application/json", packages.getFirst());
        var bytes = new ByteArrayOutputStream();
        try (var zip = new ZipOutputStream(bytes, StandardCharsets.UTF_8)) {
            int index = 0;
            for (var part : packages) {
                zip.putNextEntry(new ZipEntry("exchange-" + ++index + ".json"));
                zip.write(part);
                zip.closeEntry();
            }
        }
        return new Download("zip", "application/zip", bytes.toByteArray());
    }

    record Source(String code, JsonNode patient, JsonNode assessment, JsonNode scale, boolean local) {}
    private record Part(JsonNode value, boolean local) {}

    private Source source(Row row) {
        String hospitalId = row.hospitalId();
        if ("IMPORT".equals(row.origin())) {
            var patient = db.original("patient", row.patientId(), hospitalId);
            var assessment = db.original("assessment", row.assessmentId(), hospitalId);
            var scale = db.original("scaleRecord", row.recordId(), hospitalId);
            if (patient == null || assessment == null || scale == null
                    || !scale.code().equals(patient.code()) || !scale.code().equals(assessment.code())) {
                throw new Failure(409, "STATE_CONFLICT");
            }
            var source = new Source(scale.code(), json.readTree(patient.snapshot()),
                    json.readTree(assessment.snapshot()), json.readTree(scale.snapshot()), false);
            if (!source.patient().get("sourcePatientId").equals(source.assessment().get("sourcePatientId"))
                    || !source.assessment().get("sourceAssessmentId").equals(source.scale().get("sourceAssessmentId"))) {
                throw new Failure(409, "STATE_CONFLICT");
            }
            return source;
        }
        var patient = db.patient(row.patientId(), hospitalId);
        var profile = new ExchangeFormat.Profile(patient.localNo(), patient.name(), patient.gender(),
                patient.birthDate(), patient.caseSource());
        String at = OffsetDateTime.parse(row.assessedAt()).toInstant().truncatedTo(ChronoUnit.SECONDS).toString();
        return new Source(db.target(hospitalId).code(), ExchangeFormat.patient(patient.publicId(), profile),
                ExchangeFormat.assessment(row.assessmentId(), patient.publicId(), at),
                ExchangeFormat.scale(row.recordId(), row.assessmentId(), row.scaleCode(), row.scaleVersion(),
                        row.ruleVersion(), row.status(), records.exportAnswers(row.recordId())), true);
    }

    // 每个分包自带父项，按源身份去重，可独立导入。同源身份的本地记录优先于其他院的导入副本。
    private void pack(String code, List<Source> group, List<byte[]> packages) {
        var preferred = preferred(group);
        var scales = distinctScales(group, preferred);
        pack(code, scales, preferred, packages);
    }

    private void pack(String code, List<Source> group, Map<String, Part> preferred, List<byte[]> packages) {
        var rows = packageRows(preferred, group);
        if (rows.size() <= 100) {
            var bytes = json.writeValueAsBytes(ExchangeFormat.envelope(code, rows));
            if (bytes.length <= 1_048_576) {
                packages.add(bytes);
                return;
            }
        }
        // 同时遵守导入行数和 multipart 单文件上限，始终以完整量表为拆分单位。
        if (group.size() == 1) throw new Failure(413, "UPLOAD_TOO_LARGE");
        int mid = group.size() / 2;
        pack(code, group.subList(0, mid), preferred, packages);
        pack(code, group.subList(mid, group.size()), preferred, packages);
    }

    static List<JsonNode> merge(List<Source> group) {
        return List.copyOf(preferred(group).values().stream().map(Part::value).toList());
    }

    private static Map<String, Part> preferred(List<Source> group) {
        var rows = new LinkedHashMap<String, Part>();
        for (var source : group) {
            include(rows, "p/" + source.patient().get("sourcePatientId").asString(), source.patient(), source.local());
            include(rows, "a/" + source.assessment().get("sourceAssessmentId").asString(), source.assessment(),
                    source.local());
            include(rows, "r/" + source.scale().get("sourceRecordId").asString(), source.scale(), source.local());
        }
        return rows;
    }

    // 去掉被本地同源记录覆盖的导入副本，保证拆分后的每个分包都使用同一套父项版本。
    private static List<Source> distinctScales(List<Source> group, Map<String, Part> preferred) {
        var scales = new LinkedHashMap<String, Source>();
        for (var source : group) {
            String key = "r/" + source.scale().get("sourceRecordId").asString();
            var part = preferred.get(key);
            if (part == null || !part.value().equals(source.scale())) continue;
            var current = scales.get(key);
            if (current == null || (source.local() && !current.local())) scales.put(key, source);
        }
        return List.copyOf(scales.values());
    }

    private static List<JsonNode> packageRows(Map<String, Part> preferred, List<Source> group) {
        var keys = new LinkedHashSet<String>();
        for (var source : group) {
            keys.add("p/" + source.patient().get("sourcePatientId").asString());
            keys.add("a/" + source.assessment().get("sourceAssessmentId").asString());
            keys.add("r/" + source.scale().get("sourceRecordId").asString());
        }
        return keys.stream().map(key -> preferred.get(key).value()).toList();
    }

    private static void include(Map<String, Part> rows, String key, JsonNode value, boolean local) {
        var current = rows.get(key);
        if (current == null) {
            rows.put(key, new Part(value, local));
            return;
        }
        if (current.value().equals(value)) {
            if (local && !current.local()) rows.put(key, new Part(value, true));
            return;
        }
        if (current.local() && !local) return;
        if (!current.local() && local) {
            rows.put(key, new Part(value, true));
            return;
        }
        throw new Failure(409, "STATE_CONFLICT");
    }

    private Download csv(List<Row> rows) {
        var fields = new TreeSet<String>();
        var table = new ArrayList<Map<String, String>>();
        var header = new ArrayList<>(List.of("hospitalId", "patientId", "localNo", "name", "gender", "birthDate",
                "caseSource", "assessmentId", "recordId", "assessedAt",
                "scaleCode", "scaleVersion", "ruleVersion", "status", "origin", "sourceHospitalCode",
                "sourcePatientId", "sourceAssessmentId", "sourceRecordId", "sourceStatus"));
        for (var row : rows) {
            var source = source(row);
            var profile = source.patient().path("patient");
            var line = new LinkedHashMap<String, String>();
            line.put("hospitalId", row.hospitalId());
            line.put("patientId", row.patientId());
            line.put("localNo", cell(profile.get("localNo")));
            line.put("name", cell(profile.get("name")));
            line.put("gender", cell(profile.get("gender")));
            line.put("birthDate", cell(profile.get("birthDate")));
            line.put("caseSource", cell(profile.get("caseSource")));
            line.put("assessmentId", row.assessmentId());
            line.put("recordId", row.recordId());
            line.put("assessedAt", row.assessedAt());
            line.put("scaleCode", row.scaleCode());
            line.put("scaleVersion", row.scaleVersion());
            line.put("ruleVersion", row.ruleVersion());
            line.put("status", row.status());
            line.put("origin", row.origin());
            line.put("sourceHospitalCode", source.code());
            line.put("sourcePatientId", source.patient().get("sourcePatientId").asString());
            line.put("sourceAssessmentId", source.assessment().get("sourceAssessmentId").asString());
            line.put("sourceRecordId", source.scale().get("sourceRecordId").asString());
            boolean imported = "IMPORT".equals(row.origin());
            if (imported) line.put("sourceStatus", source.scale().get("status").asString());
            JsonNode answers = imported ? json.valueToTree(records.exportAnswers(row.recordId())) : source.scale().get("answers");
            for (var answer : answers) {
                String name = answer.get("fieldId").asString();
                String occurrence = answer.get("occurrenceKey").asString();
                if (!"default".equals(occurrence)) name += ":" + occurrence;
                fields.add(name);
                String state = answer.get("answerState").asString();
                line.put(name + ".answerState", state);
                if ("ANSWERED".equals(state)) line.put(name, cell(answer.get("value")));
                if ("NOT_CHECKED".equals(state) && name.startsWith("labs.g")) line.put(name, "3");
            }
            table.add(line);
        }
        for (String field : fields) {
            header.add(field);
            header.add(field + ".answerState");
        }
        var out = new StringBuilder("\uFEFF");
        append(out, header);
        for (var row : table) append(out, header.stream().map(key -> row.getOrDefault(key, "")).toList());
        return new Download("csv", "text/csv;charset=UTF-8", out.toString().getBytes(StandardCharsets.UTF_8));
    }

    static String cell(JsonNode value) {
        if (value == null || value.isNull()) return "";
        return value.isTextual() ? value.asString() : value.toString();
    }

    private static void append(StringBuilder out, List<String> cells) {
        boolean first = true;
        for (String cell : cells) {
            if (!first) out.append(',');
            first = false;
            String safe = cell.stripLeading();
            if (!safe.isEmpty() && "=+-@".indexOf(safe.charAt(0)) >= 0) cell = "'" + cell;
            out.append('"').append(cell.replace("\"", "\"\"")).append('"');
        }
        out.append("\r\n");
    }
}
