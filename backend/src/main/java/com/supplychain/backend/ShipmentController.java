
package com.supplychain.backend;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.transaction.annotation.Transactional;

import java.sql.PreparedStatement;
import java.sql.Statement;
import java.util.List;
import java.util.Map;
import java.util.Set;

@RestController
@RequestMapping("/api/shipments")
public class ShipmentController {

    private final JdbcTemplate jdbcTemplate;
    private final AppUserService users;

    private static final Set<String> VALID_STATUSES = Set.of(
        "PENDING", "IN_TRANSIT", "DELIVERED", "DELAYED"
    );

    public ShipmentController(JdbcTemplate jdbcTemplate, AppUserService users) {
        this.jdbcTemplate = jdbcTemplate;
        this.users = users;
    }

    // GET: Retrieve all shipments
    @GetMapping
    public List<Map<String, Object>> getAllShipments() {
        return jdbcTemplate.queryForList(
            "SELECT * FROM shipments ORDER BY id"
        );
    }

    // GET: Retrieve shipment by ID
    @GetMapping("/{id}")
    public Map<String, Object> getShipmentById(@PathVariable int id) {
        List<Map<String, Object>> results = jdbcTemplate.queryForList(
            "SELECT * FROM shipments WHERE id = ?", id
        );

        if (results.isEmpty()) {
            throw new ResponseStatusException(
                HttpStatus.NOT_FOUND, "Shipment not found"
            );
        }

        return results.get(0);
    }

    // POST: Create a shipment
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Map<String, Object> addShipment(
            @RequestBody ShipmentRequest shipment) {

        validate(shipment);
        ensureTrackingNumberAvailable(shipment.trackingNumber(), null);

        String sql = """
            INSERT INTO shipments
            (tracking_number, sku, product_name, quantity,
             origin, destination, carrier, status, estimated_delivery)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """;

        long id = insertAndGetId(sql, shipment.trackingNumber().trim(), shipment.sku().trim(),
            shipment.productName().trim(), shipment.quantity(), shipment.origin().trim(),
            shipment.destination().trim(), trimToNull(shipment.carrier()),
            shipment.status().toUpperCase(), shipment.estimatedDelivery());
        users.recordOperationalEvent(users.requireCurrentUserId(), "SHIPMENT_CREATED", "SHIPMENT", id,
            "trackingNumber=" + shipment.trackingNumber().trim());
        return getShipmentById((int) id);
    }

    // PUT: Update a shipment
    @PutMapping("/{id}")
    @Transactional
    public Map<String, Object> updateShipment(
            @PathVariable int id,
            @RequestBody ShipmentRequest shipment) {

        validate(shipment);
        ensureTrackingNumberAvailable(shipment.trackingNumber(), (long) id);

        String sql = """
            UPDATE shipments
            SET tracking_number = ?,
                sku = ?,
                product_name = ?,
                quantity = ?,
                origin = ?,
                destination = ?,
                carrier = ?,
                status = ?,
                estimated_delivery = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
            """;

        if (jdbcTemplate.update(sql, shipment.trackingNumber().trim(), shipment.sku().trim(),
                shipment.productName().trim(), shipment.quantity(), shipment.origin().trim(),
                shipment.destination().trim(), trimToNull(shipment.carrier()),
                shipment.status().toUpperCase(), shipment.estimatedDelivery(), id) == 0) {
            throw new ResponseStatusException(
                HttpStatus.NOT_FOUND, "Shipment not found"
            );
        }
        users.recordOperationalEvent(users.requireCurrentUserId(), "SHIPMENT_UPDATED", "SHIPMENT", id,
            "trackingNumber=" + shipment.trackingNumber().trim());
        return getShipmentById(id);
    }

    // DELETE: Delete a shipment
    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void deleteShipment(@PathVariable int id) {
        int rows = jdbcTemplate.update(
            "DELETE FROM shipments WHERE id = ?", id
        );

        if (rows == 0) {
            throw new ResponseStatusException(
                HttpStatus.NOT_FOUND, "Shipment not found"
            );
        }
        users.recordOperationalEvent(users.requireCurrentUserId(), "SHIPMENT_DELETED", "SHIPMENT", id, "");
    }

    // Validate incoming shipment details
    private void validate(ShipmentRequest shipment) {

        if (shipment == null
                || shipment.trackingNumber() == null
                || shipment.trackingNumber().isBlank()
                || shipment.trackingNumber().trim().length() > 150
                || shipment.sku() == null
                || shipment.sku().isBlank()
                || shipment.sku().trim().length() > 100
                || shipment.productName() == null
                || shipment.productName().isBlank()
                || shipment.productName().trim().length() > 200
                || shipment.quantity() == null
                || shipment.quantity() <= 0
                || shipment.origin() == null
                || shipment.origin().isBlank()
                || shipment.origin().trim().length() > 200
                || shipment.destination() == null
                || shipment.destination().isBlank()
                || shipment.destination().trim().length() > 200
                || (shipment.carrier() != null && shipment.carrier().trim().length() > 150)
                || shipment.status() == null
                || !VALID_STATUSES.contains(
                    shipment.status().toUpperCase()
                )) {

            throw new ResponseStatusException(
                HttpStatus.BAD_REQUEST,
                "Invalid shipment details"
            );
        }
    }

    private static String trimToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private void ensureTrackingNumberAvailable(String trackingNumber, Long excludingId) {
        String sql = "SELECT COUNT(*) FROM shipments WHERE tracking_number = ?"
            + (excludingId == null ? "" : " AND id <> ?");
        Integer count = excludingId == null
            ? jdbcTemplate.queryForObject(sql, Integer.class, trackingNumber.trim())
            : jdbcTemplate.queryForObject(sql, Integer.class, trackingNumber.trim(), excludingId);
        if (count != null && count > 0)
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Tracking number already exists");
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
