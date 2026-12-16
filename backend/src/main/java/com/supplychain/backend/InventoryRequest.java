
package com.supplychain.backend;

import java.math.BigDecimal;

public record InventoryRequest(
    String sku,
    String productName,
    String category,
    Integer quantity,
    BigDecimal unitPrice,
    String warehouse
) {}

