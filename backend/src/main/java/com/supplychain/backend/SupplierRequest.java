
package com.supplychain.backend;

import java.math.BigDecimal;

public record SupplierRequest(
    String supplierCode,
    String supplierName,
    String contactPerson,
    String email,
    String phone,
    String category,
    String city,
    String country,
    BigDecimal rating,
    String status
) {}
