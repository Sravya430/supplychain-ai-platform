package com.supplychain.backend;

import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.sql.PreparedStatement;
import java.sql.Statement;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

@RestController
@RequestMapping("/api/inventory")
public class InventoryAccountingController {
    private final JdbcTemplate jdbc;
    private final AppUserService users;

    public InventoryAccountingController(JdbcTemplate jdbc, AppUserService users) {
        this.jdbc = jdbc;
        this.users = users;
    }

    @GetMapping("/{id}/stock")
    public Map<String, Object> getStockAccounting(@PathVariable long id) {
        Map<String, Object> item = inventoryForUpdateOrRead(id, false);
        int onHand = ((Number) item.get("quantity")).intValue();
        int allocated = jdbc.queryForObject("""
            SELECT COALESCE(SUM(quantity), 0) FROM inventory_allocations
            WHERE inventory_id = ? AND status = 'ACTIVE'
            """, Integer.class, id);
        int incoming = jdbc.queryForObject("""
            SELECT COALESCE(SUM(pol.ordered_quantity - pol.received_quantity), 0)
            FROM purchase_order_lines pol
            JOIN purchase_orders po ON po.id = pol.purchase_order_id
            WHERE pol.inventory_id = ? AND po.status IN ('ORDERED', 'PARTIALLY_RECEIVED')
            """, Integer.class, id);
        Map<String, Object> response = new java.util.LinkedHashMap<>();
        response.put("inventoryId", id);
        response.put("onHand", onHand);
        response.put("allocated", allocated);
        response.put("availableStock", onHand - allocated);
        response.put("confirmedIncoming", incoming);
        response.put("inventoryPosition", onHand - allocated + incoming);
        response.put("warehouseId", item.get("warehouse_id"));
        response.put("inventoryPositionAvailable", true);
        return response;
    }

    @GetMapping("/{id}/movements")
    public List<Map<String, Object>> getInventoryMovements(@PathVariable long id) {
        inventoryForUpdateOrRead(id, false);
        return jdbc.queryForList("""
            SELECT id, inventory_id, previous_quantity, new_quantity, quantity_delta, movement_type,
                   reason, actor_user_id, reference_type, reference_id, created_at
            FROM inventory_movements WHERE inventory_id = ? ORDER BY created_at, id
            """, id);
    }

    @PostMapping("/{id}/adjustments")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Map<String, Object> adjustStock(
            @PathVariable long id, @RequestBody StockAdjustmentRequest request) {
        Map<String, Object> inventory = inventoryForUpdateOrRead(id, true);
        if (request == null || request.newQuantity() == null || request.newQuantity() < 0
                || request.reason() == null || request.reason().isBlank() || request.reason().length() > 500) {
            throw badRequest("A non-negative new quantity and adjustment reason are required");
        }
        int previous = ((Number) inventory.get("quantity")).intValue();
        int next = request.newQuantity();
        if (previous == next) throw badRequest("Stock adjustment must change on-hand quantity");
        int allocated = allocatedQuantity(id);
        if (next < allocated) throw badRequest("On-hand stock cannot be lower than active allocations");
        long actorId = users.requireCurrentUserId();
        jdbc.update("""
            INSERT INTO inventory_movements
                (inventory_id, previous_quantity, new_quantity, quantity_delta, movement_type,
                 reason, actor_user_id, reference_type, reference_id)
            VALUES (?, ?, ?, ?, 'MANUAL_ADJUSTMENT', ?, ?, ?, ?)
            """, id, previous, next, next - previous, request.reason().trim(), actorId,
            request.reference() == null || request.reference().isBlank() ? null : "MANUAL",
            request.reference() == null || request.reference().isBlank() ? null : request.reference().trim());
        jdbc.update("UPDATE inventory SET quantity = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?", next, id);
        users.recordOperationalEvent(actorId, "STOCK_ADJUSTED", "INVENTORY", id,
            "previous=" + previous + ";new=" + next + ";reason=" + request.reason().trim());
        return Map.of("inventoryId", id, "previousQuantity", previous, "newQuantity", next,
            "quantityDelta", next - previous, "adjustmentType", "MANUAL_ADJUSTMENT");
    }

    @PostMapping("/{id}/allocations")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Map<String, Object> allocate(
            @PathVariable long id, @RequestBody AllocationRequest request) {
        Map<String, Object> inventory = inventoryForUpdateOrRead(id, true);
        if (request == null || request.allocationReference() == null
                || request.allocationReference().isBlank()
                || request.allocationReference().trim().length() > 150
                || request.quantity() == null || request.quantity() <= 0) {
            throw badRequest("Allocation reference (1-150 characters) and positive quantity are required");
        }
        int onHand = ((Number) inventory.get("quantity")).intValue();
        int allocated = allocatedQuantity(id);
        if ((long) allocated + request.quantity() > onHand) {
            throw badRequest("Allocation exceeds on-hand stock");
        }
        try {
            jdbc.update("""
                INSERT INTO inventory_allocations
                    (inventory_id, allocation_reference, quantity, status)
                VALUES (?, ?, ?, 'ACTIVE')
                """, id, request.allocationReference().trim(), request.quantity());
        } catch (DuplicateKeyException duplicate) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Allocation reference has already been used");
        }
        users.recordOperationalEvent(users.requireCurrentUserId(), "ALLOCATION_CREATED", "INVENTORY", id,
            "reference=" + request.allocationReference().trim() + ";quantity=" + request.quantity());
        return Map.of("inventoryId", id, "allocationReference", request.allocationReference().trim(),
            "allocated", allocated + request.quantity(), "availableStock", onHand - allocated - request.quantity());
    }

    @GetMapping("/{id}/allocations")
    public List<Map<String, Object>> getAllocations(@PathVariable long id) {
        inventoryForUpdateOrRead(id, false);
        return jdbc.queryForList("""
            SELECT id, allocation_reference, quantity, status, created_at, updated_at
            FROM inventory_allocations WHERE inventory_id = ? ORDER BY id DESC
            """, id);
    }

    @DeleteMapping("/{id}/allocations/{reference}")
    @Transactional
    public Map<String, Object> releaseAllocation(
            @PathVariable long id, @PathVariable String reference) {
        inventoryForUpdateOrRead(id, true);
        int changed = jdbc.update("""
            UPDATE inventory_allocations SET status = 'RELEASED', updated_at = CURRENT_TIMESTAMP
            WHERE inventory_id = ? AND allocation_reference = ? AND status = 'ACTIVE'
            """, id, reference);
        if (changed == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Active allocation not found");
        users.recordOperationalEvent(users.requireCurrentUserId(), "ALLOCATION_RELEASED", "INVENTORY", id,
            "reference=" + reference);
        return Map.of("inventoryId", id, "allocationReference", reference, "status", "RELEASED");
    }

    @PostMapping("/purchase-orders")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Map<String, Object> createPurchaseOrder(@RequestBody PurchaseOrderRequest request) {
        if (request == null || request.orderNumber() == null || request.orderNumber().isBlank()
                || request.orderNumber().trim().length() > 100
                || request.supplierId() == null || request.warehouseId() == null
                || request.lines() == null || request.lines().isEmpty()) {
            throw badRequest("Order number, supplier, warehouse and at least one line are required");
        }
        Integer supplierCount = jdbc.queryForObject(
            "SELECT COUNT(*) FROM suppliers WHERE id = ? AND status = 'ACTIVE'", Integer.class, request.supplierId());
        if (supplierCount == null || supplierCount == 0) throw badRequest("Active supplier does not exist");
        requireExists("SELECT COUNT(*) FROM warehouses WHERE id = ?", request.warehouseId(), "Warehouse does not exist");
        Integer duplicateOrder = jdbc.queryForObject(
            "SELECT COUNT(*) FROM purchase_orders WHERE order_number = ?", Integer.class, request.orderNumber().trim());
        if (duplicateOrder != null && duplicateOrder > 0)
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Purchase order number already exists");
        Set<Long> seen = new HashSet<>();
        List<PurchaseOrderRequest.Line> orderedLines = new java.util.ArrayList<>(request.lines());
        for (PurchaseOrderRequest.Line line : orderedLines) {
            if (line == null || line.inventoryId() == null || line.orderedQuantity() == null || line.orderedQuantity() <= 0)
                throw badRequest("Each order line requires an inventory item and positive quantity");
            if (!seen.add(line.inventoryId())) throw badRequest("Duplicate inventory item in purchase order lines");
        }
        orderedLines.sort(java.util.Comparator.comparingLong(PurchaseOrderRequest.Line::inventoryId));
        for (PurchaseOrderRequest.Line line : orderedLines) {
            Map<String, Object> inventory = inventoryForUpdateOrRead(line.inventoryId(), true);
            if (inventory.get("warehouse_id") == null
                    || ((Number) inventory.get("warehouse_id")).longValue() != request.warehouseId())
                throw badRequest("Purchase order warehouse must match each inventory item's warehouse");
        }

        long orderId;
        try {
            orderId = insertAndGetId("""
                INSERT INTO purchase_orders (order_number, supplier_id, warehouse_id, expected_delivery, status)
                VALUES (?, ?, ?, ?, 'ORDERED')
                """, request.orderNumber().trim(), request.supplierId(), request.warehouseId(), request.expectedDelivery());
        } catch (DuplicateKeyException duplicate) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Purchase order number already exists");
        }
        for (PurchaseOrderRequest.Line line : request.lines()) {
            jdbc.update("""
                INSERT INTO purchase_order_lines (purchase_order_id, inventory_id, ordered_quantity)
                VALUES (?, ?, ?)
                """, orderId, line.inventoryId(), line.orderedQuantity());
        }
        users.recordOperationalEvent(users.requireCurrentUserId(), "PURCHASE_ORDER_CREATED", "PURCHASE_ORDER",
            orderId, "orderNumber=" + request.orderNumber().trim());
        return Map.of("id", orderId, "orderNumber", request.orderNumber().trim(), "status", "ORDERED",
            "supplierId", request.supplierId(), "warehouseId", request.warehouseId(), "lines", request.lines());
    }

    @GetMapping("/purchase-orders/{id}")
    public Map<String, Object> getPurchaseOrder(@PathVariable long id) {
        List<Map<String, Object>> orders = jdbc.queryForList("SELECT * FROM purchase_orders WHERE id = ?", id);
        if (orders.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Purchase order not found");
        return Map.of("order", orders.get(0), "lines", jdbc.queryForList(
            "SELECT * FROM purchase_order_lines WHERE purchase_order_id = ? ORDER BY id", id),
            "receipts", jdbc.queryForList("""
                SELECT gr.* FROM goods_receipts gr
                JOIN purchase_order_lines pol ON pol.id = gr.purchase_order_line_id
                WHERE pol.purchase_order_id = ? ORDER BY gr.id
                """, id));
    }

    @GetMapping("/{id}/purchase-orders")
    public List<Map<String, Object>> getPurchaseOrdersForInventory(@PathVariable long id) {
        inventoryForUpdateOrRead(id, false);
        return jdbc.queryForList("""
            SELECT po.id, po.order_number, po.status, po.expected_delivery, po.created_at,
                   po.supplier_id, s.supplier_name, po.warehouse_id, w.name AS warehouse,
                   pol.id AS line_id, pol.ordered_quantity, pol.received_quantity,
                   gr.id AS receipt_id, gr.receipt_reference, gr.quantity AS receipt_quantity,
                   gr.actual_receipt_date, gr.cancelled_at, gr.cancellation_reason
            FROM purchase_order_lines pol
            JOIN purchase_orders po ON po.id = pol.purchase_order_id
            JOIN suppliers s ON s.id = po.supplier_id
            JOIN warehouses w ON w.id = po.warehouse_id
            LEFT JOIN goods_receipts gr ON gr.purchase_order_line_id = pol.id
            WHERE pol.inventory_id = ?
            ORDER BY po.created_at DESC, po.id DESC, pol.id, gr.id
            """, id);
    }

    @PostMapping("/purchase-orders/{id}/receipts")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Map<String, Object> receiveGoods(
            @PathVariable long id, @RequestBody GoodsReceiptRequest request) {
        if (request == null || request.purchaseOrderLineId() == null
                || request.receiptReference() == null || request.receiptReference().isBlank()
                || request.receiptReference().trim().length() > 150
                || request.quantity() == null || request.quantity() <= 0)
            throw badRequest("Receipt line, reference (1-150 characters) and positive quantity are required");
        Integer duplicate = jdbc.queryForObject("SELECT COUNT(*) FROM goods_receipts WHERE receipt_reference = ?",
            Integer.class, request.receiptReference().trim());
        if (duplicate != null && duplicate > 0)
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Receipt reference has already been used");

        List<Map<String, Object>> lines = jdbc.queryForList("""
            SELECT pol.id AS line_id, pol.inventory_id, pol.ordered_quantity, pol.received_quantity,
                   po.status AS order_status
            FROM purchase_order_lines pol JOIN purchase_orders po ON po.id = pol.purchase_order_id
            WHERE po.id = ? AND pol.id = ? FOR UPDATE
            """, id, request.purchaseOrderLineId());
        if (lines.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Purchase order line not found");
        Map<String, Object> line = lines.get(0);
        if ("CANCELLED".equals(line.get("order_status"))) throw badRequest("Cancelled orders cannot receive goods");

        long inventoryId = ((Number) line.get("inventory_id")).longValue();
        Map<String, Object> inventory = inventoryForUpdateOrRead(inventoryId, true);
        int ordered = ((Number) line.get("ordered_quantity")).intValue();
        int previouslyReceived = ((Number) line.get("received_quantity")).intValue();
        int remaining = ordered - previouslyReceived;
        if (request.quantity() > remaining) throw badRequest("Receipt exceeds remaining ordered quantity");

        try {
            jdbc.update("""
                INSERT INTO goods_receipts (purchase_order_line_id, receipt_reference, quantity, actual_receipt_date)
                VALUES (?, ?, ?, ?)
                """, request.purchaseOrderLineId(), request.receiptReference().trim(), request.quantity(),
                request.actualReceiptDate() == null ? LocalDate.now() : request.actualReceiptDate());
        } catch (DuplicateKeyException duplicateReference) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Receipt reference has already been used");
        }
        jdbc.update("UPDATE purchase_order_lines SET received_quantity = received_quantity + ? WHERE id = ?",
            request.quantity(), request.purchaseOrderLineId());
        jdbc.update("UPDATE inventory SET quantity = quantity + ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            request.quantity(), inventoryId);

        Integer incomplete = jdbc.queryForObject("""
            SELECT COUNT(*) FROM purchase_order_lines
            WHERE purchase_order_id = ? AND received_quantity < ordered_quantity
            """, Integer.class, id);
        String status = incomplete != null && incomplete == 0 ? "RECEIVED" : "PARTIALLY_RECEIVED";
        jdbc.update("UPDATE purchase_orders SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?", status, id);
        int newOnHand = ((Number) inventory.get("quantity")).intValue() + request.quantity();
        int previousOnHand = ((Number) inventory.get("quantity")).intValue();
        long actorId = users.requireCurrentUserId();
        jdbc.update("""
            INSERT INTO inventory_movements
                (inventory_id, previous_quantity, new_quantity, quantity_delta, movement_type,
                 reason, actor_user_id, reference_type, reference_id)
            VALUES (?, ?, ?, ?, 'GOODS_RECEIPT', ?, ?, 'GOODS_RECEIPT', ?)
            """, inventoryId, previousOnHand, newOnHand, request.quantity(),
            "Goods receipt " + request.receiptReference().trim(), actorId, request.receiptReference().trim());
        users.recordOperationalEvent(actorId, "GOODS_RECEIVED", "PURCHASE_ORDER", id,
            "receiptReference=" + request.receiptReference().trim() + ";quantity=" + request.quantity());
        return Map.of("purchaseOrderId", id, "purchaseOrderLineId", request.purchaseOrderLineId(),
            "receiptReference", request.receiptReference().trim(), "receivedThisTime", request.quantity(),
            "lineReceivedTotal", previouslyReceived + request.quantity(), "lineRemaining", remaining - request.quantity(),
            "inventoryId", inventoryId, "onHand", newOnHand, "purchaseOrderStatus", status);
    }

    @DeleteMapping("/purchase-orders/{orderId}/receipts/{receiptId}")
    @Transactional
    public Map<String, Object> cancelReceipt(@PathVariable long orderId, @PathVariable long receiptId,
            @RequestBody ReceiptCancellationRequest request) {
        String reason = request == null || request.reason() == null ? "" : request.reason().trim();
        if (reason.isBlank() || reason.length() > 500)
            throw badRequest("A receipt cancellation reason of 1 to 500 characters is required");
        List<Map<String, Object>> receipts = jdbc.queryForList("""
            SELECT gr.id, gr.purchase_order_line_id, gr.quantity, gr.receipt_reference,
                   gr.cancelled_at, pol.inventory_id, po.status AS order_status
            FROM goods_receipts gr
            JOIN purchase_order_lines pol ON pol.id = gr.purchase_order_line_id
            JOIN purchase_orders po ON po.id = pol.purchase_order_id
            WHERE po.id = ? AND gr.id = ? FOR UPDATE
            """, orderId, receiptId);
        if (receipts.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Receipt not found");
        Map<String, Object> receipt = receipts.get(0);
        if (receipt.get("cancelled_at") != null)
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Receipt has already been cancelled");

        long inventoryId = ((Number) receipt.get("inventory_id")).longValue();
        int quantity = ((Number) receipt.get("quantity")).intValue();
        Map<String, Object> inventory = inventoryForUpdateOrRead(inventoryId, true);
        int previousOnHand = ((Number) inventory.get("quantity")).intValue();
        int newOnHand = previousOnHand - quantity;
        Integer allocated = jdbc.queryForObject("""
            SELECT COALESCE(SUM(quantity), 0) FROM inventory_allocations
            WHERE inventory_id = ? AND status = 'ACTIVE'
            """, Integer.class, inventoryId);
        if (newOnHand < 0 || (allocated != null && newOnHand < allocated))
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Receipt cannot be cancelled because its stock is already allocated or consumed");

        long actorId = users.requireCurrentUserId();
        jdbc.update("""
            UPDATE goods_receipts SET cancelled_at = CURRENT_TIMESTAMP, cancelled_by = ?, cancellation_reason = ?
            WHERE id = ? AND cancelled_at IS NULL
            """, actorId, reason, receiptId);
        jdbc.update("""
            UPDATE purchase_order_lines SET received_quantity = received_quantity - ? WHERE id = ?
            """, quantity, receipt.get("purchase_order_line_id"));
        jdbc.update("UPDATE inventory SET quantity = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            newOnHand, inventoryId);

        String status;
        if ("CANCELLED".equals(receipt.get("order_status"))) status = "CANCELLED";
        else {
            Integer incomplete = jdbc.queryForObject("""
                SELECT COUNT(*) FROM purchase_order_lines
                WHERE purchase_order_id = ? AND received_quantity < ordered_quantity
                """, Integer.class, orderId);
            status = incomplete != null && incomplete == 0 ? "RECEIVED"
                : hasAnyReceipts(orderId) ? "PARTIALLY_RECEIVED" : "ORDERED";
        }
        jdbc.update("UPDATE purchase_orders SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?", status, orderId);
        String reference = String.valueOf(receipt.get("receipt_reference"));
        jdbc.update("""
            INSERT INTO inventory_movements
                (inventory_id, previous_quantity, new_quantity, quantity_delta, movement_type,
                 reason, actor_user_id, reference_type, reference_id)
            VALUES (?, ?, ?, ?, 'GOODS_RECEIPT_REVERSAL', ?, ?, 'GOODS_RECEIPT', ?)
            """, inventoryId, previousOnHand, newOnHand, -quantity,
            "Cancelled goods receipt " + reference + ": " + reason, actorId, reference);
        users.recordOperationalEvent(actorId, "GOODS_RECEIPT_CANCELLED", "GOODS_RECEIPT", receiptId,
            "receiptReference=" + reference + ";quantity=" + quantity + ";reason=" + reason);
        return Map.of("purchaseOrderId", orderId, "receiptId", receiptId, "receiptReference", reference,
            "cancelledQuantity", quantity, "onHand", newOnHand, "purchaseOrderStatus", status);
    }

    private boolean hasAnyReceipts(long orderId) {
        Integer count = jdbc.queryForObject("""
            SELECT COUNT(*) FROM goods_receipts gr
            JOIN purchase_order_lines pol ON pol.id = gr.purchase_order_line_id
            WHERE pol.purchase_order_id = ? AND gr.cancelled_at IS NULL
            """, Integer.class, orderId);
        return count != null && count > 0;
    }

    public record ReceiptCancellationRequest(String reason) {}

    @GetMapping("/{id}/policy")
    public Map<String, Object> getPolicy(@PathVariable long id) {
        inventoryForUpdateOrRead(id, false);
        List<Map<String, Object>> policies = jdbc.queryForList("""
            SELECT * FROM replenishment_policies WHERE inventory_id = ? AND status = 'ACTIVE'
            ORDER BY effective_date DESC, id DESC LIMIT 1
            """, id);
        Map<String, Object> response = new java.util.LinkedHashMap<>();
        response.put("inventoryId", id);
        response.put("policyAvailable", !policies.isEmpty());
        response.put("policy", policies.isEmpty() ? null : policies.get(0));
        return response;
    }

    @PutMapping("/{id}/policy")
    @Transactional
    public Map<String, Object> putPolicy(
            @PathVariable long id, @RequestBody ReplenishmentPolicyRequest request) {
        inventoryForUpdateOrRead(id, true);
        validatePolicy(request);
        List<Map<String, Object>> existing = jdbc.queryForList("""
            SELECT id FROM replenishment_policies WHERE inventory_id = ? AND effective_date = ?
            """, id, request.effectiveDate());
        if (existing.isEmpty()) {
            jdbc.update("""
                INSERT INTO replenishment_policies
                (inventory_id, safety_stock, target_stock, minimum_order_quantity, pack_size,
                 maximum_stock_level, supplier_lead_time_days, status, effective_date)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, id, request.safetyStock(), request.targetStock(), request.minimumOrderQuantity(),
                request.packSize(), request.maximumStockLevel(), request.supplierLeadTimeDays(),
                request.status().toUpperCase(), request.effectiveDate());
        } else {
            jdbc.update("""
                UPDATE replenishment_policies SET safety_stock = ?, target_stock = ?, minimum_order_quantity = ?,
                    pack_size = ?, maximum_stock_level = ?, supplier_lead_time_days = ?, status = ?,
                    updated_at = CURRENT_TIMESTAMP WHERE id = ?
                """, request.safetyStock(), request.targetStock(), request.minimumOrderQuantity(), request.packSize(),
                request.maximumStockLevel(), request.supplierLeadTimeDays(), request.status().toUpperCase(), existing.get(0).get("id"));
        }
        users.recordOperationalEvent(users.requireCurrentUserId(), "REPLENISHMENT_POLICY_SAVED", "INVENTORY", id,
            "effectiveDate=" + request.effectiveDate());
        return getPolicy(id);
    }

    private void validatePolicy(ReplenishmentPolicyRequest request) {
        if (request == null || request.effectiveDate() == null
                || request.status() == null || !Set.of("ACTIVE", "INACTIVE").contains(request.status().toUpperCase()))
            throw badRequest("Policy status and effective date are required");
        if (negative(request.safetyStock()) || negative(request.targetStock())
                || negative(request.maximumStockLevel()) || negative(request.supplierLeadTimeDays())
                || (request.minimumOrderQuantity() != null && request.minimumOrderQuantity() <= 0)
                || (request.packSize() != null && request.packSize() <= 0))
            throw badRequest("Policy quantities and lead time are invalid");
        if (request.maximumStockLevel() != null
                && ((request.safetyStock() != null && request.maximumStockLevel() < request.safetyStock())
                || (request.targetStock() != null && request.maximumStockLevel() < request.targetStock())))
            throw badRequest("Maximum stock cannot be below safety stock or target stock");
        if (request.safetyStock() != null && request.targetStock() != null
                && request.targetStock() < request.safetyStock())
            throw badRequest("Target stock cannot be below safety stock");
    }

    private boolean negative(Integer value) { return value != null && value < 0; }

    private int allocatedQuantity(long id) {
        return jdbc.queryForObject("""
            SELECT COALESCE(SUM(quantity), 0) FROM inventory_allocations
            WHERE inventory_id = ? AND status = 'ACTIVE'
            """, Integer.class, id);
    }

    private Map<String, Object> inventoryForUpdateOrRead(long id, boolean lock) {
        List<Map<String, Object>> rows = jdbc.queryForList(
            "SELECT id, quantity, warehouse_id FROM inventory WHERE id = ?" + (lock ? " FOR UPDATE" : ""), id);
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Inventory item not found");
        return rows.get(0);
    }

    private void requireExists(String sql, long id, String message) {
        Integer count = jdbc.queryForObject(sql, Integer.class, id);
        if (count == null || count == 0) throw badRequest(message);
    }

    private long insertAndGetId(String sql, Object... values) {
        KeyHolder keyHolder = new GeneratedKeyHolder();
        jdbc.update(connection -> {
            PreparedStatement statement = connection.prepareStatement(sql, Statement.RETURN_GENERATED_KEYS);
            for (int index = 0; index < values.length; index++) statement.setObject(index + 1, values[index]);
            return statement;
        }, keyHolder);
        Number key = (Number) keyHolder.getKeyList().get(0).get("id");
        if (key == null) throw new IllegalStateException("Database did not return the generated ID");
        return key.longValue();
    }

    private ResponseStatusException badRequest(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }
}
