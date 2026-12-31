package org.adscale.common;

import java.util.List;

import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.ViewControllerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
public class FrontendRoutes implements WebMvcConfigurer {
    // Keep in sync with frontend/src/router/index.ts. Never forward API or missing asset requests.
    public static final List<String> PAGES = List.of(
            "/", "/login", "/patients", "/patients/{patientId}", "/patients/{patientId}/scales/{recordId}",
            "/exchange", "/scales", "/encounters/{visitId}", "/care", "/care/{visitId}/follow-up",
            "/inbox", "/help");

    @Override
    public void addViewControllers(ViewControllerRegistry registry) {
        for (String page : PAGES) {
            registry.addViewController(page).setViewName("forward:/index.html");
        }
    }
}
