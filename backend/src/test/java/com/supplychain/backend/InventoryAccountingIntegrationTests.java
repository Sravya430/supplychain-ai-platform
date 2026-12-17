package com.supplychain.backend;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class InventoryAccountingIntegrationTests {
    @Autowired JdbcTemplate jdbc;
    @Autowired InventoryController inventory;
    @Autowired InventoryAccountingController accounting;
    @Autowired InventoryAssessmentController assessments;
    @Autowired SupplierController suppliers;
    @Autowired ShipmentController shipments;

    @Test
    void oneSkuCanHaveSeparateWarehouseRowsButNotDuplicateWarehouseRows() {
        String sku = token("SKU");
        String product = "Test product " + sku;
        Map<String, Object> north = createInventory(sku, product, "North " + sku, 10);
        Map<String, Object> south = createInventory(sku, product, "South " + sku, 15);
        assertNotEquals(north.get("warehouse_id"), south.get("warehouse_id"));
        assertEquals(north.get("product_id"), south.get("product_id"));
        ResponseStatusException duplicate = assertThrows(ResponseStatusException.class,
            () -> createInventory(sku, product, "North " + sku, 1));
        assertEquals(HttpStatus.CONFLICT, duplicate.getStatusCode());
        assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM inventory WHERE sku = ?", Integer.class, sku));
    }

    @Test
    void allocationsDriveAvailableStockAndCannotExceedOnHand() {
        Map<String, Object> item = createInventory(token("ALLOC"), "Allocation test", token("WH"), 20);
        long id = ((Number) item.get("id")).longValue();
        assertEquals(20, accounting.getStockAccounting(id).get("availableStock"));
        assertThrows(ResponseStatusException.class,
            () -> accounting.allocate(id, new AllocationRequest("zero", 0)));
        accounting.allocate(id, new AllocationRequest("reservation-1", 20));
        assertEquals(0, accounting.getStockAccounting(id).get("availableStock"));
        ResponseStatusException tooMuch = assertThrows(ResponseStatusException.class,
            () -> accounting.allocate(id, new AllocationRequest("reservation-2", 1)));
        assertEquals(HttpStatus.BAD_REQUEST, tooMuch.getStatusCode());
        accounting.releaseAllocation(id, "reservation-1");
        assertEquals(0, accounting.getStockAccounting(id).get("allocated"));
        assertEquals(20, accounting.getStockAccounting(id).get("availableStock"));
    }

    @Test
    void negativeStockAndMissingWarehouseIdentityAreRejected() {
        assertEquals(HttpStatus.BAD_REQUEST, assertThrows(ResponseStatusException.class,
            () -> createInventory(token("NEG"), "Negative stock", token("WH"), -1)).getStatusCode());
        assertEquals(HttpStatus.BAD_REQUEST, assertThrows(ResponseStatusException.class,
            () -> inventory.addInventory(new InventoryRequest(token("NOWH"), "No warehouse", "Test", 1,
                new BigDecimal("1.00"), " "))).getStatusCode());
    }

    @Test
    void partialReceiptsAreIdempotentAndReconcileIncomingAndOnHand() {
        Map<String, Object> item = createInventory(token("PO"), "Purchase test", token("WH"), 5);
        long itemId = ((Number) item.get("id")).longValue();
        long warehouseId = ((Number) item.get("warehouse_id")).longValue();
        long supplierId = createSupplier();
        Map<String, Object> order = accounting.createPurchaseOrder(new PurchaseOrderRequest(
            token("ORDER"), supplierId, warehouseId, LocalDate.now().plusDays(4),
            List.of(new PurchaseOrderRequest.Line(itemId, 100))));
        long orderId = ((Number) order.get("id")).longValue();
        long lineId = jdbc.queryForObject(
            "SELECT id FROM purchase_order_lines WHERE purchase_order_id = ?", Long.class, orderId);

        assertEquals(100, accounting.getStockAccounting(itemId).get("confirmedIncoming"));
        accounting.receiveGoods(orderId, new GoodsReceiptRequest(lineId, token("RCPT"), 40, LocalDate.now()));
        String secondReceipt = token("RCPT");
        accounting.receiveGoods(orderId, new GoodsReceiptRequest(lineId, secondReceipt, 35, LocalDate.now()));
        assertEquals(25, accounting.getStockAccounting(itemId).get("confirmedIncoming"));
        assertEquals(80, accounting.getStockAccounting(itemId).get("onHand"));

        assertEquals(HttpStatus.CONFLICT, assertThrows(ResponseStatusException.class,
            () -> accounting.receiveGoods(orderId,
                new GoodsReceiptRequest(lineId, secondReceipt, 1, LocalDate.now()))).getStatusCode());
        assertEquals(HttpStatus.BAD_REQUEST, assertThrows(ResponseStatusException.class,
            () -> accounting.receiveGoods(orderId,
                new GoodsReceiptRequest(lineId, token("RCPT"), 26, LocalDate.now()))).getStatusCode());
        assertEquals(80, accounting.getStockAccounting(itemId).get("onHand"));

        accounting.receiveGoods(orderId, new GoodsReceiptRequest(lineId, token("RCPT"), 25, LocalDate.now()));
        assertEquals(0, accounting.getStockAccounting(itemId).get("confirmedIncoming"));
        assertEquals(105, accounting.getStockAccounting(itemId).get("onHand"));
        assertEquals("RECEIVED", jdbc.queryForObject(
            "SELECT status FROM purchase_orders WHERE id = ?", String.class, orderId));
    }

    @Test
    void invalidSupplierOrWarehouseCannotCreatePurchaseOrder() {
        Map<String, Object> item = createInventory(token("BADPO"), "PO validation", token("WH"), 2);
        long itemId = ((Number) item.get("id")).longValue();
        long warehouseId = ((Number) item.get("warehouse_id")).longValue();
        assertThrows(ResponseStatusException.class, () -> accounting.createPurchaseOrder(
            new PurchaseOrderRequest(token("ORDER"), -4L, warehouseId, null,
                List.of(new PurchaseOrderRequest.Line(itemId, 2)))));
        assertThrows(ResponseStatusException.class, () -> accounting.createPurchaseOrder(
            new PurchaseOrderRequest(token("ORDER"), createSupplier(), -4L, null,
                List.of(new PurchaseOrderRequest.Line(itemId, 2)))));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM purchase_orders", Integer.class));
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void databaseFailureDuringReceiptRollsBackReceiptLineAndStockChanges() {
        String sku = token("ROLLBACK");
        Map<String, Object> item = createInventory(sku, "Receipt rollback", token("WH"), Integer.MAX_VALUE);
        long itemId = ((Number) item.get("id")).longValue();
        long warehouseId = ((Number) item.get("warehouse_id")).longValue();
        long supplierId = createSupplier();
        Map<String, Object> order = accounting.createPurchaseOrder(new PurchaseOrderRequest(
            token("ORDER"), supplierId, warehouseId, null,
            List.of(new PurchaseOrderRequest.Line(itemId, 1))));
        long orderId = ((Number) order.get("id")).longValue();
        long lineId = jdbc.queryForObject(
            "SELECT id FROM purchase_order_lines WHERE purchase_order_id = ?", Long.class, orderId);
        try {
            assertThrows(DataIntegrityViolationException.class, () -> accounting.receiveGoods(orderId,
                new GoodsReceiptRequest(lineId, token("RCPT"), 1, LocalDate.now())));
            assertEquals(0, jdbc.queryForObject(
                "SELECT COUNT(*) FROM goods_receipts WHERE purchase_order_line_id = ?", Integer.class, lineId));
            assertEquals(0, jdbc.queryForObject(
                "SELECT received_quantity FROM purchase_order_lines WHERE id = ?", Integer.class, lineId));
            assertEquals(Integer.MAX_VALUE, jdbc.queryForObject(
                "SELECT quantity FROM inventory WHERE id = ?", Integer.class, itemId));
        } finally {
            jdbc.update("DELETE FROM goods_receipts WHERE purchase_order_line_id = ?", lineId);
            jdbc.update("DELETE FROM purchase_orders WHERE id = ?", orderId);
            jdbc.update("DELETE FROM inventory WHERE id = ?", itemId);
            jdbc.update("DELETE FROM products WHERE sku = ?", sku);
            jdbc.update("DELETE FROM warehouses WHERE id = ?", warehouseId);
            jdbc.update("DELETE FROM suppliers WHERE id = ?", supplierId);
        }
    }

    @Test
    void policyAllowsMissingOptionalInputsAndRejectsInvalidLimits() {
        Map<String, Object> item = createInventory(token("POLICY"), "Policy test", token("WH"), 3);
        long id = ((Number) item.get("id")).longValue();
        ReplenishmentPolicyRequest valid = new ReplenishmentPolicyRequest(
            5, 20, null, null, 30, null, "ACTIVE", LocalDate.now());
        Map<String, Object> saved = accounting.putPolicy(id, valid);
        assertEquals(true, saved.get("policyAvailable"));
        @SuppressWarnings("unchecked")
        Map<String, Object> policy = (Map<String, Object>) saved.get("policy");
        assertNull(policy.get("minimum_order_quantity"));
        assertNull(policy.get("supplier_lead_time_days"));

        ReplenishmentPolicyRequest invalid = new ReplenishmentPolicyRequest(
            -1, 20, 0, -2, 10, -1, "ACTIVE", LocalDate.now().plusDays(1));
        assertEquals(HttpStatus.BAD_REQUEST, assertThrows(ResponseStatusException.class,
            () -> accounting.putPolicy(id, invalid)).getStatusCode());

        ReplenishmentPolicyRequest update = new ReplenishmentPolicyRequest(
            6, 22, 4, 2, 25, 0, "ACTIVE", LocalDate.now());
        accounting.putPolicy(id, update);
        assertEquals(1, jdbc.queryForObject(
            "SELECT COUNT(*) FROM replenishment_policies WHERE inventory_id = ?", Integer.class, id));
        assertEquals(6, jdbc.queryForObject(
            "SELECT safety_stock FROM replenishment_policies WHERE inventory_id = ?", Integer.class, id));
    }

    @Test
    void inventoryAssessmentReturnsAccountingPolicyAndExplicitForecastUnavailableState() {
        Map<String, Object> item = createInventory(token("ASSESS"), "Assessment product", token("WH"), 20);
        long id = ((Number) item.get("id")).longValue();
        accounting.allocate(id, new AllocationRequest(token("RESERVE"), 5));
        accounting.putPolicy(id, new ReplenishmentPolicyRequest(
            10, 80, 20, 12, 100, 3, "ACTIVE", LocalDate.now()));

        Map<String, Object> result = assessments.getAssessment(id);
        assertEquals("MONITOR", result.get("status"));
        assertEquals("LIVE", result.get("dataOrigin"));
        assertEquals(15L, ((Map<?, ?>) result.get("stock")).get("availableStock"));
        assertEquals(15L, ((Map<?, ?>) result.get("stock")).get("inventoryPosition"));
        assertNull(((Map<?, ?>) result.get("stock")).get("reorderPoint"));
        assertNull(((Map<?, ?>) result.get("stock")).get("suggestedReorderQuantity"));
        assertFalse(((List<?>) result.get("missingData")).isEmpty());
        assertEquals(false, ((Map<?, ?>) result.get("forecast")).get("available"));
    }

    @Test
    void policyCannotSetTargetBelowSafetyStock() {
        Map<String, Object> item = createInventory(token("POLICYORDER"), "Policy order", token("WH"), 10);
        long id = ((Number) item.get("id")).longValue();
        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> accounting.putPolicy(id, new ReplenishmentPolicyRequest(
                20, 10, null, null, 30, 4, "ACTIVE", LocalDate.now())));
        assertEquals(HttpStatus.BAD_REQUEST, error.getStatusCode());
    }

    @Test
    void assessmentEndpointReturnsStockPolicyAndMissingForecastWithoutZeroSubstitution() {
        Map<String, Object> item = createInventory(token("ASSESS"), "Assessment product", token("WH"), 20);
        long id = ((Number) item.get("id")).longValue();
        accounting.allocate(id, new AllocationRequest(token("RESERVE"), 5));
        accounting.putPolicy(id, new ReplenishmentPolicyRequest(
            10, 80, 20, 12, 100, 3, "ACTIVE", LocalDate.now()));

        Map<String, Object> result = assessments.getAssessment(id);
        Map<?, ?> stock = (Map<?, ?>) result.get("stock");
        assertEquals(15L, stock.get("availableStock"));
        assertEquals(15L, stock.get("inventoryPosition"));
        assertNull(stock.get("reorderPoint"));
        assertNull(stock.get("suggestedReorderQuantity"));
        assertEquals("MONITOR", result.get("status"));
        assertTrue(((List<?>) result.get("missingData")).contains("actual forecast for supplier lead time"));
        assertEquals(false, ((Map<?, ?>) result.get("forecast")).get("available"));
    }

    @Test
    void staleOrIneligibleAssessmentCannotBeAcceptedOrCreateAnOrder() {
        Map<String, Object> item = createInventory(token("REVIEW"), "Review product", token("WH"), 20);
        long id = ((Number) item.get("id")).longValue();
        accounting.putPolicy(id, new ReplenishmentPolicyRequest(
            5, 50, 10, 5, 100, 5, "ACTIVE", LocalDate.now()));
        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> assessments.reviewAssessment(id,
                new AssessmentReviewRequest("stale-key", "ACCEPTED", "review")));
        assertEquals(HttpStatus.CONFLICT, error.getStatusCode());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM purchase_orders", Integer.class));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM inventory_assessment_reviews", Integer.class));
    }

    @Test
    void eligibleAssessmentCanBeReviewedWithoutAutomaticallyCreatingPurchaseOrder() {
        Map<String, Object> item = createInventory(token("REVIEWABLE"), "Reviewable product", token("WH"), 5);
        long id = ((Number) item.get("id")).longValue();
        accounting.putPolicy(id, new ReplenishmentPolicyRequest(
            10, 50, 10, 5, 100, 0, "ACTIVE", LocalDate.now()));

        Map<String, Object> recommendation = assessments.getAssessment(id);
        assertEquals("REORDER_RECOMMENDED", recommendation.get("status"));
        assertEquals(45L, ((Map<?, ?>) recommendation.get("stock")).get("baseReorderQuantity"));
        assertEquals(45L, ((Map<?, ?>) recommendation.get("stock")).get("suggestedReorderQuantity"));

        Map<String, Object> reviewed = assessments.reviewAssessment(id,
            new AssessmentReviewRequest((String) recommendation.get("assessmentKey"), "ACCEPTED", "Reviewed in test"));
        assertEquals("ACCEPTED", ((Map<?, ?>) reviewed.get("review")).get("decision"));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM purchase_orders", Integer.class));
    }

    @Test
    void existingInventorySupplierAndShipmentCrudControllersRemainAvailable() {
        String suffix = token("CRUD");
        Map<String, Object> item = createInventory(token("ITEM"), "CRUD product", token("WH"), 4);
        int itemId = ((Number) item.get("id")).intValue();
        Map<String, Object> updated = inventory.updateInventory(itemId,
            new InventoryRequest((String) item.get("sku"), "CRUD product updated", "Test", 6,
                new BigDecimal("2.50"), (String) item.get("warehouse")));
        assertEquals(6, updated.get("quantity"));
        assertNotNull(inventory.getInventoryById(itemId));

        SupplierRequest supplier = new SupplierRequest(suffix, "Supplier " + suffix, null, null, null,
            null, null, null, null, "ACTIVE");
        Map<String, Object> createdSupplier = suppliers.addSupplier(supplier);
        int supplierId = ((Number) createdSupplier.get("id")).intValue();
        assertEquals(1, suppliers.getAllSuppliers().stream()
            .filter(row -> row.get("id").equals(createdSupplier.get("id"))).count());
        suppliers.updateSupplier(supplierId, new SupplierRequest(suffix, "Updated " + suffix, null,
            null, null, null, null, null, null, "UNDER_REVIEW"));
        assertEquals("UNDER_REVIEW", suppliers.getSupplierById(supplierId).get("status"));

        ShipmentRequest shipment = new ShipmentRequest(suffix, (String) item.get("sku"),
            "CRUD product", 2, "Origin", "Destination", "Carrier", "PENDING", LocalDate.now().plusDays(1));
        Map<String, Object> createdShipment = shipments.addShipment(shipment);
        int shipmentId = ((Number) createdShipment.get("id")).intValue();
        assertEquals(1, shipments.getAllShipments().stream()
            .filter(row -> row.get("id").equals(createdShipment.get("id"))).count());
        shipments.updateShipment(shipmentId, new ShipmentRequest(suffix, (String) item.get("sku"),
            "CRUD product updated", 3, "Origin", "Destination", "Carrier", "DELAYED", LocalDate.now().plusDays(2)));
        assertEquals("DELAYED", shipments.getShipmentById(shipmentId).get("status"));
        shipments.deleteShipment(shipmentId);
        suppliers.deleteSupplier(supplierId);

        Map<String, Object> deletable = createInventory(token("DELETE"), "Delete test", token("WH"), 1);
        int deletableId = ((Number) deletable.get("id")).intValue();
        inventory.deleteInventory(deletableId);
        assertEquals(HttpStatus.NOT_FOUND, assertThrows(ResponseStatusException.class,
            () -> inventory.getInventoryById(deletableId)).getStatusCode());
    }

    private Map<String, Object> createInventory(String sku, String product, String warehouse, int quantity) {
        return inventory.addInventory(new InventoryRequest(sku, product, "Test", quantity,
            new BigDecimal("1.00"), warehouse));
    }

    private long createSupplier() {
        String code = token("SUP");
        Map<String, Object> supplier = suppliers.addSupplier(new SupplierRequest(code,
            "Supplier " + code, null, null, null, null, null, null, null, "ACTIVE"));
        return ((Number) supplier.get("id")).longValue();
    }

    private String token(String prefix) {
        return prefix + "-" + UUID.randomUUID();
    }
}
