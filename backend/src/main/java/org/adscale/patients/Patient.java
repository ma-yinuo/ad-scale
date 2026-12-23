package org.adscale.patients;

import java.time.LocalDate;
import jakarta.validation.constraints.*;

public class Patient {
    public String id;
    @NotNull @Pattern(regexp="[1-9][0-9]{0,17}")
    public String hospitalId;
    @NotBlank @Size(max=64)
    public String localNo;
    @NotBlank @Size(max=100)
    public String name;
    @Size(max=20)
    public String gender;
    public LocalDate birthDate;
    @Size(max=32)
    public String idCard, phone1, phone2;
    @Size(max=255)
    public String address;
    @Size(max=64)
    public String wechat, caseSource;
    public long revision;

    private static String mask(String value, int start, int end) {
        if (value == null) return null;
        if (value.length() <= start + end) return "***";
        return value.substring(0,start) + "*".repeat(value.length()-start-end)
                + value.substring(value.length()-end);
    }

    void redact(boolean showMaskedId) {
        idCard = showMaskedId ? mask(idCard,6,4) : null;
        phone1 = mask(phone1,3,4);
        phone2 = mask(phone2,3,4);
        wechat = mask(wechat,1,1);
        if (address != null) address = address.matches("^[^区县]+[区县].*")
                ? address.replaceFirst("([区县]).*$","$1***") : "***";
    }
}
