package com.supplychain.backend;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequestMapping("/api/auth")
public class AuthenticationController {
    private final AppUserService users;
    private final boolean oidcEnabled;

    public AuthenticationController(AppUserService users,
            @Value("${app.auth.enabled:false}") boolean oidcEnabled) {
        this.users = users;
        this.oidcEnabled = oidcEnabled;
    }

    @GetMapping("/config")
    public Map<String, Object> config() {
        return Map.of("authenticationEnabled", oidcEnabled);
    }

    @GetMapping("/csrf")
    public Map<String, String> csrf(CsrfToken token) {
        return Map.of("headerName", token.getHeaderName(), "token", token.getToken());
    }

    @GetMapping("/session")
    public Map<String, Object> session() {
        AppUserService.LocalAppUser user = users.requireCurrentUser();
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("id", user.id());
        result.put("displayName", user.displayName());
        result.put("email", user.email());
        result.put("roles", user.roles());
        return result;
    }
}
