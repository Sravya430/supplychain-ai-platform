package com.supplychain.backend;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.http.MediaType;

import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.oidcLogin;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class BackendHardeningAndCrudTests {
    private static final String ISSUER = "https://security-tests.example/realm";

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;

    private String adminSubject;

    @BeforeEach
    void setUp() {
        jdbc.update("DELETE FROM goods_receipts");
        jdbc.update("DELETE FROM purchase_order_lines");
        jdbc.update("DELETE FROM purchase_orders");
        jdbc.update("DELETE FROM inventory_allocations");
        jdbc.update("DELETE FROM inventory_movements");
        jdbc.update("DELETE FROM inventory_assessment_reviews");
        jdbc.update("DELETE FROM replenishment_policies");
        jdbc.update("DELETE FROM inventory");
        jdbc.update("DELETE FROM products");
        jdbc.update("DELETE FROM warehouses");
        jdbc.update("DELETE FROM shipments");
        jdbc.update("DELETE FROM suppliers");
        jdbc.update("DELETE FROM app_security_audit");
        jdbc.update("DELETE FROM application_audit_events");
        jdbc.update("DELETE FROM app_user_roles");
        jdbc.update("DELETE FROM app_users");

        adminSubject = "admin-" + UUID.randomUUID();
        jdbc.update("INSERT INTO app_users (oidc_issuer, oidc_subject, display_name, email, enabled) VALUES (?, ?, ?, ?, TRUE)",
            ISSUER, adminSubject, "Test Admin", "admin@example.test");
        Long id = jdbc.queryForObject("SELECT id FROM app_users WHERE oidc_issuer=? AND oidc_subject=?",
            Long.class, ISSUER, adminSubject);
        jdbc.update("INSERT INTO app_user_roles (user_id, role) VALUES (?, 'ADMIN')", id);
    }

    @Test
    void apiResponsesIncludeHardenedSecurityHeaders() throws Exception {
        mvc.perform(get("/api/health"))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Content-Type-Options", "nosniff"))
            .andExpect(header().string("X-Frame-Options", "DENY"))
            .andExpect(header().string("Referrer-Policy", "no-referrer"))
            .andExpect(header().string("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'"))
            .andExpect(header().string("Permissions-Policy", "camera=(), microphone=(), geolocation=()"));
    }

    @Test
    void malformedJsonAndInvalidPathIdsReturnSanitizedBadRequest() throws Exception {
        mvc.perform(post("/api/suppliers").with(oidc(adminSubject)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{bad-json"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.detail").value("Malformed or unreadable request body."));

        mvc.perform(get("/api/inventory/not-a-number").with(oidc(adminSubject)))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.detail").value("Invalid request parameter value."));
    }

    @Test
    void supplierCrudValidatesEmailRatingAndDuplicateCode() throws Exception {
        // Invalid email rejected
        mvc.perform(post("/api/suppliers").with(oidc(adminSubject)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"supplierCode\":\"SUP-BAD\",\"supplierName\":\"Bad Email\",\"email\":\"not-an-email\",\"status\":\"ACTIVE\"}"))
            .andExpect(status().isBadRequest());

        // Invalid rating > 5 rejected
        mvc.perform(post("/api/suppliers").with(oidc(adminSubject)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"supplierCode\":\"SUP-RATE\",\"supplierName\":\"Bad Rating\",\"rating\":5.5,\"status\":\"ACTIVE\"}"))
            .andExpect(status().isBadRequest());

        // Valid create (with leading/trailing whitespace trimmed)
        mvc.perform(post("/api/suppliers").with(oidc(adminSubject)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"supplierCode\":\" SUP-100 \",\"supplierName\":\" Acme Corp \",\"email\":\"ops@acme.test\",\"rating\":4.5,\"status\":\"ACTIVE\"}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.supplier_code").value("SUP-100"))
            .andExpect(jsonPath("$.supplier_name").value("Acme Corp"));

        // Duplicate code returns 409 Conflict
        mvc.perform(post("/api/suppliers").with(oidc(adminSubject)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"supplierCode\":\"SUP-100\",\"supplierName\":\"Duplicate Corp\",\"status\":\"ACTIVE\"}"))
            .andExpect(status().isConflict());

        Long supplierId = jdbc.queryForObject("SELECT id FROM suppliers WHERE supplier_code = 'SUP-100'", Long.class);

        // Update
        mvc.perform(put("/api/suppliers/" + supplierId).with(oidc(adminSubject)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"supplierCode\":\"SUP-100\",\"supplierName\":\"Acme Updated\",\"rating\":4.8,\"status\":\"UNDER_REVIEW\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("UNDER_REVIEW"));

        // Delete
        mvc.perform(delete("/api/suppliers/" + supplierId).with(oidc(adminSubject)).with(csrf()))
            .andExpect(status().isNoContent());
    }

    @Test
    void shipmentCrudHandlesStatusTransitionsAndDuplicateTracking() throws Exception {
        mvc.perform(post("/api/shipments").with(oidc(adminSubject)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"trackingNumber\":\" TRK-100 \",\"sku\":\"SKU-1\",\"productName\":\"Widget\",\"quantity\":10,\"origin\":\"Mumbai\",\"destination\":\"Delhi\",\"status\":\"PENDING\"}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.tracking_number").value("TRK-100"))
            .andExpect(jsonPath("$.status").value("PENDING"));

        // Duplicate tracking rejected with 409
        mvc.perform(post("/api/shipments").with(oidc(adminSubject)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"trackingNumber\":\"TRK-100\",\"sku\":\"SKU-1\",\"productName\":\"Widget\",\"quantity\":5,\"origin\":\"Mumbai\",\"destination\":\"Delhi\",\"status\":\"PENDING\"}"))
            .andExpect(status().isConflict());

        Long shipmentId = jdbc.queryForObject("SELECT id FROM shipments WHERE tracking_number = 'TRK-100'", Long.class);

        // Update status transition
        mvc.perform(put("/api/shipments/" + shipmentId).with(oidc(adminSubject)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"trackingNumber\":\"TRK-100\",\"sku\":\"SKU-1\",\"productName\":\"Widget\",\"quantity\":10,\"origin\":\"Mumbai\",\"destination\":\"Delhi\",\"status\":\"IN_TRANSIT\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("IN_TRANSIT"));

        // Delete
        mvc.perform(delete("/api/shipments/" + shipmentId).with(oidc(adminSubject)).with(csrf()))
            .andExpect(status().isNoContent());
    }

    @Test
    void concurrentAllocationsCannotExceedAvailableStock() throws Exception {
        mvc.perform(post("/api/inventory").with(oidc(adminSubject)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"sku\":\"CONC-1\",\"productName\":\"Limited Stock\",\"category\":\"Test\",\"quantity\":10,\"unitPrice\":5.00,\"warehouse\":\"Central\"}"))
            .andExpect(status().isCreated());
        Long inventoryId = jdbc.queryForObject("SELECT id FROM inventory WHERE sku = 'CONC-1'", Long.class);

        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService executor = Executors.newFixedThreadPool(2);
        try {
            Future<Integer> first = executor.submit(() -> attemptAllocation(inventoryId, "ALLOC-A", 7, ready, start));
            Future<Integer> second = executor.submit(() -> attemptAllocation(inventoryId, "ALLOC-B", 7, ready, start));
            ready.await();
            start.countDown();
            int s1 = first.get();
            int s2 = second.get();
            int createdCount = (s1 == 201 ? 1 : 0) + (s2 == 201 ? 1 : 0);
            int rejectedCount = (s1 == 400 ? 1 : 0) + (s2 == 400 ? 1 : 0);
            assertEquals(1, createdCount);
            assertEquals(1, rejectedCount);
        } finally {
            executor.shutdownNow();
        }

        mvc.perform(get("/api/inventory/" + inventoryId + "/stock").with(oidc(adminSubject)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.onHand").value(10))
            .andExpect(jsonPath("$.allocated").value(7))
            .andExpect(jsonPath("$.availableStock").value(3));
    }

    @Test
    void adminUserValidationRejectsInvalidEmail() throws Exception {
        mvc.perform(post("/api/admin/users").with(oidc(adminSubject)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"subject\":\"bad-email-user\",\"displayName\":\"Test\",\"email\":\"invalid\",\"roles\":[\"VIEWER\"]}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.detail").value("Email address format is invalid"));
    }

    private int attemptAllocation(long inventoryId, String reference, int quantity,
            CountDownLatch ready, CountDownLatch start) throws Exception {
        ready.countDown();
        start.await();
        return mvc.perform(post("/api/inventory/" + inventoryId + "/allocations")
                .with(oidc(adminSubject)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"allocationReference\":\"" + reference + "\",\"quantity\":" + quantity + "}"))
            .andReturn().getResponse().getStatus();
    }

    private static org.springframework.test.web.servlet.request.RequestPostProcessor oidc(String subject) {
        Instant issuedAt = Instant.now();
        return oidcLogin().idToken(token -> token.claim("iss", ISSUER).claim("sub", subject)
            .issuedAt(issuedAt).expiresAt(issuedAt.plusSeconds(3600)));
    }
}
