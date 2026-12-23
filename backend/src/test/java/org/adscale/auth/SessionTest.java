package org.adscale.auth;

import java.util.List;
import org.adscale.common.DatabaseCheck;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.filter.DelegatingFilterProxy;
import tools.jackson.databind.json.JsonMapper;

import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = "spring.datasource.password=test-only")
class SessionTest {
    @MockitoBean DatabaseCheck check;
    @MockitoBean IdentityMapper users;

    @Test
    void prefixedBcryptAndLogoutExpireSessionCookie(@Autowired WebApplicationContext context,
                                                     @Autowired PasswordEncoder encoder) throws Exception {
        var mvc = MockMvcBuilders.webAppContextSetup(context)
                .addFilters(new DelegatingFilterProxy("springSecurityFilterChain", context)).build();
        var session = new MockHttpSession();
        var json = new JsonMapper();
        String hash = encoder.encode("fixture");
        assertTrue(hash.startsWith("{bcrypt}$2"));
        when(users.login("staff")).thenReturn(new IdentityMapper.User(1, "Staff", hash, 0));
        when(users.activeName(1,0)).thenReturn("Staff");
        var csrf = mvc.perform(get("/api/auth/csrf").session(session)).andReturn();
        String token = json.readTree(csrf.getResponse().getContentAsString()).get("token").asString();
        mvc.perform(post("/api/auth/login").session(session).header("X-XSRF-TOKEN",token)
                .contentType("application/json").content("{\"username\":\"staff\",\"password\":\"fixture\"}"))
                .andExpect(status().isOk());
        var refreshed = mvc.perform(get("/api/auth/csrf").session(session)).andReturn();
        String current = json.readTree(refreshed.getResponse().getContentAsString()).get("token").asString();
        mvc.perform(post("/api/auth/logout").session(session).header("X-XSRF-TOKEN",current))
                .andExpect(status().isOk()).andExpect(cookie().maxAge("JSESSIONID",0))
                .andExpect(cookie().path("JSESSIONID","/"));
        assertTrue(session.isInvalid());
    }

    @Test
    void legacyBcryptLoginRotatesSessionAndReloadsGrants(@Autowired WebApplicationContext context) throws Exception {
        var mvc = MockMvcBuilders.webAppContextSetup(context)
                .addFilters(new DelegatingFilterProxy("springSecurityFilterChain", context)).build();
        var session = new MockHttpSession();
        String original = session.getId();
        var result = mvc.perform(get("/api/auth/csrf").session(session)).andReturn();
        String token = new JsonMapper().readTree(result.getResponse().getContentAsString()).get("token").asString();
        when(users.login("demo")).thenReturn(new IdentityMapper.User(7, "Demo",
                new BCryptPasswordEncoder().encode("fixture"),0));
        when(users.activeName(7,0)).thenReturn("Demo");
        when(users.grants(7)).thenReturn(List.of(new IdentityMapper.Grant("1","2","FAMILY","[\"READ\"]",null)));
        mvc.perform(post("/api/auth/login").session(session).header("X-XSRF-TOKEN",token)
                .contentType("application/json").content("{\"username\":\"demo\",\"password\":\"fixture\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.grants[0].patientId").value("2"));
        assertNotEquals(original, session.getId());
        mvc.perform(post("/api/auth/logout").session(session).header("X-XSRF-TOKEN",token))
                .andExpect(status().isForbidden());
        when(users.grants(7)).thenReturn(List.of());
        mvc.perform(get("/api/auth/me").session(session)).andExpect(jsonPath("$.grants").isEmpty());
        when(users.activeName(7,0)).thenReturn(null);
        mvc.perform(get("/api/auth/me").session(session)).andExpect(status().isUnauthorized());
    }
}
