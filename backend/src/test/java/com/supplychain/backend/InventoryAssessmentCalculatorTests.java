package com.supplychain.backend;

import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class InventoryAssessmentCalculatorTests {
    @Test
    void computesExplainableRecommendationFromActualLeadTimeDemand() {
        Map<String, Object> result = assess(20, 5, 5, policy(10, 80, 20, 12, 100, 3),
            actualForecast("SKU-1", "Bearing", "North", 5, 8, 4, 10, 10, 10, 10), null);

        assertEquals("REORDER_RECOMMENDED", result.get("status"));
        Map<?, ?> stock = (Map<?, ?>) result.get("stock");
        assertEquals(15L, stock.get("availableStock"));
        assertEquals(20L, stock.get("inventoryPosition"));
        assertEquals(17L, stock.get("leadTimeDemand"));
        assertEquals(27L, stock.get("reorderPoint"));
        assertEquals(60L, stock.get("suggestedReorderQuantity"));
        Map<?, ?> calculation = (Map<?, ?>) result.get("calculation");
        assertEquals("target stock - inventory position", calculation.get("baseReorderQuantityFormula"));
        assertEquals("ACTUAL", ((Map<?, ?>) result.get("forecast")).get("dataOrigin"));
    }

    @Test
    void doesNotUseSimulatedForecastOrExtrapolateBeyondSevenDays() {
        Map<String, Object> result = assess(20, 5, 0, policy(10, 80, null, null, null, 3),
            simulatedForecast("SKU-1", "Bearing", "North"), null);
        assertNotEquals("REORDER_RECOMMENDED", result.get("status"));
        Map<?, ?> stock = (Map<?, ?>) result.get("stock");
        assertNull(stock.get("reorderPoint"));
        assertNull(stock.get("suggestedReorderQuantity"));
        assertTrue(((List<?>) result.get("reasons")).stream()
            .anyMatch(reason -> reason.toString().contains("Simulated forecast")));

        Map<String, Object> longLead = assess(20, 5, 0, policy(10, 80, null, null, null, 8),
            actualForecast("SKU-1", "Bearing", "North", 1, 1, 1, 1, 1, 1, 1), null);
        assertNull(((Map<?, ?>) longLead.get("stock")).get("reorderPoint"));
        assertTrue(((List<?>) longLead.get("reasons")).stream()
            .anyMatch(reason -> reason.toString().contains("not extrapolated")));
    }

    @Test
    void conflictsWhenPackAdjustedMoqWouldExceedMaximumStock() {
        Map<String, Object> result = assess(20, 5, 0, policy(10, 80, 60, 12, 70, 3),
            actualForecast("SKU-1", "Bearing", "North", 5, 8, 4, 10, 10, 10, 10), null);
        assertEquals("POLICY_CONFLICT", result.get("status"));
        assertEquals(true, result.get("policyConflict"));
        assertNull(((Map<?, ?>) result.get("stock")).get("suggestedReorderQuantity"));
    }

    @Test
    void missingStockAndPolicyInputsRemainUnavailableInsteadOfBecomingZero() {
        Map<String, Object> item = item();
        Map<String, Object> stock = new LinkedHashMap<>();
        stock.put("onHand", 5);
        Map<String, Object> result = InventoryAssessmentCalculator.assess(item, stock, null, null,
            "No actual forecast available");
        Map<?, ?> quantities = (Map<?, ?>) result.get("stock");
        assertNull(quantities.get("allocated"));
        assertNull(quantities.get("availableStock"));
        assertNull(quantities.get("inventoryPosition"));
        assertEquals("INSUFFICIENT_DATA", result.get("status"));
        assertFalse(((List<?>) result.get("missingData")).isEmpty());
    }

    @Test
    void emptyAvailableStockIsCriticalEvenWithoutPolicy() {
        Map<String, Object> result = assess(4, 4, 0, null, null, "No actual forecast");
        assertEquals("CRITICAL_STOCK_RISK", result.get("status"));
        assertEquals(0L, ((Map<?, ?>) result.get("stock")).get("availableStock"));
    }

    @Test
    void rejectsMismatchedForecastIdentity() {
        Map<String, Object> result = assess(20, 5, 0, policy(10, 80, null, null, null, 3),
            actualForecast("SKU-OTHER", "Bearing", "North", 1, 1, 1, 1, 1, 1, 1), null);
        assertNull(((Map<?, ?>) result.get("stock")).get("reorderPoint"));
        assertTrue(((List<?>) result.get("reasons")).stream()
            .anyMatch(reason -> reason.toString().contains("identity does not match")));
    }

    private Map<String, Object> assess(int onHand, int allocated, int incoming,
            Map<String, Object> policy, Map<String, Object> forecast, String error) {
        Map<String, Object> stock = new LinkedHashMap<>();
        stock.put("onHand", onHand);
        stock.put("allocated", allocated);
        stock.put("availableStock", onHand - allocated);
        stock.put("confirmedIncoming", incoming);
        stock.put("inventoryPosition", onHand - allocated + incoming);
        return InventoryAssessmentCalculator.assess(item(), stock, policy, forecast, error);
    }

    private Map<String, Object> item() {
        return new LinkedHashMap<>(Map.of("id", 1L, "sku", "SKU-1", "product_name", "Bearing",
            "warehouse", "North", "product_id", 11L, "warehouse_id", 22L));
    }

    private Map<String, Object> policy(Integer safety, Integer target, Integer moq,
            Integer pack, Integer maximum, Integer lead) {
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("safety_stock", safety);
        values.put("target_stock", target);
        values.put("minimum_order_quantity", moq);
        values.put("pack_size", pack);
        values.put("maximum_stock_level", maximum);
        values.put("supplier_lead_time_days", lead);
        return values;
    }

    private Map<String, Object> actualForecast(String sku, String name, String warehouse, int... quantities) {
        List<Map<String, Object>> days = new ArrayList<>();
        LocalDate date = LocalDate.of(2026, 1, 1);
        for (int i = 0; i < quantities.length; i++) {
            days.add(Map.of("day", i + 1, "date", date.plusDays(i).toString(),
                "predicted_demand", quantities[i]));
        }
        Map<String, Object> product = new LinkedHashMap<>();
        product.put("sku", sku);
        product.put("product_name", name);
        product.put("warehouse", warehouse);
        product.put("data_origin", "ACTUAL");
        product.put("forecast", days);
        product.put("forecast_horizon_days", 7);
        return product;
    }

    private Map<String, Object> simulatedForecast(String sku, String name, String warehouse) {
        Map<String, Object> forecast = actualForecast(sku, name, warehouse, 1, 1, 1, 1, 1, 1, 1);
        forecast.put("data_origin", "SIMULATED");
        return forecast;
    }
}
