package org.adscale;

import org.adscale.common.DatabaseCheck;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.filter.DelegatingFilterProxy;
import tools.jackson.databind.json.JsonMapper;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = "spring.datasource.password=test-only")
class BootstrapTest {
    @MockitoBean
    DatabaseCheck databaseCheck;

    @Test
    void browserRoutesDoNotExposePrivateResources(@Autowired WebApplicationContext context) throws Exception {
        var mvc = MockMvcBuilders.webAppContextSetup(context)
                .addFilters(new DelegatingFilterProxy("springSecurityFilterChain", context)).build();
        for (String page : new String[]{"/", "/login", "/patients/1/scales/rec-01", "/care/1/follow-up"}) {
            mvc.perform(get(page)).andExpect(status().isOk()).andExpect(forwardedUrl("/index.html"));
        }
        for (String path : new String[]{"/api/patients", "/api/attachments/id/content", "/uploads/id",
                "/scales/mmse-v2.json", "/api/unknown"}) {
            mvc.perform(get(path)).andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.code").value("AUTH_REQUIRED"));
        }
        mvc.perform(post("/login")).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("CSRF_INVALID"));
    }

    @Test
    void sessionAndCsrfContract(@Autowired WebApplicationContext context) throws Exception {
        var mvc = MockMvcBuilders.webAppContextSetup(context)
                .addFilters(new DelegatingFilterProxy("springSecurityFilterChain", context)).build();
        mvc.perform(get("/api/auth/me")).andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("AUTH_REQUIRED"));
        mvc.perform(post("/api/patients")).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("CSRF_INVALID"));
        var result = mvc.perform(get("/api/auth/csrf")).andExpect(status().isOk())
                .andExpect(cookie().doesNotExist("XSRF-TOKEN")).andReturn();
        var body = new JsonMapper().readTree(result.getResponse().getContentAsString());
        assertEquals("X-XSRF-TOKEN", body.get("headerName").asString());
        String token = body.get("token").asString();
        assertFalse(token.isBlank());
        mvc.perform(post("/api/patients").session(new MockHttpSession())
                .header("X-XSRF-TOKEN", token))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("CSRF_INVALID"));
        mvc.perform(post("/api/patients")
                .session((MockHttpSession) result.getRequest().getSession(false))
                .header("X-XSRF-TOKEN", token))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("AUTH_REQUIRED"));
    }
}
