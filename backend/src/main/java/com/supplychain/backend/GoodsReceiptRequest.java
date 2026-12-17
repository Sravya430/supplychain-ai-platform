package com.supplychain.backend;

import java.time.LocalDate;

public record GoodsReceiptRequest(
    Long purchaseOrderLineId,
    String receiptReference,
    Integer quantity,
    LocalDate actualReceiptDate
) {}
