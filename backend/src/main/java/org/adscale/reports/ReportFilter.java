package org.adscale.reports;

import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.Set;
import org.springframework.util.MultiValueMap;

record ReportFilter(String hospitalId, String patientId, LocalDate from, LocalDate to,
                    String scaleCode, String status, int page, int size) {
    private static final Set<String> FILTERS = Set.of("hospitalId", "patientId", "from", "to", "scaleCode", "status");
    private static final Set<String> STATUSES = Set.of("DRAFT", "PENDING_REVIEW", "RETURNED", "APPROVED");

    static ReportFilter parse(MultiValueMap<String, String> params, boolean paged) {
        params.forEach((key, values) -> {
            boolean pagination = paged && ("page".equals(key) || "size".equals(key));
            if ((!FILTERS.contains(key) && !pagination) || values.size() != 1 || values.getFirst().isBlank()) {
                throw new Invalid(key);
            }
        });
        String scale = params.getFirst("scaleCode");
        if (scale != null && !scale.matches("[A-Z][A-Za-z0-9_-]{0,63}")) throw new Invalid("scaleCode");
        String status = params.getFirst("status");
        if (status != null && !STATUSES.contains(status)) throw new Invalid("status");
        var from = date(params, "from");
        var to = date(params, "to");
        if (from != null && to != null && from.isAfter(to)) throw new Invalid("to");
        return new ReportFilter(id(params, "hospitalId"), id(params, "patientId"), from, to, scale, status,
                (int) number(params, "page", 1, Integer.MAX_VALUE), (int) number(params, "size", 20, 100));
    }

    private static String id(MultiValueMap<String, String> params, String name) {
        String value = params.getFirst(name);
        if (value != null) number(params, name, 0, Long.MAX_VALUE);
        return value;
    }

    private static long number(MultiValueMap<String, String> params, String name, int fallback, long max) {
        String value = params.getFirst(name);
        if (value == null) return fallback;
        try {
            long parsed = Long.parseLong(value);
            if (parsed < 1 || parsed > max || !Long.toString(parsed).equals(value)) throw new Invalid(name);
            return parsed;
        } catch (NumberFormatException invalid) {
            throw new Invalid(name);
        }
    }

    private static LocalDate date(MultiValueMap<String, String> params, String name) {
        String value = params.getFirst(name);
        if (value == null) return null;
        try {
            var date = LocalDate.parse(value);
            if (date.getYear() < 1000 || date.getYear() > 9999) throw new Invalid(name);
            return date;
        } catch (DateTimeParseException invalid) {
            throw new Invalid(name);
        }
    }

    static class Invalid extends RuntimeException {
        Invalid(String parameter) { super(parameter); }
    }
}
