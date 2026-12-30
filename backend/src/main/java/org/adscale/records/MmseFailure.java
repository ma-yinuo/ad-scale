package org.adscale.records;

import java.util.List;

final class MmseFailure extends RuntimeException {
    final int status;
    final String code;
    final List<FieldError> errors;

    record FieldError(String fieldId, String occurrenceKey, String path, String message) {}

    private MmseFailure(int status, String code, String message, List<FieldError> errors) {
        super(message);
        this.status = status;
        this.code = code;
        this.errors = errors;
    }

    static MmseFailure missing() {
        return new MmseFailure(404, "NOT_FOUND", "记录不存在或不可见", List.of());
    }

    static MmseFailure forbidden() {
        return new MmseFailure(403, "FORBIDDEN", "当前账号无操作权限", List.of());
    }

    static MmseFailure invalid() {
        return new MmseFailure(400, "INVALID_REQUEST", "请求格式有误", List.of());
    }

    static MmseFailure state() {
        return new MmseFailure(409, "STATE_CONFLICT", "记录状态或提交对象不符", List.of());
    }

    static MmseFailure evidenceInUse() {
        return new MmseFailure(409, "ATTACHMENT_IN_USE", "草稿或提交快照已引用过该附件，无法撤回", List.of());
    }

    static MmseFailure revision() {
        return new MmseFailure(409, "REVISION_CONFLICT", "记录修订号已变更", List.of());
    }

    static MmseFailure configuration() {
        return new MmseFailure(409, "CONFIGURATION_UNAVAILABLE", "记录绑定的量表配置不可用", List.of());
    }

    static MmseFailure validation(List<FieldError> issues) {
        return new MmseFailure(422, "VALIDATION_FAILED", "提交的数据未通过校验", List.copyOf(issues));
    }

    static MmseFailure parameter(String path, String message) {
        return validation(List.of(new FieldError(null, null, path, message)));
    }

    static MmseFailure tooLarge(String message) {
        return new MmseFailure(413, "UPLOAD_TOO_LARGE", message, List.of());
    }

    static MmseFailure speechUnavailable() {
        return new MmseFailure(503, "SPEECH_UNAVAILABLE",
                "语音识别服务暂不可用，请稍后重试或改用键盘填写", List.of());
    }
}
