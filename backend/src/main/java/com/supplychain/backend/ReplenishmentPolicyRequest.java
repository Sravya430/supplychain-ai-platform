package com.supplychain.backend;

import java.time.LocalDate;

public record ReplenishmentPolicyRequest(
    Integer safetyStock,
    Integer targetStock,
    Integer minimumOrderQuantity,
    Integer packSize,
    Integer maximumStockLevel,
    Integer supplierLeadTimeDays,
    String status,
    LocalDate effectiveDate
) {}
