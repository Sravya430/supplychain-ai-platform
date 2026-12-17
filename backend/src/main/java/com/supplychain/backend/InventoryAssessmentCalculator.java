package com.supplychain.backend;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.time.LocalDate;

/** Deterministic, explainable assessment rules shared by inventory assessment endpoints. */
public final class InventoryAssessmentCalculator {
    private InventoryAssessmentCalculator() {}

    public static Map<String, Object> assess(
            Map<String, Object> item,
            Map<String, Object> stock,
            Map<String, Object> policy,
            Map<String, Object> forecastProduct,
            String forecastUnavailableReason) {
        List<String> missing = new ArrayList<>();
        List<String> warnings = new ArrayList<>();
        List<String> reasons = new ArrayList<>();
        Map<String, Object> quantities = new LinkedHashMap<>();
        Map<String, Object> policyValues = policy == null ? new LinkedHashMap<>() : new LinkedHashMap<>(policy);
        Map<String, Object> steps = new LinkedHashMap<>();

        Long onHand = number(stock.get("onHand"));
        Long allocated = number(stock.get("allocated"));
        Long incoming = number(stock.get("confirmedIncoming"));
        Long available = number(stock.get("availableStock"));
        Long position = number(stock.get("inventoryPosition"));
        putInput(quantities, missing, "onHand", onHand);
        putInput(quantities, missing, "allocated", allocated);
        putInput(quantities, missing, "availableStock", available);
        putInput(quantities, missing, "confirmedIncoming", incoming);
        putInput(quantities, missing, "inventoryPosition", position);

        Integer safety = integer(policyValues.get("safety_stock"));
        Integer target = integer(policyValues.get("target_stock"));
        Integer moq = integer(policyValues.get("minimum_order_quantity"));
        Integer pack = integer(policyValues.get("pack_size"));
        Integer maximum = integer(policyValues.get("maximum_stock_level"));
        Integer leadDays = integer(policyValues.get("supplier_lead_time_days"));
        if (policy == null) {
            missing.add("active replenishment policy");
            reasons.add("No active replenishment policy is configured.");
        }
        if (safety == null) missing.add("safety stock");
        if (target == null) missing.add("target stock");
        if (leadDays == null) missing.add("supplier lead time");
        if (moq == null) warnings.add("Minimum order quantity is not configured; no MOQ constraint was applied.");
        if (pack == null) warnings.add("Pack size is not configured; no pack rounding was applied.");
        if (maximum == null) warnings.add("Maximum stock is not configured; no maximum-stock cap was applied.");

        List<String> policyConflicts = new ArrayList<>();
        if (safety != null && target != null && target < safety) {
            policyConflicts.add("Target stock is below safety stock.");
        }
        if (maximum != null && ((safety != null && maximum < safety)
                || (target != null && maximum < target))) {
            policyConflicts.add("Maximum stock is below safety stock or target stock.");
        }
        if (maximum != null && moq != null && moq > 0) {
            long minimumCompliantOrder = pack == null ? moq : ((moq + (long) pack - 1) / pack) * pack;
            if (minimumCompliantOrder > maximum) {
                policyConflicts.add("MOQ/pack requirements exceed maximum stock even at zero inventory position.");
            }
        }

        Long leadDemand = null;
        String forecastOrigin = forecastProduct == null ? "UNKNOWN" : string(forecastProduct.get("data_origin"));
        String forecastSku = forecastProduct == null ? null : string(forecastProduct.get("sku"));
        String forecastWarehouse = forecastProduct == null ? null : string(forecastProduct.get("warehouse"));
        String forecastName = forecastProduct == null ? null : string(forecastProduct.get("product_name"));
        boolean forecastIdentityMatches = forecastProduct != null
            && same(forecastSku, string(item.get("sku")))
            && same(forecastName, string(item.get("product_name")))
            && same(forecastWarehouse, string(item.get("warehouse")));
        List<?> forecastDays = forecastProduct != null && forecastProduct.get("forecast") instanceof List<?> list
            ? list : List.of();
        boolean forecastValid = forecastIdentityMatches && "ACTUAL".equals(forecastOrigin)
            && validDailyForecast(forecastDays);
        if (forecastProduct != null && !forecastIdentityMatches) {
            reasons.add("Forecast product identity does not match SKU, product name, and warehouse.");
        } else if (forecastProduct != null && !"ACTUAL".equals(forecastOrigin)) {
            reasons.add("Simulated forecast data is not eligible for LIVE inventory assessment.");
        } else if ((leadDays == null || leadDays > 0)
                && !forecastValid && forecastUnavailableReason != null && !forecastUnavailableReason.isBlank()) {
            reasons.add("Actual forecast is unavailable: " + forecastUnavailableReason);
        }

        Long reorderPoint = null;
        boolean reorderPointAvailable = false;
        if (safety != null && leadDays != null && leadDays >= 0) {
            if (leadDays == 0) {
                leadDemand = 0L;
                reorderPoint = (long) safety;
                reorderPointAvailable = true;
                steps.put("leadTimeDemand", "0 units for a configured zero-day lead time.");
            } else if (forecastValid && leadDays <= 7 && forecastDays.size() >= leadDays) {
                leadDemand = forecastDays.subList(0, leadDays).stream()
                    .map(day -> number(((Map<?, ?>) day).get("predicted_demand")))
                    .reduce(0L, Long::sum);
                reorderPoint = leadDemand + safety;
                reorderPointAvailable = true;
                steps.put("leadTimeDemand", "Sum of the first " + leadDays + " actual daily forecast values.");
            } else if (leadDays > 7) {
                reasons.add("Supplier lead time exceeds the seven-day forecast horizon; demand was not extrapolated.");
            } else {
                reasons.add("Reorder point requires a verified actual forecast covering the configured lead time.");
            }
        }

        steps.put("availableStock", "On-hand stock - allocated stock");
        steps.put("inventoryPosition", "On-hand stock - allocated stock + confirmed incoming stock");
        quantities.put("leadTimeDemand", leadDemand);
        quantities.put("reorderPoint", reorderPoint);
        quantities.put("reorderPointAvailable", reorderPointAvailable);
        quantities.put("baseReorderQuantity", null);
        quantities.put("suggestedReorderQuantity", null);

        String status;
        boolean policyConflict = false;
        if (available == null || position == null || onHand == null || allocated == null || incoming == null) {
            status = "INSUFFICIENT_DATA";
            reasons.add("One or more stock accounting components are unavailable.");
        } else if (available < 0) {
            status = "INSUFFICIENT_DATA";
            reasons.add("Allocated stock exceeds on-hand stock; accounting needs correction.");
        } else if (available == 0) {
            status = "CRITICAL_STOCK_RISK";
            reasons.add("No available stock remains after allocations.");
        } else if (!policyConflicts.isEmpty()) {
            status = "POLICY_CONFLICT";
            policyConflict = true;
            reasons.addAll(policyConflicts);
        } else if (policy == null || safety == null || target == null || leadDays == null) {
            status = "INSUFFICIENT_DATA";
            reasons.add("Required policy values are missing; no reorder quantity was calculated.");
        } else if (reorderPointAvailable && position <= reorderPoint) {
            long base = (long) target - position;
            quantities.put("baseReorderQuantity", base);
            if (base <= 0) {
                policyConflict = true;
                status = "POLICY_CONFLICT";
                reasons.add("Inventory position has reached the target, but is at or below reorder point; policy does not define a positive replenishment quantity.");
            } else {
                long requested = Math.max(base, moq == null ? base : moq.longValue());
                long suggested = pack == null ? requested : ((requested + pack - 1L) / pack) * pack;
                if (maximum != null && suggested > (long) maximum - position) {
                    policyConflict = true;
                    status = "POLICY_CONFLICT";
                    reasons.add("MOQ/pack-adjusted quantity would exceed the configured maximum stock level.");
                } else {
                    status = "REORDER_RECOMMENDED";
                    quantities.put("suggestedReorderQuantity", suggested);
                    reasons.add("Inventory position is at or below the calculated reorder point.");
                    if (moq != null && suggested > base) steps.put("minimumOrder", "Applied configured MOQ of " + moq + " units.");
                    if (pack != null) steps.put("packRounding", "Rounded up to a multiple of configured pack size " + pack + ".");
                    if (maximum != null) steps.put("maximumStock", "Confirmed order remains within maximum stock level " + maximum + ".");
                }
            }
        } else if (safety != null && available <= safety) {
            status = "MONITOR";
            reasons.add("Available stock is at or below configured safety stock.");
        } else if (target != null && position < target) {
            status = "MONITOR";
            reasons.add(reorderPointAvailable
                ? "Inventory position is below target but above reorder point."
                : "Inventory position is below target; forecast-dependent reorder point is unavailable.");
        } else if (!reorderPointAvailable && leadDays != 0) {
            status = "INSUFFICIENT_DATA";
            reasons.add("Forecast-dependent risk classification is unavailable.");
        } else {
            status = "HEALTHY";
            reasons.add("Inventory position is above the configured replenishment thresholds.");
        }

        if (!reorderPointAvailable && leadDays != null && leadDays > 0) {
            missing.add("actual forecast for supplier lead time");
        }
        if (moq != null && pack != null && moq > 0 && pack > 0 && moq % pack != 0) {
            warnings.add("MOQ is not a multiple of pack size; the order quantity is rounded up to satisfy both.");
        }
        if (missing.stream().anyMatch(name -> name.equals("actual forecast for supplier lead time"))) {
            reasons.add("Reorder point and suggested quantity are unavailable without an actual forecast; no forecast horizon extension was used.");
        }

        Map<String, Object> forecast = new LinkedHashMap<>();
        forecast.put("available", forecastValid);
        forecast.put("requiredForLeadTime", leadDays != null && leadDays > 0);
        forecast.put("dataOrigin", forecastProduct == null
            ? (leadDays != null && leadDays == 0 ? "NOT_REQUIRED" : "UNKNOWN") : forecastOrigin);
        forecast.put("sku", forecastSku);
        forecast.put("warehouse", forecastWarehouse);
        forecast.put("matched", forecastIdentityMatches);
        forecast.put("horizonDays", forecastProduct == null ? null : forecastProduct.get("forecast_horizon_days"));
        forecast.put("reason", forecastUnavailableReason);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("inventoryId", item.get("id"));
        Map<String, Object> identity = new LinkedHashMap<>();
        identity.put("sku", item.get("sku"));
        identity.put("productName", item.get("product_name"));
        identity.put("warehouse", item.get("warehouse"));
        identity.put("productId", item.get("product_id"));
        identity.put("warehouseId", item.get("warehouse_id"));
        result.put("identity", identity);
        result.put("dataOrigin", "LIVE");
        result.put("stock", quantities);
        result.put("stockInputsAvailable", Map.of(
            "onHand", onHand != null, "allocated", allocated != null,
            "confirmedIncoming", incoming != null, "inventoryPosition", position != null));
        result.put("policyAvailable", policy != null);
        result.put("policy", policyValues);
        result.put("forecast", forecast);
        result.put("status", status);
        result.put("policyConflict", policyConflict);
        result.put("reasons", reasons);
        result.put("missingData", missing.stream().distinct().toList());
        result.put("warnings", warnings);
        result.put("calculation", Map.of(
            "steps", steps,
            "availableStockFormula", "onHand - allocated",
            "inventoryPositionFormula", "onHand - allocated + confirmedIncoming",
            "reorderPointFormula", "sum(actual forecast during supplier lead time) + safety stock",
            "baseReorderQuantityFormula", "target stock - inventory position",
            "forecastHorizonDays", 7));
        result.put("assessmentKey", signature(result));
        return result;
    }

    private static boolean validDailyForecast(List<?> days) {
        if (days.size() != 7) return false;
        for (int i = 0; i < days.size(); i++) {
            if (!(days.get(i) instanceof Map<?, ?> day)) return false;
            if (number(day.get("day")) == null || number(day.get("day")) != i + 1L) return false;
            Long predicted = number(day.get("predicted_demand"));
            if (predicted == null || predicted < 0) return false;
            try {
                LocalDate date = LocalDate.parse(String.valueOf(day.get("date")));
                if (i > 0) {
                    LocalDate previous = LocalDate.parse(String.valueOf(((Map<?, ?>) days.get(i - 1)).get("date")));
                    if (!date.equals(previous.plusDays(1))) return false;
                }
            } catch (Exception invalidDate) {
                return false;
            }
        }
        return true;
    }

    private static Long number(Object value) {
        return value instanceof Number number ? number.longValue() : null;
    }

    private static Integer integer(Object value) {
        return value instanceof Number number ? number.intValue() : null;
    }

    private static void putInput(Map<String, Object> values, List<String> missing, String name, Long value) {
        values.put(name, value);
        if (value == null) missing.add(name);
    }

    private static String string(Object value) { return value == null ? null : value.toString(); }

    private static boolean same(String left, String right) {
        return left != null && right != null
            && left.trim().replaceAll("\\s+", " ").equalsIgnoreCase(right.trim().replaceAll("\\s+", " "));
    }

    private static String signature(Map<String, Object> assessment) {
        try {
            String source = assessment.get("identity") + "|" + assessment.get("stock") + "|"
                + assessment.get("policy") + "|" + assessment.get("forecast");
            byte[] digest = MessageDigest.getInstance("SHA-256")
                .digest(source.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (Exception error) {
            throw new IllegalStateException("Could not fingerprint assessment inputs", error);
        }
    }
}
