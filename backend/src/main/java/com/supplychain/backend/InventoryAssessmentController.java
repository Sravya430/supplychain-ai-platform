package com.supplychain.backend;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/inventory")
public class InventoryAssessmentController {
    private final JdbcTemplate jdbc;
    private final RestClient aiClient;
    private final AppUserService users;

    public InventoryAssessmentController(
            JdbcTemplate jdbc,
            AppUserService users,
            @Value("${app.ai-service.base-url:http://localhost:8001}") String aiBaseUrl) {
        this.jdbc = jdbc;
        this.users = users;
        this.aiClient = RestClient.create(aiBaseUrl);
    }

    @GetMapping("/assessments")
    public List<Map<String, Object>> getAllAssessments() {
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT * FROM inventory ORDER BY id");
        ForecastSnapshot forecast = fetchActualForecast();
        return rows.stream().map(item -> assess(item, forecast)).toList();
    }

    @GetMapping("/{id}/assessment")
    public Map<String, Object> getAssessment(@PathVariable long id) {
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT * FROM inventory WHERE id = ?", id);
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Inventory item not found");
        return assess(rows.get(0), fetchActualForecast());
    }

    @org.springframework.web.bind.annotation.PostMapping("/{id}/assessment/review")
    @Transactional
    public Map<String, Object> reviewAssessment(
            @PathVariable long id, @org.springframework.web.bind.annotation.RequestBody AssessmentReviewRequest request) {
        if (request == null || request.assessmentKey() == null || request.assessmentKey().isBlank()
                || request.decision() == null
                || !List.of("ACCEPTED", "DEFERRED", "DISMISSED").contains(request.decision().toUpperCase())
                || (request.note() != null && request.note().length() > 500)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                "A current assessment key and ACCEPTED, DEFERRED, or DISMISSED decision are required");
        }
        Map<String, Object> current = getAssessment(id);
        if (!"REORDER_RECOMMENDED".equals(current.get("status"))
                || !request.assessmentKey().equals(current.get("assessmentKey"))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "This assessment is no longer eligible for review; refresh it before deciding");
        }
        String decision = request.decision().toUpperCase();
        int changed = jdbc.update("""
            UPDATE inventory_assessment_reviews SET decision = ?, note = ?, updated_at = CURRENT_TIMESTAMP
            WHERE inventory_id = ? AND assessment_key = ?
            """, decision, request.note(), id, request.assessmentKey());
        if (changed == 0) {
            try {
                jdbc.update("""
                    INSERT INTO inventory_assessment_reviews (inventory_id, assessment_key, decision, note)
                    VALUES (?, ?, ?, ?)
                    """, id, request.assessmentKey(), decision, request.note());
            } catch (DuplicateKeyException duplicate) {
                jdbc.update("""
                    UPDATE inventory_assessment_reviews SET decision = ?, note = ?, updated_at = CURRENT_TIMESTAMP
                    WHERE inventory_id = ? AND assessment_key = ?
                    """, decision, request.note(), id, request.assessmentKey());
            }
        }
        users.recordOperationalEvent(users.requireCurrentUserId(), "ASSESSMENT_REVIEWED", "INVENTORY", id,
            "decision=" + decision + ";assessmentKey=" + request.assessmentKey());
        return getAssessment(id);
    }

    private Map<String, Object> assess(Map<String, Object> item, ForecastSnapshot snapshot) {
        long id = ((Number) item.get("id")).longValue();
        int onHand = ((Number) item.get("quantity")).intValue();
        int allocated = jdbc.queryForObject("""
            SELECT COALESCE(SUM(quantity), 0) FROM inventory_allocations
            WHERE inventory_id = ? AND status = 'ACTIVE'
            """, Integer.class, id);
        int incoming = jdbc.queryForObject("""
            SELECT COALESCE(SUM(pol.ordered_quantity - pol.received_quantity), 0)
            FROM purchase_order_lines pol
            JOIN purchase_orders po ON po.id = pol.purchase_order_id
            WHERE pol.inventory_id = ? AND po.status IN ('ORDERED', 'PARTIALLY_RECEIVED')
            """, Integer.class, id);
        Map<String, Object> stock = new LinkedHashMap<>();
        stock.put("onHand", onHand);
        stock.put("allocated", allocated);
        stock.put("availableStock", onHand - allocated);
        stock.put("confirmedIncoming", incoming);
        stock.put("inventoryPosition", onHand - allocated + incoming);

        List<Map<String, Object>> policies = jdbc.queryForList("""
            SELECT * FROM replenishment_policies
            WHERE inventory_id = ? AND status = 'ACTIVE' AND effective_date <= CURRENT_DATE
            ORDER BY effective_date DESC, id DESC LIMIT 1
            """, id);
        Map<String, Object> policy = policies.isEmpty() ? null : policies.get(0);
        Map<String, Object> forecastProduct = findActualForecast(item, snapshot.response());
        String forecastReason = snapshot.reason();
        if (snapshot.response() != null && forecastProduct == null) {
            Map<?, ?> data = map(snapshot.response().get("data"));
            if (data != null && "SIMULATED".equals(data.get("data_origin"))) {
                forecastReason = "AI service returned SIMULATED data; LIVE assessment requires ACTUAL demand.";
            }
        }
        Map<String, Object> result = InventoryAssessmentCalculator.assess(
            item, stock, policy, forecastProduct, forecastProduct == null
                ? (forecastReason == null
                    ? "No actual forecast series matches this exact product and warehouse identity."
                    : forecastReason)
                : null);
        String key = String.valueOf(result.get("assessmentKey"));
        boolean eligible = "REORDER_RECOMMENDED".equals(result.get("status"));
        Map<String, Object> review = new LinkedHashMap<>();
        review.put("available", eligible);
        review.put("decision", eligible ? "PENDING" : null);
        review.put("note", null);
        if (eligible) {
            List<Map<String, Object>> reviews = jdbc.queryForList("""
                SELECT decision, note FROM inventory_assessment_reviews
                WHERE inventory_id = ? AND assessment_key = ?
                """, id, key);
            if (!reviews.isEmpty()) {
                review.put("decision", reviews.get(0).get("decision"));
                review.put("note", reviews.get(0).get("note"));
            }
        }
        result.put("review", review);
        return result;
    }

    private ForecastSnapshot fetchActualForecast() {
        try {
            Map<?, ?> response = aiClient.get()
                .uri(uriBuilder -> uriBuilder.path("/api/forecast/demand")
                    .queryParam("source", "actual").build())
                .retrieve().body(Map.class);
            if (response == null) return new ForecastSnapshot(null, "AI service returned an empty response.");
            return new ForecastSnapshot(response, null);
        } catch (RestClientResponseException error) {
            String body = error.getResponseBodyAsString();
            return new ForecastSnapshot(null, "Forecast service returned HTTP "
                + error.getStatusCode().value() + (body.isBlank() ? "." : ": " + body));
        } catch (ResourceAccessException error) {
            return new ForecastSnapshot(null, "AI forecasting service is unreachable.");
        }
    }

    private Map<String, Object> findActualForecast(Map<String, Object> item, Map<?, ?> response) {
        if (response == null || !Boolean.TRUE.equals(response.get("success"))) return null;
        Map<?, ?> data = map(response.get("data"));
        if (data == null || !"ACTUAL".equals(data.get("data_origin"))) return null;
        Object rawResults = data.get("results");
        if (!(rawResults instanceof List<?> results)) return null;
        for (Object raw : results) {
            Map<?, ?> product = map(raw);
            if (product == null || !"ACTUAL".equals(product.get("data_origin"))) continue;
            if (same(product.get("sku"), item.get("sku"))
                    && same(product.get("product_name"), item.get("product_name"))
                    && same(product.get("warehouse"), item.get("warehouse"))) {
                Map<String, Object> found = new LinkedHashMap<>();
                product.forEach((key, value) -> found.put(String.valueOf(key), value));
                found.put("forecast_horizon_days", data.get("forecast_horizon_days"));
                return found;
            }
        }
        return null;
    }

    private boolean same(Object left, Object right) {
        if (left == null || right == null) return false;
        return left.toString().trim().replaceAll("\\s+", " ")
            .equalsIgnoreCase(right.toString().trim().replaceAll("\\s+", " "));
    }

    private Map<?, ?> map(Object value) { return value instanceof Map<?, ?> map ? map : null; }

    private record ForecastSnapshot(Map<?, ?> response, String reason) {}
}
