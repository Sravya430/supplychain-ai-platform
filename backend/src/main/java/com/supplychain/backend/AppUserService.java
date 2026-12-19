package com.supplychain.backend;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.sql.PreparedStatement;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

@Service
public class AppUserService {
    public static final Set<String> ALLOWED_ROLES = Set.of(
        "ADMIN", "INVENTORY_MANAGER", "OPERATIONS_MANAGER", "VIEWER");

    private final JdbcTemplate jdbc;
    private final String issuer;

    public AppUserService(JdbcTemplate jdbc, @Value("${app.auth.oidc.issuer-uri:}") String issuer) {
        this.jdbc = jdbc;
        this.issuer = normalizeIssuer(issuer);
    }

    public Optional<LocalAppUser> findByIdentity(String oidcIssuer, String subject) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
            SELECT id, oidc_issuer, oidc_subject, display_name, email, enabled
            FROM app_users WHERE oidc_issuer = ? AND oidc_subject = ?
            """, normalizeIssuer(oidcIssuer), subject);
        if (rows.isEmpty()) return Optional.empty();
        Map<String, Object> row = rows.get(0);
        long id = ((Number) row.get("id")).longValue();
        Set<String> roles = new LinkedHashSet<>(jdbc.queryForList(
            "SELECT role FROM app_user_roles WHERE user_id = ? ORDER BY role", String.class, id));
        return Optional.of(new LocalAppUser(id, (String) row.get("oidc_issuer"),
            (String) row.get("oidc_subject"), (String) row.get("display_name"),
            (String) row.get("email"), Boolean.TRUE.equals(row.get("enabled")), roles));
    }

    public LocalAppUser requireCurrentUser() {
        OidcUser user = currentOidcUser();
        LocalAppUser mapped = findByIdentity(user.getIssuer().toString(), user.getSubject())
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED,
                "Application access is not provisioned"));
        if (!mapped.enabled()) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,
            "Application access is disabled");
        return mapped;
    }

    public long requireCurrentUserId() {
        return requireCurrentUser().id();
    }

    public String configuredIssuer() {
        if (issuer.isBlank()) throw new IllegalStateException("OIDC issuer is not configured");
        return issuer;
    }

    @Transactional
    public LocalAppUser create(String subject, String displayName, String email, Set<String> roles, long actorId) {
        validateSubject(subject);
        if (displayName != null && displayName.trim().length() > 200) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Display name must be 200 characters or fewer");
        }
        if (email != null && !email.isBlank()
                && (email.trim().length() > 320 || !email.trim().matches("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$"))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Email address format is invalid");
        }
        Set<String> normalizedRoles = validateRoles(roles);
        KeyHolder key = new GeneratedKeyHolder();
        try {
            jdbc.update(connection -> {
                PreparedStatement statement = connection.prepareStatement("""
                    INSERT INTO app_users (oidc_issuer, oidc_subject, display_name, email, enabled)
                    VALUES (?, ?, ?, ?, TRUE)
                    """, Statement.RETURN_GENERATED_KEYS);
                statement.setString(1, configuredIssuer());
                statement.setString(2, subject.trim());
                statement.setString(3, trimToNull(displayName));
                statement.setString(4, trimToNull(email));
                return statement;
            }, key);
        } catch (DuplicateKeyException duplicate) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "An application mapping already exists for this OIDC subject");
        }
        long id = generatedId(key);
        replaceRoles(id, normalizedRoles);
        recordSecurityChange(actorId, id, "USER_CREATED", "roles=" + String.join(",", normalizedRoles));
        return findById(id).orElseThrow();
    }

    public List<LocalAppUser> listUsers() {
        List<Long> ids = jdbc.queryForList("SELECT id FROM app_users ORDER BY id", Long.class);
        List<LocalAppUser> users = new ArrayList<>();
        for (Long id : ids) findById(id).ifPresent(users::add);
        return users;
    }

    @Transactional
    public LocalAppUser updateRoles(long id, Set<String> roles, long actorId) {
        requireUserExists(id);
        Set<String> next = validateRoles(roles);
        LocalAppUser prior = findById(id).orElseThrow();
        if (prior.enabled() && prior.roles().contains("ADMIN") && !next.contains("ADMIN")
                && enabledAdminCount() <= 1) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "The last enabled administrator cannot lose the ADMIN role");
        }
        replaceRoles(id, next);
        jdbc.update("UPDATE app_users SET updated_at = CURRENT_TIMESTAMP WHERE id = ?", id);
        recordSecurityChange(actorId, id, "USER_ROLES_CHANGED",
            "before=" + String.join(",", prior.roles()) + ";after=" + String.join(",", next));
        return findById(id).orElseThrow();
    }

    @Transactional
    public LocalAppUser setEnabled(long id, boolean enabled, long actorId) {
        LocalAppUser prior = requireUserExists(id);
        if (prior.enabled() && prior.roles().contains("ADMIN") && !enabled && enabledAdminCount() <= 1) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "The last enabled administrator cannot be disabled");
        }
        jdbc.update("UPDATE app_users SET enabled = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?", enabled, id);
        recordSecurityChange(actorId, id, enabled ? "USER_ENABLED" : "USER_DISABLED",
            "before=" + prior.enabled() + ";after=" + enabled);
        return findById(id).orElseThrow();
    }

    public Optional<LocalAppUser> findById(long id) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
            SELECT oidc_issuer, oidc_subject FROM app_users WHERE id = ?
            """, id);
        if (rows.isEmpty()) return Optional.empty();
        return findByIdentity((String) rows.get(0).get("oidc_issuer"),
            (String) rows.get(0).get("oidc_subject"));
    }

    public void recordOperationalEvent(long actorId, String action, String entityType,
            Object entityId, String details) {
        jdbc.update("""
            INSERT INTO application_audit_events (actor_user_id, action, entity_type, entity_id, details)
            VALUES (?, ?, ?, ?, ?)
            """, actorId, action, entityType, entityId == null ? null : String.valueOf(entityId),
            details == null ? "" : details);
    }

    private void replaceRoles(long userId, Set<String> roles) {
        jdbc.update("DELETE FROM app_user_roles WHERE user_id = ?", userId);
        for (String role : roles) jdbc.update(
            "INSERT INTO app_user_roles (user_id, role) VALUES (?, ?)", userId, role);
    }

    private int enabledAdminCount() {
        Integer count = jdbc.queryForObject("""
            SELECT COUNT(DISTINCT u.id) FROM app_users u
            JOIN app_user_roles r ON r.user_id = u.id
            WHERE u.enabled = TRUE AND r.role = 'ADMIN'
            """, Integer.class);
        return count == null ? 0 : count;
    }

    private void recordSecurityChange(long actorId, long subjectId, String action, String details) {
        jdbc.update("""
            INSERT INTO app_security_audit (actor_user_id, subject_user_id, action, details)
            VALUES (?, ?, ?, ?)
            """, actorId, subjectId, action, details);
        recordOperationalEvent(actorId, action, "APP_USER", subjectId, details);
    }

    private static OidcUser currentOidcUser() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated() || !(auth.getPrincipal() instanceof OidcUser user)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authentication required");
        }
        return user;
    }

    static Set<String> validateRoles(Set<String> roles) {
        if (roles == null || roles.isEmpty() || !ALLOWED_ROLES.containsAll(roles)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "One or more roles are invalid");
        }
        return Set.copyOf(roles);
    }

    private static void validateSubject(String subject) {
        if (subject == null || subject.isBlank() || subject.length() > 255) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A valid OIDC subject is required");
        }
    }

    private static String normalizeIssuer(String issuer) {
        return issuer == null ? "" : issuer.trim().replaceAll("/+$", "");
    }

    private static String trimToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private LocalAppUser requireUserExists(long id) {
        return findById(id).orElseThrow(() -> new ResponseStatusException(
            HttpStatus.NOT_FOUND, "Application user not found"));
    }

    private static long generatedId(KeyHolder key) {
        Number value = key.getKeyList().isEmpty() ? null
            : (Number) key.getKeyList().get(0).get("id");
        if (value == null) throw new IllegalStateException("Database did not return an application user id");
        return value.longValue();
    }

    public record LocalAppUser(long id, String issuer, String subject, String displayName,
            String email, boolean enabled, Set<String> roles) {}

    public record SessionUser(long id, String displayName, String email, Set<String> roles) {}
}
