
package com.supplychain.backend;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.CrossOrigin;

@CrossOrigin(origins = "http://localhost:5173")
@RestController
@RequestMapping("/api/inventory")
public class InventoryController {

    private final JdbcTemplate jdbcTemplate;

    public InventoryController(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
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
    public Map<String, Object> addInventory(
            @RequestBody InventoryRequest item) {

        validate(item);

        String sql = """
            INSERT INTO inventory
            (sku, product_name, category, quantity, unit_price, warehouse)
            VALUES (?, ?, ?, ?, ?, ?)
            RETURNING *
            """;

        return jdbcTemplate.queryForMap(
            sql,
            item.sku(),
            item.productName(),
            item.category(),
            item.quantity(),
            item.unitPrice(),
            item.warehouse()
        );
    }

    // UPDATE: Update an inventory item
    @PutMapping("/{id}")
    public Map<String, Object> updateInventory(
            @PathVariable int id,
            @RequestBody InventoryRequest item) {

        validate(item);

        String sql = """
            UPDATE inventory
            SET sku = ?,
                product_name = ?,
                category = ?,
                quantity = ?,
                unit_price = ?,
                warehouse = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
            RETURNING *
            """;

        try {
            return jdbcTemplate.queryForMap(
                sql,
                item.sku(),
                item.productName(),
                item.category(),
                item.quantity(),
                item.unitPrice(),
                item.warehouse(),
                id
            );
        } catch (org.springframework.dao.EmptyResultDataAccessException e) {
            throw new ResponseStatusException(
                HttpStatus.NOT_FOUND, "Inventory item not found"
            );
        }
    }

    // DELETE: Remove an inventory item
    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteInventory(@PathVariable int id) {
        int rows = jdbcTemplate.update(
            "DELETE FROM inventory WHERE id = ?", id
        );

        if (rows == 0) {
            throw new ResponseStatusException(
                HttpStatus.NOT_FOUND, "Inventory item not found"
            );
        }
    }

    private void validate(InventoryRequest item) {
        if (item.sku() == null || item.sku().isBlank()
                || item.productName() == null
                || item.productName().isBlank()
                || item.quantity() == null || item.quantity() < 0
                || item.unitPrice() == null
                || item.unitPrice().signum() < 0) {

            throw new ResponseStatusException(
                HttpStatus.BAD_REQUEST, "Invalid inventory details"
            );
        }
    }
}
