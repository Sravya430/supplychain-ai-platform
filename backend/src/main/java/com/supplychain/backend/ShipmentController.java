
package com.supplychain.backend;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.web.bind.annotation.CrossOrigin;

@CrossOrigin(origins = "http://localhost:5173")
@RestController
@RequestMapping("/api/shipments")
public class ShipmentController {

    private final JdbcTemplate jdbcTemplate;

    private static final Set<String> VALID_STATUSES = Set.of(
        "PENDING", "IN_TRANSIT", "DELIVERED", "DELAYED"
    );

    public ShipmentController(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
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
    public Map<String, Object> addShipment(
            @RequestBody ShipmentRequest shipment) {

        validate(shipment);

        String sql = """
            INSERT INTO shipments
            (tracking_number, sku, product_name, quantity,
             origin, destination, carrier, status, estimated_delivery)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            RETURNING *
            """;

        return jdbcTemplate.queryForMap(
            sql,
            shipment.trackingNumber(),
            shipment.sku(),
            shipment.productName(),
            shipment.quantity(),
            shipment.origin(),
            shipment.destination(),
            shipment.carrier(),
            shipment.status().toUpperCase(),
            shipment.estimatedDelivery()
        );
    }

    // PUT: Update a shipment
    @PutMapping("/{id}")
    public Map<String, Object> updateShipment(
            @PathVariable int id,
            @RequestBody ShipmentRequest shipment) {

        validate(shipment);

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
            RETURNING *
            """;

        try {
            return jdbcTemplate.queryForMap(
                sql,
                shipment.trackingNumber(),
                shipment.sku(),
                shipment.productName(),
                shipment.quantity(),
                shipment.origin(),
                shipment.destination(),
                shipment.carrier(),
                shipment.status().toUpperCase(),
                shipment.estimatedDelivery(),
                id
            );
        } catch (org.springframework.dao.EmptyResultDataAccessException e) {
            throw new ResponseStatusException(
                HttpStatus.NOT_FOUND, "Shipment not found"
            );
        }
    }

    // DELETE: Delete a shipment
    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteShipment(@PathVariable int id) {
        int rows = jdbcTemplate.update(
            "DELETE FROM shipments WHERE id = ?", id
        );

        if (rows == 0) {
            throw new ResponseStatusException(
                HttpStatus.NOT_FOUND, "Shipment not found"
            );
        }
    }

    // Validate incoming shipment details
    private void validate(ShipmentRequest shipment) {

        if (shipment == null
                || shipment.trackingNumber() == null
                || shipment.trackingNumber().isBlank()
                || shipment.sku() == null
                || shipment.sku().isBlank()
                || shipment.productName() == null
                || shipment.productName().isBlank()
                || shipment.quantity() == null
                || shipment.quantity() <= 0
                || shipment.origin() == null
                || shipment.origin().isBlank()
                || shipment.destination() == null
                || shipment.destination().isBlank()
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
}
