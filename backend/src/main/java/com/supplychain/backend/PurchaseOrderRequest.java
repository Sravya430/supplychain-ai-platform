package com.supplychain.backend;

import java.time.LocalDate;
import java.util.List;

public record PurchaseOrderRequest(
    String orderNumber,
    Long supplierId,
    Long warehouseId,
    LocalDate expectedDelivery,
    List<Line> lines
) {
    public record Line(Long inventoryId, Integer orderedQuantity) {}
}
