
package com.supplychain.backend;

import java.time.LocalDate;

public record ShipmentRequest(
    String trackingNumber,
    String sku,
    String productName,
    Integer quantity,
    String origin,
    String destination,
    String carrier,
    String status,
    LocalDate estimatedDelivery
) {}
