package org.adscale.reports;

import java.util.Comparator;
import java.util.List;
import java.util.TreeMap;
import org.adscale.auth.AccessGuard.Failure;
import org.adscale.auth.AccessGuard.ReportScope;
import org.adscale.records.ReportFields;
import org.adscale.reports.ReportMapper.Row;
import org.springframework.stereotype.Service;

@Service
class ReportService {
    private static final int BATCH_SIZE = 500;
    private final ReportMapper mapper;
    private final ReportFields fields;

    ReportService(ReportMapper mapper, ReportFields fields) {
        this.mapper = mapper;
        this.fields = fields;
    }

    private List<Row> matching(ReportScope scope, ReportFilter filter) {
        return mapper.candidates(scope.hospitals(), filter).stream()
                .filter(row -> scope.allows(row.hospitalId(), row.patientId(), row.scaleCode(), null, false))
                .toList();
    }

    record Page(List<Row> items, int total, int page, int size) {}

    Page records(ReportScope scope, ReportFilter filter) {
        var rows = matching(scope, filter);
        var items = rows.stream()
                .sorted(Comparator.comparing(Row::assessmentTime).reversed().thenComparing(Row::recordId))
                .skip((filter.page() - 1L) * filter.size()).limit(filter.size()).toList();
        return new Page(items, rows.size(), filter.page(), filter.size());
    }

    record Stats(int recordCount, long submittedCount, Double submittedRate, List<Group> missingGroups) {}

    Stats stats(ReportScope scope, ReportFilter filter) {
        var rows = matching(scope, filter);
        long submitted = rows.stream().filter(Row::submitted).count();
        var groups = new TreeMap<String, Group>();
        // 先过滤授权，再分批读取答案，避免逐份查询或一次加载全部快照。
        for (int start = 0; start < rows.size(); start += BATCH_SIZE) {
            var batch = rows.subList(start, Math.min(start + BATCH_SIZE, rows.size()));
            var answers = mapper.answers(batch.stream().map(Row::recordId).toList());
            for (var row : batch) {
                var data = answers.get(row.recordId());
                if (data == null || data.entries() == null) throw new Failure(409, "STATE_CONFLICT");
                var states = fields.applicable(row.scaleCode(), row.scaleVersion(), row.ruleVersion(),
                        data.entries(), row.submitted());
                for (var state : states) {
                    if (scope.allows(row.hospitalId(), row.patientId(), row.scaleCode(),
                            state.permissionFieldId(), state.evidence())) {
                        groups.computeIfAbsent(state.fieldId(), Group::new).count(state.answerState());
                    }
                }
            }
        }
        Double rate = rows.isEmpty() ? null : (double) submitted / rows.size();
        return new Stats(rows.size(), submitted, rate, List.copyOf(groups.values()));
    }

    static final class Group {
        public final String fieldId;
        public long applicableCount;
        public long unanswered;
        public long notChecked;
        public long unableToComplete;
        public long answered;

        Group(String fieldId) {
            this.fieldId = fieldId;
        }

        void count(String state) {
            switch (state) {
                case "UNANSWERED" -> unanswered++;
                case "NOT_CHECKED" -> notChecked++;
                case "UNABLE_TO_COMPLETE" -> unableToComplete++;
                case "ANSWERED" -> answered++;
                default -> throw new Failure(409, "STATE_CONFLICT");
            }
            applicableCount++;
        }
    }
}
