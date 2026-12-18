package com.supplychain.backend;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Set;

@RestController
@RequestMapping("/api/admin/users")
public class AdminUserController {
    private final AppUserService users;

    public AdminUserController(AppUserService users) { this.users = users; }

    @GetMapping
    public List<AppUserService.LocalAppUser> list() { return users.listUsers(); }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public AppUserService.LocalAppUser create(@RequestBody UserMappingRequest request) {
        return users.create(request.subject(), request.displayName(), request.email(),
            request.roles(), users.requireCurrentUserId());
    }

    @PutMapping("/{id}/roles")
    public AppUserService.LocalAppUser roles(@PathVariable long id, @RequestBody RoleUpdateRequest request) {
        return users.updateRoles(id, request.roles(), users.requireCurrentUserId());
    }

    @PutMapping("/{id}/enabled")
    public AppUserService.LocalAppUser enabled(@PathVariable long id, @RequestBody EnabledUpdateRequest request) {
        return users.setEnabled(id, request.enabled(), users.requireCurrentUserId());
    }

    public record UserMappingRequest(String subject, String displayName, String email, Set<String> roles) {}
    public record RoleUpdateRequest(Set<String> roles) {}
    public record EnabledUpdateRequest(boolean enabled) {}
}
