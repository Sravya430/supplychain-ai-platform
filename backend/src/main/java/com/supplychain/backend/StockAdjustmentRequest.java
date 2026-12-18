package com.supplychain.backend;

public record StockAdjustmentRequest(Integer newQuantity, String reason, String reference) {}
