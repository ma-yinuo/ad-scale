package org.adscale.auth;

import java.nio.charset.StandardCharsets;
import java.security.Principal;
import java.util.List;
import java.util.Map;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.adscale.auth.AccessGuard.Actor;
import org.adscale.auth.AccessGuard.Failure;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import tools.jackson.databind.json.JsonMapper;

@RestController
@RequestMapping("/api")
@Transactional
public class ManagementController {
    private final AccessGuard guard;
    private final ManagementMapper db;
    private final IdentityMapper users;
    private final JsonMapper json;
    private final PasswordEncoder encoder;

    ManagementController(AccessGuard guard, ManagementMapper db, IdentityMapper users, JsonMapper json,
                         PasswordEncoder encoder) {
        this.encoder = encoder;
        this.guard = guard;
        this.db = db;
        this.users = users;
        this.json = json;
    }

    record HospitalInput(@NotBlank @Size(max=32) String code, @NotBlank @Size(max=128) String name) {}
    record AccountInput(@NotBlank @Size(max=64) String username, @NotBlank @Size(max=100) String displayName,
                        @NotBlank String password) {}
    record AccountPatch(@NotNull @Positive Long accountId, @Size(max=100) String displayName, Boolean enabled) {}
    record GrantInput(@NotNull @Positive Long accountId, @NotNull @Positive Long hospitalId,
                      @Positive Long patientId, @NotBlank String role,
                      @NotEmpty List<@NotBlank String> actions, List<@NotBlank String> scaleScope) {}

    private Actor admin(Principal principal) {
        var actor = guard.current(principal);
        if (!actor.admin()) throw new Failure(403,"FORBIDDEN");
        return actor;
    }

    private long offset(int page, int size) {
        if (page < 1 || size < 1 || size > 100) throw new Failure(400,"INVALID_REQUEST");
        return (page-1L)*size;
    }

    @ExceptionHandler(DuplicateKeyException.class)
    @ResponseStatus(HttpStatus.CONFLICT)
    public Map<String,String> duplicate() {
        return Map.of("code","STATE_CONFLICT","message","医院编码或账号已存在");
    }

    @GetMapping("/admin/hospitals")
    public Map<String,Object> hospitals(Principal principal, @RequestParam(defaultValue="1") int page,
                                        @RequestParam(defaultValue="20") int size) {
        admin(principal);
        return Map.of("items",db.hospitals(offset(page,size),size),"total",db.hospitalCount(),"page",page,"size",size);
    }

    @PostMapping("/admin/hospitals")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String,String> createHospital(Principal principal, @Valid @RequestBody HospitalInput input) {
        admin(principal);
        if (!input.code().equals(input.code().strip())) throw new Failure(422,"VALIDATION_FAILED");
        db.createHospital(input.code(),input.name());
        return Map.of("hospitalId",db.insertedId());
    }

    @GetMapping("/admin/accounts")
    public Map<String,Object> accounts(Principal principal, @RequestParam(defaultValue="1") int page,
                                       @RequestParam(defaultValue="20") int size) {
        admin(principal);
        return Map.of("items",db.accounts(offset(page,size),size),"total",db.accountCount(),"page",page,"size",size);
    }

    @PostMapping("/admin/accounts")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String,String> createAccount(Principal principal, @Valid @RequestBody AccountInput input) {
        admin(principal);
        if (input.password().getBytes(StandardCharsets.UTF_8).length > 72)
            throw new Failure(422,"VALIDATION_FAILED");
        db.createAccount(input.username(),input.displayName(),encoder.encode(input.password()));
        return Map.of("accountId",db.insertedId());
    }

    @PatchMapping("/admin/accounts")
    public Map<String,String> changeAccount(Principal principal, @Valid @RequestBody AccountPatch input) {
        var actor = admin(principal);
        if ((input.displayName() == null && input.enabled() == null)
                || (input.displayName() != null && input.displayName().isBlank()))
            throw new Failure(422,"VALIDATION_FAILED");
        if (input.accountId().toString().equals(actor.accountId()) && Boolean.FALSE.equals(input.enabled()))
            throw new Failure(409,"STATE_CONFLICT");
        if (db.changeAccount(input.accountId(),input.displayName(),input.enabled()) == 0)
            throw new Failure(404,"NOT_FOUND");
        return Map.of("accountId",input.accountId().toString());
    }

    private Actor manager(Principal principal) {
        var actor = guard.current(principal);
        if (!actor.admin() && actor.grants().stream().noneMatch(g ->
                g.medical() && g.permits("GRANT") && g.permits("READ")))
            throw new Failure(403,"FORBIDDEN");
        return actor;
    }

    @GetMapping("/access-grants")
    public Map<String,Object> grants(Principal principal, @RequestParam(required=false) Long hospitalId,
            @RequestParam(required=false) Long patientId, @RequestParam(defaultValue="1") int page,
            @RequestParam(defaultValue="20") int size) {
        var actor = manager(principal);
        long id = Long.parseLong(actor.accountId());
        var rows = db.grants(id,actor.admin(),hospitalId,patientId,offset(page,size),size).stream().map(g -> {
            var item = json.valueToTree(g);
            var object = (tools.jackson.databind.node.ObjectNode)item;
            object.set("actions",json.readTree(g.actions()));
            if (g.scaleScope() != null) object.set("scaleScope",json.readTree(g.scaleScope()));
            return object;
        }).toList();
        return Map.of("items",rows,"total",db.grantCount(id,actor.admin(),hospitalId,patientId),
                "page",page,"size",size);
    }

    @PostMapping("/access-grants")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String,String> grant(Principal principal, @Valid @RequestBody GrantInput input) {
        var actor = manager(principal);
        if (!actor.admin() && (!input.role().equals("FAMILY") || !actor.medical(input.hospitalId().toString(),"GRANT")))
            throw new Failure(403,"FORBIDDEN");
        if (!GrantPolicy.valid(input.role(),input.patientId(),input.actions(),input.scaleScope()))
            throw new Failure(422,"VALIDATION_FAILED");
        if (!db.hospitalActive(input.hospitalId()) || !db.accountActive(input.accountId())
                || (input.patientId() != null && !input.hospitalId().toString().equals(users.patientHospital(input.patientId()))))
            throw new Failure(404,"NOT_FOUND");
        db.grant(input.accountId(),input.hospitalId(),input.patientId(),input.role(),
                json.writeValueAsString(input.actions()),
                input.scaleScope() == null ? null : json.writeValueAsString(input.scaleScope()),
                Long.parseLong(actor.accountId()));
        return Map.of("grantId",db.insertedId());
    }

    @PostMapping("/access-grants/{grantId}/revoke")
    public Map<String,String> revoke(Principal principal, @PathVariable long grantId) {
        var actor = manager(principal);
        var grant = db.lockGrant(grantId);
        if (grant == null || (!actor.admin() && (!grant.role().equals("FAMILY")
                || !actor.medical(grant.hospitalId(),"GRANT")))) throw new Failure(404,"NOT_FOUND");
        if (grant.role().equals("SYS_ADMIN") && actor.accountId().equals(grant.accountId()))
            throw new Failure(409,"STATE_CONFLICT");
        db.revoke(grantId);
        return Map.of("grantId",grant.grantId());
    }
}
