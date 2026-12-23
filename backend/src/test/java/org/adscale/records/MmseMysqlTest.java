package org.adscale.records;

import java.io.IOException;
import java.net.CookieManager;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.core.Ordered;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.web.filter.OncePerRequestFilter;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.JsonNodeFactory;

import org.adscale.assessments.MmseAccess;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Import(MmseMysqlTest.Fixture.class)
@EnabledIfEnvironmentVariable(named = "AD_SCALE_MMSE_TEST", matches = "isolated")
class MmseMysqlTest {
    private static final String PATIENT = "fictional-patient";
    private static final String PUBLIC_PATIENT = "synthetic-01";
    private static final String HOSPITAL = "QA-MMSE";
    private static final String DOCTOR = "fictional-doctor";
    private static final String VIEWER = "fictional-viewer";
    private static final String OUTSIDER = "fictional-outsider";
    private static final String MISMATCHED_PATIENT = "fictional-doctor-mismatched-patient";

    @LocalServerPort
    int port;

    @Autowired
    JsonMapper json;

    @Autowired
    JdbcTemplate db;

    @Test
    void firstApprovalPublishesExactlyItsSnapshotAndRollsBackOnFailure() throws Exception {
        Browser doctor = new Browser(DOCTOR);
        Browser viewer = new Browser(VIEWER);
        Browser outsider = new Browser(OUTSIDER);
        Browser mismatched = new Browser(MISMATCHED_PATIENT);
        String id = doctor.exchange("POST", "/patients/" + PATIENT + "/assessments",
                Map.of("assessedAt", "2026-12-01T16:30:00Z", "scales",
                        List.of(Map.of("scaleCode", "MMSE", "scaleVersion", "1"))), 201)
                .get("records").get(0).get("recordId").asString();
        String record = "/scale-records/" + id;
        assertNoPublicResult(id);
        assertEquals(67, doctor.exchange("GET", record + "/configuration", null, 200).get("fields").size());
        assertEquals("2026-12-02", db.queryForObject("""
                SELECT a.assessment_date FROM assessment a
                JOIN scale_record r ON r.assessment_id = a.assessment_id WHERE r.record_id = ?
                """, java.sql.Date.class, id).toString());

        Map<String, Object> initial = Map.of("expectedRevision", 0, "changes",
                List.of(answer("mmse.item_01.answer", "ANSWERED", "2049")),
                "scoreChanges", List.of(answer("mmse.item_01.score", "ANSWERED", 0)));
        assertEquals("FORBIDDEN", viewer.exchange("PATCH", record + "/answers", initial, 403).get("code").asString());
        assertEquals("NOT_FOUND", outsider.exchange("GET", record, null, 404).get("code").asString());
        assertNotFound(mismatched, "GET", record, null);
        assertNotFound(mismatched, "GET", record + "/configuration", null);
        assertNotFound(mismatched, "PATCH", record + "/answers", initial);
        assertEquals(0, doctor.exchange("GET", record, null, 200).get("revision").asInt());
        doctor.exchange("PATCH", record + "/answers", initial, 200);
        assertEquals(0, score(doctor.exchange("GET", record, null, 200), "mmse.item_01.score")
                .get("value").asInt());
        assertEquals("VALIDATION_FAILED", doctor.exchange("POST", record + "/submissions",
                Map.of("expectedRevision", 1), 422).get("code").asString());
        assertNoPublicResult(id);

        var changes = new ArrayList<Map<String, Object>>();
        for (int item = 2; item <= 30; item++) {
            changes.add(answer(String.format(Locale.ROOT, "mmse.item_%02d.score", item),
                    item == 2 ? "UNABLE_TO_COMPLETE" : "ANSWERED",
                    item == 2 ? JsonNodeFactory.instance.nullNode() : 1));
        }
        doctor.exchange("PATCH", record + "/answers", Map.of("expectedRevision", 1, "scoreChanges", changes), 200);
        assertNotFound(mismatched, "POST", record + "/submissions", Map.of("expectedRevision", 2));
        assertEquals(0L, db.queryForObject("SELECT COUNT(*) FROM scale_submission WHERE record_id = ?", Long.class, id));
        String first = submit(doctor, record, 2, 201);
        assertEquals(first, submit(doctor, record, 2, 200));
        assertNoPublicResult(id);
        String firstSnapshot = record + "/submissions/" + first;
        assertNotFound(mismatched, "GET", firstSnapshot, null);
        assertNotFound(mismatched, "POST", firstSnapshot + "/review",
                Map.of("expectedRevision", 3, "decision", "APPROVE"));
        assertFalse(doctor.exchange("GET", firstSnapshot, null, 200).has("review"));
        assertNoPublicResult(id);
        doctor.exchange("POST", firstSnapshot + "/review",
                Map.of("expectedRevision", 3, "decision", "RETURN", "reason", "请复核施测记录"), 201);
        assertNoPublicResult(id);

        doctor.exchange("PATCH", record + "/answers", Map.of("expectedRevision", 4, "changes",
                List.of(answer("mmse.item_01.answer", "ANSWERED", "2048"))), 200);
        assertEquals("2049", doctor.exchange("GET", firstSnapshot, null, 200)
                .get("answers").get(0).get("value").asString());
        String snapshotUrl = record + "/submissions/" + submit(doctor, record, 5, 201);
        JsonNode snapshot = doctor.exchange("GET", snapshotUrl, null, 200);
        assertEquals("2048", snapshot.get("answers").get(0).get("value").asString());
        assertEquals(30, snapshot.get("scores").size());
        assertNoPublicResult(id);

        Map<String, Object> approve = Map.of("expectedRevision", 6, "decision", "APPROVE");
        String reviewUrl = snapshotUrl + "/review";
        // Cause the detail insert to fail after the status, review metadata and public header writes.
        db.execute("""
                ALTER TABLE scale_result ADD CONSTRAINT t018_test_fail
                CHECK (field_code <> 'score_02' OR answer_state <> 'unable')
                """);
        try {
            doctor.exchange("POST", reviewUrl, approve, 500);
            assertNoPublicResult(id);
            JsonNode pending = doctor.exchange("GET", record, null, 200);
            assertEquals("PENDING_REVIEW", pending.get("status").asString());
            assertEquals(6, pending.get("revision").asInt());
            assertFalse(doctor.exchange("GET", snapshotUrl, null, 200).has("review"));
            assertEquals(6L, changeCount(id));
        } finally {
            db.execute("ALTER TABLE scale_result DROP CHECK t018_test_fail");
        }

        var firstReview = doctor.send("POST", reviewUrl, approve);
        var concurrentReview = doctor.send("POST", reviewUrl, approve);
        var one = firstReview.get();
        var two = concurrentReview.get();
        assertEquals(Set.of(200, 201), Set.of(one.statusCode(), two.statusCode()));
        JsonNode approved = json.readTree(one.body());
        assertEquals(approved, json.readTree(two.body()));
        assertEquals("APPROVED", approved.get("status").asString());
        assertEquals(7, approved.get("revision").asInt());
        assertEquals(approved, doctor.exchange("POST", reviewUrl, approve, 200));
        assertEquals("STATE_CONFLICT", doctor.exchange("PATCH", record + "/answers",
                Map.of("expectedRevision", 7, "changes", List.of(answer("mmse.item_01.answer", "ANSWERED", "x"))),
                409).get("code").asString());
        assertEquals("STATE_CONFLICT", doctor.exchange("POST", record + "/submissions",
                Map.of("expectedRevision", 5), 409).get("code").asString());
        JsonNode after = doctor.exchange("GET", snapshotUrl, null, 200);
        assertEquals(snapshot.get("scores"), after.get("scores"));
        assertEquals(approved.get("reviewId"), after.get("review").get("reviewId"));
        assertEquals(2L, db.queryForObject("SELECT COUNT(*) FROM scale_submission WHERE record_id = ?", Long.class, id));
        assertEquals(7L, changeCount(id));

        assertEquals(List.of(Map.of("patient_id", PUBLIC_PATIENT, "scale_code", "mmse",
                        "assessment_date", java.sql.Date.valueOf("2026-12-02"), "revision", 1L)),
                db.queryForList("""
                        SELECT patient_id, scale_code, assessment_date, revision FROM scale_response
                        WHERE hospital_id = ? AND response_id = ?
                        """, HOSPITAL, id));
        Map<String, List<String>> actual = new LinkedHashMap<>();
        db.query("""
                SELECT field_code, occurrence_key, purpose, value_type, answer_state,
                       COALESCE(JSON_TYPE(value), 'SQL_NULL') AS type,
                       COALESCE(CAST(value AS CHAR), '') AS serialized
                FROM scale_result WHERE hospital_id = ? AND response_id = ?
                """, (org.springframework.jdbc.core.RowCallbackHandler) row -> actual.put(row.getString("field_code"),
                List.of(row.getString("occurrence_key"), row.getString("purpose"), row.getString("value_type"),
                        row.getString("answer_state"), row.getString("type"), row.getString("serialized"))),
                HOSPITAL, id);
        Map<String, List<String>> expected = new LinkedHashMap<>();
        for (int item = 1; item <= 30; item++) {
            String number = String.format(Locale.ROOT, "%02d", item);
            JsonNode score = score(snapshot, "mmse.item_" + number + ".score");
            boolean answered = "ANSWERED".equals(score.get("answerState").asString());
            expected.put("score_" + number, List.of("default", "response", "number",
                    answered ? "answered" : "unable", answered ? "INTEGER" : "SQL_NULL",
                    answered ? score.get("value").toString() : ""));
        }
        assertEquals(expected, actual);
        assertEquals(List.of("default", "response", "number", "answered", "INTEGER", "0"), actual.get("score_01"));
        assertEquals(List.of("default", "response", "number", "unable", "SQL_NULL", ""), actual.get("score_02"));
        System.out.println("T-018 HTTP/MySQL: pre-approval 0/0; failed detail write rolled back; approved 1/30;"
                + " snapshot match, numeric 0, SQL NULL and concurrent replay verified");
        System.out.println("T-018 patient scope: six mismatched-patient requests returned 404; no revision or write");
    }

    @Test
    void repeatConditionsPreserveHistoryAndCompleteScoresPublishTotal() throws Exception {
        Browser doctor = new Browser(DOCTOR);
        String id = doctor.exchange("POST", "/patients/" + PATIENT + "/assessments",
                Map.of("assessedAt", "2026-12-02T00:30:00+09:00", "scales",
                        List.of(Map.of("scaleCode", "MMSE", "scaleVersion", "1"))), 201)
                .get("records").get(0).get("recordId").asString();
        String record = "/scale-records/" + id;
        String configuration = record + "/configuration";
        String answers = record + "/answers";
        JsonNode config = doctor.exchange("GET", configuration, null, 200);
        for (int item = 11; item <= 13; item++) {
            String prefix = "mmse.item_" + item;
            JsonNode field = findEntry(config.get("fields"), prefix + ".retries");
            assertFalse(field.get("applicable").asBoolean());
            assertEquals(prefix + ".repeat_presented", field.get("displayCondition").get("fieldId").asString());
            assertTrue(field.get("displayCondition").get("value").asBoolean());
        }
        String retry = "mmse.item_11.retries";
        String control = "mmse.item_11.repeat_presented";
        Map<String, Object> repeated = answer(control, "ANSWERED", true);
        Map<String, Object> stopped = answer(control, "ANSWERED", false);
        Map<String, Object> words = answer(retry, "ANSWERED", List.of("虚构复述"));
        doctor.exchange("PATCH", answers, Map.of("expectedRevision", 0, "changes", List.of(words)), 422);
        assertEquals(0L, changeCount(id));
        JsonNode activated = doctor.exchange("PATCH", answers,
                Map.of("expectedRevision", 0, "changes", List.of(repeated, words)), 200);
        assertTrue(json.readValue(activated.get("editableFieldIds").toString(), List.class).contains(retry));
        assertTrue(findEntry(doctor.exchange("GET", configuration, null, 200).get("fields"), retry)
                .get("applicable").asBoolean());

        doctor.exchange("PATCH", answers, Map.of("expectedRevision", 1, "changes", List.of(stopped, words)), 422);
        assertEquals(1L, changeCount(id));
        JsonNode disabled = doctor.exchange("PATCH", answers,
                Map.of("expectedRevision", 1, "changes", List.of(stopped)), 200);
        assertEquals("NOT_APPLICABLE", findEntry(disabled.get("answers"), retry).get("answerState").asString());
        assertFalse(json.readValue(disabled.get("editableFieldIds").toString(), List.class).contains(retry));
        JsonNode oldValues = json.readTree(db.queryForObject("""
                SELECT previous_fields FROM scale_record_change
                WHERE record_id = ? AND revision = 2 AND actor_id = ? AND changed_at IS NOT NULL
                """, String.class, id, DOCTOR));
        assertEquals("虚构复述", findEntry(oldValues, retry).get("value").get(0).asString());
        JsonNode newValues = json.readTree(db.queryForObject("""
                SELECT current_fields FROM scale_record_change WHERE record_id = ? AND revision = 2
                """, String.class, id));
        assertEquals("NOT_APPLICABLE", findEntry(newValues, retry).get("answerState").asString());
        JsonNode reopened = doctor.exchange("PATCH", answers,
                Map.of("expectedRevision", 2, "changes", List.of(repeated)), 200);
        JsonNode emptyRetry = findEntry(reopened.get("answers"), retry);
        assertEquals("UNANSWERED", emptyRetry.get("answerState").asString());
        assertTrue(emptyRetry.get("value").isNull());

        var scores = new ArrayList<Map<String, Object>>();
        for (int item = 1; item <= 30; item++) {
            scores.add(answer(String.format(Locale.ROOT, "mmse.item_%02d.score", item),
                    "ANSWERED", item == 1 ? 0 : 1));
        }
        JsonNode saved = doctor.exchange("PATCH", answers, Map.of("expectedRevision", 3, "scoreChanges", scores), 200);
        assertEquals(29, score(saved, MmseFields.TOTAL).get("value").asInt());
        String submission = record + "/submissions/" + submit(doctor, record, 4, 201);
        assertEquals(29, score(doctor.exchange("GET", submission, null, 200), MmseFields.TOTAL).get("value").asInt());
        doctor.exchange("POST", submission + "/review", Map.of("expectedRevision", 5, "decision", "APPROVE"), 201);
        assertEquals(31L, db.queryForObject("SELECT COUNT(*) FROM scale_result WHERE response_id = ?", Long.class, id));
        assertEquals("29", db.queryForObject("""
                SELECT CAST(value AS CHAR) FROM scale_result
                WHERE response_id = ? AND field_code = 'total' AND purpose = 'derived'
                    AND value_type = 'number' AND answer_state = 'answered' AND JSON_TYPE(value) = 'INTEGER'
                """, String.class, id));
        assertEquals(6L, changeCount(id));
        System.out.println("T-018 coverage: retry conditions, draft and status audit, numeric MMSE total 29 verified");
    }

    private long changeCount(String recordId) {
        return db.queryForObject("SELECT COUNT(*) FROM scale_record_change WHERE record_id = ?", Long.class, recordId);
    }

    private void assertNotFound(Browser browser, String method, String path, Object body) throws Exception {
        assertEquals("NOT_FOUND", browser.exchange(method, path, body, 404).get("code").asString());
    }

    private String submit(Browser browser, String record, int revision, int status) throws Exception {
        return browser.exchange("POST", record + "/submissions", Map.of("expectedRevision", revision), status)
                .get("submissionId").asString();
    }

    private void assertNoPublicResult(String recordId) {
        assertEquals(0L, db.queryForObject("SELECT COUNT(*) FROM scale_response WHERE response_id = ?",
                Long.class, recordId));
        assertEquals(0L, db.queryForObject("SELECT COUNT(*) FROM scale_result WHERE response_id = ?",
                Long.class, recordId));
    }

    private static JsonNode score(JsonNode snapshot, String fieldId) {
        return findEntry(snapshot.get("scores"), fieldId);
    }

    private static JsonNode findEntry(JsonNode entries, String fieldId) {
        for (JsonNode entry : entries) {
            if (fieldId.equals(entry.get("fieldId").asString())) {
                return entry;
            }
        }
        throw new AssertionError("Missing field: " + fieldId);
    }

    private static Map<String, Object> answer(String fieldId, String state, Object value) {
        return Map.of("fieldId", fieldId, "occurrenceKey", "default", "answerState", state, "value", value);
    }

    private class Browser {
        private final HttpClient client = HttpClient.newBuilder().cookieHandler(new CookieManager()).build();
        private final String csrf;

        Browser(String user) throws Exception {
            var response = client.send(HttpRequest.newBuilder(uri("/auth/csrf")).header("X-Test-Account", user)
                    .timeout(Duration.ofSeconds(15)).GET().build(), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, response.statusCode());
            csrf = json.readTree(response.body()).get("token").asString();
        }

        JsonNode exchange(String method, String path, Object body, int expectedStatus) throws Exception {
            var response = send(method, path, body).get();
            assertEquals(expectedStatus, response.statusCode(), method + " " + path + " " + response.body());
            return json.readTree(response.body());
        }

        java.util.concurrent.CompletableFuture<HttpResponse<String>> send(String method, String path, Object body) {
            var builder = HttpRequest.newBuilder(uri(path)).timeout(Duration.ofSeconds(15));
            if (body != null) {
                builder.header("Content-Type", "application/json").header("X-XSRF-TOKEN", csrf)
                        .method(method, HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body)));
            }
            return client.sendAsync(builder.build(), HttpResponse.BodyHandlers.ofString());
        }

        private URI uri(String path) {
            return URI.create("http://127.0.0.1:" + port + "/api" + path);
        }
    }

    @TestConfiguration
    static class Fixture {
        @Bean
        @Primary
        MmseAccess testAccess() {
            Set<String> fields = MmseFields.FIELDS.stream().map(MmseFields.Field::fieldId).collect(Collectors.toSet());
            return (actor, patientId) -> {
                if (!PATIENT.equals(patientId)) {
                    return Optional.empty();
                }
                return switch (actor.getName()) {
                    case DOCTOR -> Optional.of(new MmseAccess.Scope(HOSPITAL, PUBLIC_PATIENT, MmseAccess.Role.DOCTOR,
                            EnumSet.allOf(MmseAccess.Action.class), fields, fields));
                    case MISMATCHED_PATIENT -> Optional.of(new MmseAccess.Scope(HOSPITAL, "synthetic-other",
                            MmseAccess.Role.DOCTOR, EnumSet.allOf(MmseAccess.Action.class), fields, fields));
                    case VIEWER -> Optional.of(new MmseAccess.Scope(HOSPITAL, PUBLIC_PATIENT, MmseAccess.Role.STAFF,
                            Set.of(MmseAccess.Action.READ), fields, Set.of()));
                    default -> Optional.empty();
                };
            };
        }

        @Bean
        FilterRegistrationBean<OncePerRequestFilter> fixtureSession() {
            var registration = new FilterRegistrationBean<OncePerRequestFilter>(new OncePerRequestFilter() {
                @Override
                protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                                FilterChain chain) throws ServletException, IOException {
                    String user = request.getHeader("X-Test-Account");
                    if (user != null && Set.of(DOCTOR, VIEWER, OUTSIDER, MISMATCHED_PATIENT).contains(user)) {
                        var context = SecurityContextHolder.createEmptyContext();
                        context.setAuthentication(UsernamePasswordAuthenticationToken.authenticated(user, null, List.of()));
                        request.getSession(true).setAttribute(
                                HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY, context);
                    }
                    chain.doFilter(request, response);
                }
            });
            registration.addUrlPatterns("/api/auth/csrf");
            registration.setOrder(Ordered.HIGHEST_PRECEDENCE);
            return registration;
        }
    }
}
