package org.adscale.patients;

import java.security.Principal;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.Map;
import jakarta.validation.Valid;
import jakarta.validation.Validator;
import org.adscale.auth.AccessGuard;
import org.adscale.auth.AccessGuard.Failure;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/patients")
public class PatientController {
    private final PatientMapper patients;
    private final AccessGuard guard;
    private final Validator validator;

    PatientController(PatientMapper patients, AccessGuard guard, Validator validator) {
        this.patients = patients;
        this.guard = guard;
        this.validator = validator;
    }

    @GetMapping
    @Transactional(readOnly=true)
    public Map<String,Object> list(Principal principal, @RequestParam(required=false) Long hospitalId,
                                   @RequestParam(defaultValue="") String keyword,
                                   @RequestParam(defaultValue="1") int page, @RequestParam(defaultValue="20") int size) {
        var actor = guard.current(principal);
        if (page < 1 || size < 1 || size > 100) throw new Failure(400,"INVALID_REQUEST");
        if (actor.grants().stream().noneMatch(g -> g.permits("READ"))) throw new Failure(403,"FORBIDDEN");
        long id = Long.parseLong(actor.accountId());
        var rows = patients.list(id,hospitalId,keyword,size,(page-1L)*size);
        rows.forEach(p -> p.redact(actor.canReadMaskedId(p.hospitalId, p.id)));
        return Map.of("items",rows,"total",patients.count(id,hospitalId,keyword),"page",page,"size",size);
    }

    @GetMapping("/{id}")
    @Transactional
    public Patient detail(Principal principal, @PathVariable("id") String patientId, @RequestParam(defaultValue="false") boolean reveal) {
        var actor = guard.current(principal);
        long id = AccessGuard.requirePatientKey(patientId);
        long account = Long.parseLong(actor.accountId());
        guard.requirePatient(actor,id,reveal ? "EDIT" : "READ");
        var patient = patients.find(account,id);
        if (patient == null) throw new Failure(404,"NOT_FOUND");
        if (reveal) patients.audit(account,id);
        else patient.redact(actor.canReadMaskedId(patient.hospitalId, patient.id));
        return patient;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public PatientMapper.Created create(Principal principal, @Valid @RequestBody Patient patient) {
        var actor = guard.current(principal);
        actor.requirePatientCreation(patient.hospitalId);
        try {
            patients.insert(patient);
        } catch (DuplicateKeyException duplicate) {
            throw new Failure(409,"LOCAL_NO_CONFLICT");
        }
        return patients.created(patient.id, patient.hospitalId);
    }

    @PatchMapping("/{id}")
    @Transactional
    public Map<String,Object> patch(Principal principal, @PathVariable("id") String patientId, @RequestBody Map<String,Object> input) {
        var actor = guard.current(principal);
        long id = AccessGuard.requirePatientKey(patientId);
        guard.requirePatient(actor,id,"EDIT");
        var patient = patients.find(Long.parseLong(actor.accountId()),id);
        if (patient == null) throw new Failure(404,"NOT_FOUND");
        Object revision = input.get("expectedRevision");
        if (input.size() < 2 || !(revision instanceof Integer || revision instanceof Long))
            throw new Failure(400,"INVALID_REQUEST");
        if (patient.revision != ((Number)revision).longValue()) throw new Failure(409,"REVISION_CONFLICT");
        input.forEach((key, value) -> {
            if (key.equals("expectedRevision")) return;
            if (value != null && !(value instanceof String)) throw new Failure(400,"INVALID_REQUEST");
            String text = (String)value;
            if (text != null && text.contains("*")) throw new Failure(422,"VALIDATION_FAILED");
            switch (key) {
                case "localNo" -> patient.localNo = text;
                case "name" -> patient.name = text;
                case "gender" -> patient.gender = text;
                case "birthDate" -> {
                    try {
                        patient.birthDate = text == null ? null : LocalDate.parse(text);
                    } catch (DateTimeParseException invalid) {
                        throw new Failure(422,"VALIDATION_FAILED");
                    }
                }
                case "address" -> patient.address = text;
                case "idCard" -> patient.idCard = text;
                case "phone1" -> patient.phone1 = text;
                case "phone2" -> patient.phone2 = text;
                case "wechat" -> patient.wechat = text;
                case "caseSource" -> patient.caseSource = text;
                default -> throw new Failure(400,"INVALID_REQUEST");
            }
        });
        if (!validator.validate(patient).isEmpty()) throw new Failure(422,"VALIDATION_FAILED");
        try {
            if (patients.update(patient) != 1) throw new Failure(409,"REVISION_CONFLICT");
        } catch (DuplicateKeyException duplicate) {
            throw new Failure(409,"LOCAL_NO_CONFLICT");
        }
        return Map.of("patientId",patient.id,"revision",patient.revision+1);
    }
}
