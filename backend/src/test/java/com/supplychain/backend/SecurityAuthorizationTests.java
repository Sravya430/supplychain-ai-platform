package com.supplychain.backend;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.oidcLogin;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class SecurityAuthorizationTests {
    private static final String ISSUER = "https://security-tests.example/realm";

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;

    @BeforeEach
    void clearSecurityMappings() {
        jdbc.update("DELETE FROM app_security_audit");
        jdbc.update("DELETE FROM application_audit_events");
        jdbc.update("DELETE FROM inventory_movements");
        jdbc.update("DELETE FROM app_user_roles");
        jdbc.update("DELETE FROM app_users");
    }

    @Test
    void livenessIsPublicButOperationalAndDatabaseRoutesRequireAuthentication() throws Exception {
        mvc.perform(get("/api/health")).andExpect(status().isOk());
        mvc.perform(get("/api/health/database")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/inventory")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/inventory").with(csrf())
            .contentType("application/json")
            .content("{}"))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void viewerCanReadButCannotMutateInventory() throws Exception {
        String subject = provision("VIEWER", true);
        mvc.perform(get("/api/inventory").with(oidc(subject)))
            .andExpect(status().isOk());
        mvc.perform(post("/api/inventory").with(oidc(subject)).with(csrf())
            .contentType("application/json")
            .content("{\"sku\":\"SEC-VIEW\",\"productName\":\"Viewer item\",\"quantity\":2,\"unitPrice\":1.00,\"warehouse\":\"North\"}"))
            .andExpect(status().isForbidden());
    }

    @Test
    void inventoryManagerCanCreateInventoryAndActorComesFromOidcSubject() throws Exception {
        String subject = provision("INVENTORY_MANAGER", true);
        mvc.perform(post("/api/inventory").with(oidc(subject)).with(csrf())
            .contentType("application/json")
            .content("{\"sku\":\"SEC-INV\",\"productName\":\"Inventory item\",\"quantity\":2,\"unitPrice\":1.00,\"warehouse\":\"North\"}"))
            .andExpect(status().isCreated());

        Integer movements = jdbc.queryForObject("SELECT COUNT(*) FROM inventory_movements", Integer.class);
        Integer events = jdbc.queryForObject("SELECT COUNT(*) FROM application_audit_events", Integer.class);
        org.junit.jupiter.api.Assertions.assertEquals(1, movements);
        org.junit.jupiter.api.Assertions.assertEquals(1, events);
        org.junit.jupiter.api.Assertions.assertEquals(subject,
            jdbc.queryForObject("SELECT u.oidc_subject FROM application_audit_events e JOIN app_users u ON u.id=e.actor_user_id", String.class));
    }

    @Test
    void operationsManagerCanManageSupplierButCannotCreateInventory() throws Exception {
        String subject = provision("OPERATIONS_MANAGER", true);
        mvc.perform(post("/api/suppliers").with(oidc(subject)).with(csrf())
            .contentType("application/json")
            .content("{\"supplierCode\":\"SEC-OPS\",\"supplierName\":\"Operations supplier\",\"status\":\"ACTIVE\"}"))
            .andExpect(status().isCreated());
        mvc.perform(post("/api/inventory").with(oidc(subject)).with(csrf())
            .contentType("application/json")
            .content("{\"sku\":\"SEC-OPS-ITEM\",\"productName\":\"Denied item\",\"quantity\":2,\"unitPrice\":1.00,\"warehouse\":\"North\"}"))
            .andExpect(status().isForbidden());
    }

    @Test
    void disabledUserIsRejectedEvenWhenOidcSessionIsPresent() throws Exception {
        String subject = provision("VIEWER", false);
        mvc.perform(get("/api/inventory").with(oidc(subject)))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void adminCanManageApplicationIdentityMappings() throws Exception {
        String subject = provision("ADMIN", true);
        mvc.perform(get("/api/admin/users").with(oidc(subject)))
            .andExpect(status().isOk());
        mvc.perform(post("/api/admin/users").with(oidc(subject)).with(csrf())
            .contentType("application/json")
            .content("{\"subject\":\"provisioned-subject\",\"displayName\":\"New User\",\"email\":\"new@example.test\",\"roles\":[\"VIEWER\"]}"))
            .andExpect(status().isCreated());
        org.junit.jupiter.api.Assertions.assertEquals(1,
            jdbc.queryForObject("SELECT COUNT(*) FROM app_security_audit WHERE action='USER_CREATED'", Integer.class));
    }

    @Test
    void csrfIsRequiredForAuthenticatedMutation() throws Exception {
        String subject = provision("OPERATIONS_MANAGER", true);
        mvc.perform(post("/api/suppliers").with(oidc(subject))
            .contentType("application/json")
            .content("{\"supplierCode\":\"SEC-CSRF\",\"supplierName\":\"CSRF test\",\"status\":\"ACTIVE\"}"))
            .andExpect(status().isForbidden());
    }

    private String provision(String role, boolean enabled) {
        String subject = "security-" + UUID.randomUUID();
        jdbc.update("INSERT INTO app_users (oidc_issuer, oidc_subject, display_name, email, enabled) VALUES (?, ?, ?, ?, ?)",
            ISSUER, subject, "Security Test", "security@example.test", enabled);
        Long id = jdbc.queryForObject("SELECT id FROM app_users WHERE oidc_issuer=? AND oidc_subject=?",
            Long.class, ISSUER, subject);
        jdbc.update("INSERT INTO app_user_roles (user_id, role) VALUES (?, ?)", id, role);
        return subject;
    }

    private static org.springframework.test.web.servlet.request.RequestPostProcessor oidc(String subject) {
        Instant issuedAt = Instant.now();
        return oidcLogin().idToken(token -> token.claim("iss", ISSUER).claim("sub", subject)
            .issuedAt(issuedAt).expiresAt(issuedAt.plusSeconds(3600)));
    }
}
