package com.supplychain.backend;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

import java.math.BigDecimal;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.junit.jupiter.api.Assertions.assertEquals;

@SpringBootTest
@ActiveProfiles("test")
class InventoryIdentityConcurrencyTests {
    @Autowired JdbcTemplate jdbc;

    @Test
    void concurrentInventoryCreationAtSameProductAndWarehouseHasExactlyOneWinner() throws Exception {
        String sku = "RACE-" + UUID.randomUUID();
        String warehouse = "RACE-WH-" + UUID.randomUUID();
        jdbc.update("INSERT INTO products (sku, product_name, category) VALUES (?, ?, ?)", sku, "Race product", "Test");
        Long productId = jdbc.queryForObject("SELECT id FROM products WHERE sku = ?", Long.class, sku);
        jdbc.update("INSERT INTO warehouses (name) VALUES (?)", warehouse);
        Long warehouseId = jdbc.queryForObject("SELECT id FROM warehouses WHERE name = ?", Long.class, warehouse);
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService executor = Executors.newFixedThreadPool(2);
        try {
            Future<Boolean> first = executor.submit(() -> tryInsert(sku, warehouse, productId, warehouseId, ready, start));
            Future<Boolean> second = executor.submit(() -> tryInsert(sku, warehouse, productId, warehouseId, ready, start));
            ready.await();
            start.countDown();
            int successes = (first.get() ? 1 : 0) + (second.get() ? 1 : 0);
            assertEquals(1, successes);
            assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM inventory WHERE sku = ?", Integer.class, sku));
        } finally {
            executor.shutdownNow();
            jdbc.update("DELETE FROM inventory WHERE sku = ?", sku);
            jdbc.update("DELETE FROM products WHERE sku = ?", sku);
            jdbc.update("DELETE FROM warehouses WHERE name = ?", warehouse);
        }
    }

    private boolean tryInsert(String sku, String warehouse, long productId, long warehouseId,
            CountDownLatch ready, CountDownLatch start) throws InterruptedException {
        ready.countDown();
        start.await();
        try {
            jdbc.update("""
                INSERT INTO inventory (sku, product_name, category, quantity, unit_price, warehouse, warehouse_id, product_id)
                VALUES (?, 'Race product', 'Test', 1, ?, ?, ?, ?)
                """, sku, BigDecimal.ONE, warehouse, warehouseId, productId);
            return true;
        } catch (DataAccessException expectedUniqueRace) {
            return false;
        }
    }
}
