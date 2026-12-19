
package com.supplychain.backend;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;

import java.sql.PreparedStatement;
import java.sql.Statement;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/inventory")
public class InventoryController {

    private final JdbcTemplate jdbcTemplate;
    private final AppUserService users;

    public InventoryController(JdbcTemplate jdbcTemplate, AppUserService users) {
        this.jdbcTemplate = jdbcTemplate;
        this.users = users;
    }

    // READ: Get all inventory
    @GetMapping
    public List<Map<String, Object>> getAllInventory() {
        String sql = """
            SELECT * FROM inventory ORDER BY id
            """;

        return jdbcTemplate.queryForList(sql);
    }

    // READ: Get inventory by ID
    @GetMapping("/{id}")
    public Map<String, Object> getInventoryById(@PathVariable int id) {
        List<Map<String, Object>> results = jdbcTemplate.queryForList(
            "SELECT * FROM inventory WHERE id = ?", id
        );

        if (results.isEmpty()) {
            throw new ResponseStatusException(
                HttpStatus.NOT_FOUND, "Inventory item not found"
            );
        }

        return results.get(0);
    }

    // CREATE: Add a new inventory item
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Map<String, Object> addInventory(
            @RequestBody InventoryRequest item) {

        validate(item);
        long warehouseId = resolveWarehouse(item.warehouse());
        long productId = resolveProduct(item, false);
        ensureNoDuplicateLocation(productId, warehouseId, null);
        long id = insertAndGetId("""
            INSERT INTO inventory
            (sku, product_name, category, quantity, unit_price, warehouse, warehouse_id, product_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """, item.sku().trim(), item.productName().trim(), trimToNull(item.category()), item.quantity(),
            item.unitPrice(), item.warehouse().trim(), warehouseId, productId);
        long actorId = users.requireCurrentUserId();
        jdbcTemplate.update("""
            INSERT INTO inventory_movements
                (inventory_id, previous_quantity, new_quantity, quantity_delta, movement_type, reason, actor_user_id)
            VALUES (?, 0, ?, ?, 'OPENING', 'Initial on-hand quantity at inventory creation', ?)
            """, id, item.quantity(), item.quantity(), actorId);
        users.recordOperationalEvent(actorId, "INVENTORY_CREATED", "INVENTORY", id,
            "openingQuantity=" + item.quantity());
        return getInventoryById((int) id);
    }

    // UPDATE: Update an inventory item
    @PutMapping("/{id}")
    @Transactional
    public Map<String, Object> updateInventory(
            @PathVariable int id,
            @RequestBody InventoryRequest item) {

        validate(item);
        Map<String, Object> existing = lockInventory(id);
        if (((Number) existing.get("quantity")).intValue() != item.quantity())
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                "On-hand quantity must be changed through the stock adjustment endpoint");
        long warehouseId = resolveWarehouse(item.warehouse());
        long productId = resolveProduct(item, true);
        ensureNoDuplicateLocation(productId, warehouseId, (long) id);
        Integer allocated = jdbcTemplate.queryForObject("""
            SELECT COALESCE(SUM(quantity), 0) FROM inventory_allocations
            WHERE inventory_id = ? AND status = 'ACTIVE'
            """, Integer.class, id);
        if (allocated != null && item.quantity() < allocated)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                "On-hand stock cannot be lower than active allocations");

        String sql = """
            UPDATE inventory
            SET sku = ?,
                product_name = ?,
                category = ?,
                quantity = ?,
                unit_price = ?,
                warehouse = ?,
                warehouse_id = ?,
                product_id = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
            """;

        if (jdbcTemplate.update(sql, item.sku().trim(), item.productName().trim(), trimToNull(item.category()),
                item.quantity(), item.unitPrice(), item.warehouse().trim(), warehouseId, productId, id) == 0) {
            throw new ResponseStatusException(
                HttpStatus.NOT_FOUND, "Inventory item not found"
            );
        }
        users.recordOperationalEvent(users.requireCurrentUserId(), "INVENTORY_UPDATED", "INVENTORY", id,
            "product, location, or value fields updated");
        return getInventoryById(id);
    }

    // DELETE: Remove an inventory item
    @DeleteMapping("/{id}")
    @Transactional
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteInventory(@PathVariable int id) {
        Integer movements = jdbcTemplate.queryForObject(
            "SELECT COUNT(*) FROM inventory_movements WHERE inventory_id = ?", Integer.class, id);
        if (movements != null && movements > 0)
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Inventory with stock movement history cannot be deleted");
        Integer openLines = jdbcTemplate.queryForObject("""
            SELECT COUNT(*) FROM purchase_order_lines WHERE inventory_id = ?
            """, Integer.class, id);
        if (openLines != null && openLines > 0)
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Inventory item has purchase order history and cannot be deleted");
        int rows = jdbcTemplate.update(
            "DELETE FROM inventory WHERE id = ?", id
        );

        if (rows == 0) {
            throw new ResponseStatusException(
                HttpStatus.NOT_FOUND, "Inventory item not found"
            );
        }
        users.recordOperationalEvent(users.requireCurrentUserId(), "INVENTORY_DELETED", "INVENTORY", id, "");
    }

    private void validate(InventoryRequest item) {
        if (item == null || item.sku() == null || item.sku().isBlank() || item.sku().trim().length() > 100
                || item.productName() == null
                || item.productName().isBlank() || item.productName().trim().length() > 200
                || (item.category() != null && item.category().trim().length() > 100)
                || item.quantity() == null || item.quantity() < 0
                || item.unitPrice() == null
                || item.unitPrice().signum() < 0
                || item.warehouse() == null || item.warehouse().isBlank() || item.warehouse().trim().length() > 150) {

            throw new ResponseStatusException(
                HttpStatus.BAD_REQUEST, "Invalid inventory details"
            );
        }
    }

    private static String trimToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private long resolveWarehouse(String name) {
        try {
            return jdbcTemplate.queryForObject(
                "SELECT id FROM warehouses WHERE name = ?", Long.class, name.trim()
            );
        } catch (org.springframework.dao.EmptyResultDataAccessException missing) {
            return insertAndGetId("INSERT INTO warehouses (name) VALUES (?)", name.trim());
        }
    }

    private Map<String, Object> lockInventory(long id) {
        List<Map<String, Object>> rows = jdbcTemplate.queryForList(
            "SELECT id, quantity FROM inventory WHERE id = ? FOR UPDATE", id);
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Inventory item not found");
        return rows.get(0);
    }

    private long resolveProduct(InventoryRequest item, boolean allowRename) {
        List<Map<String, Object>> existing = jdbcTemplate.queryForList(
            "SELECT id, product_name, category FROM products WHERE sku = ?", item.sku().trim());
        if (!existing.isEmpty()) {
            Map<String, Object> product = existing.get(0);
            String canonicalName = String.valueOf(product.get("product_name")).trim();
            if (!canonicalName.equalsIgnoreCase(item.productName().trim()) && !allowRename)
                throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "SKU already belongs to a different product name");
            Object oldCategory = product.get("category");
            if (!allowRename && oldCategory != null && item.category() != null
                    && !String.valueOf(oldCategory).equalsIgnoreCase(item.category().trim()))
                throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "SKU already belongs to a different product category");
            long productId = ((Number) product.get("id")).longValue();
            if (allowRename) {
                jdbcTemplate.update("""
                    UPDATE products SET product_name = ?, category = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?
                    """, item.productName().trim(), item.category(), productId);
                jdbcTemplate.update("""
                    UPDATE inventory SET product_name = ?, category = ?, updated_at = CURRENT_TIMESTAMP WHERE product_id = ?
                    """, item.productName().trim(), item.category(), productId);
            }
            return productId;
        }
        return insertAndGetId("INSERT INTO products (sku, product_name, category) VALUES (?, ?, ?)",
            item.sku().trim(), item.productName().trim(), item.category());
    }

    private void ensureNoDuplicateLocation(long productId, long warehouseId, Long excludingId) {
        String sql = "SELECT COUNT(*) FROM inventory WHERE product_id = ? AND warehouse_id = ?"
            + (excludingId == null ? "" : " AND id <> ?");
        Integer count = excludingId == null
            ? jdbcTemplate.queryForObject(sql, Integer.class, productId, warehouseId)
            : jdbcTemplate.queryForObject(sql, Integer.class, productId, warehouseId, excludingId);
        if (count != null && count > 0)
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "This SKU already has an inventory record at this warehouse");
    }

    private long insertAndGetId(String sql, Object... values) {
        KeyHolder keys = new GeneratedKeyHolder();
        jdbcTemplate.update(connection -> {
            PreparedStatement statement = connection.prepareStatement(sql, Statement.RETURN_GENERATED_KEYS);
            for (int i = 0; i < values.length; i++) statement.setObject(i + 1, values[i]);
            return statement;
        }, keys);
        Number key = (Number) keys.getKeyList().get(0).get("id");
        if (key == null) throw new IllegalStateException("Database did not return the generated ID");
        return key.longValue();
    }
}
