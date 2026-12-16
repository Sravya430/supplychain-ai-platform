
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
@RequestMapping("/api/suppliers")
public class SupplierController {

    private final JdbcTemplate jdbcTemplate;

    private static final Set<String> VALID_STATUSES = Set.of(
        "ACTIVE", "INACTIVE", "UNDER_REVIEW"
    );

    public SupplierController(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    // GET: Retrieve all suppliers
    @GetMapping
    public List<Map<String, Object>> getAllSuppliers() {
        return jdbcTemplate.queryForList(
            "SELECT * FROM suppliers ORDER BY id"
        );
    }

    // GET: Retrieve supplier by ID
    @GetMapping("/{id}")
    public Map<String, Object> getSupplierById(@PathVariable int id) {
        List<Map<String, Object>> results = jdbcTemplate.queryForList(
            "SELECT * FROM suppliers WHERE id = ?", id
        );

        if (results.isEmpty()) {
            throw new ResponseStatusException(
                HttpStatus.NOT_FOUND, "Supplier not found"
            );
        }

        return results.get(0);
    }

    // POST: Create a supplier
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> addSupplier(
            @RequestBody SupplierRequest supplier) {

        validate(supplier);

        String sql = """
            INSERT INTO suppliers
            (supplier_code, supplier_name, contact_person, email,
             phone, category, city, country, rating, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            RETURNING *
            """;

        return jdbcTemplate.queryForMap(
            sql,
            supplier.supplierCode(),
            supplier.supplierName(),
            supplier.contactPerson(),
            supplier.email(),
            supplier.phone(),
            supplier.category(),
            supplier.city(),
            supplier.country(),
            supplier.rating(),
            supplier.status().toUpperCase()
        );
    }

    // PUT: Update a supplier
    @PutMapping("/{id}")
    public Map<String, Object> updateSupplier(
            @PathVariable int id,
            @RequestBody SupplierRequest supplier) {

        validate(supplier);

        String sql = """
            UPDATE suppliers
            SET supplier_code = ?,
                supplier_name = ?,
                contact_person = ?,
                email = ?,
                phone = ?,
                category = ?,
                city = ?,
                country = ?,
                rating = ?,
                status = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
            RETURNING *
            """;

        try {
            return jdbcTemplate.queryForMap(
                sql,
                supplier.supplierCode(),
                supplier.supplierName(),
                supplier.contactPerson(),
                supplier.email(),
                supplier.phone(),
                supplier.category(),
                supplier.city(),
                supplier.country(),
                supplier.rating(),
                supplier.status().toUpperCase(),
                id
            );
        } catch (org.springframework.dao.EmptyResultDataAccessException e) {
            throw new ResponseStatusException(
                HttpStatus.NOT_FOUND, "Supplier not found"
            );
        }
    }

    // DELETE: Delete a supplier
    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteSupplier(@PathVariable int id) {
        int rows = jdbcTemplate.update(
            "DELETE FROM suppliers WHERE id = ?", id
        );

        if (rows == 0) {
            throw new ResponseStatusException(
                HttpStatus.NOT_FOUND, "Supplier not found"
            );
        }
    }

    // Validate supplier details
    private void validate(SupplierRequest supplier) {

        if (supplier == null
                || supplier.supplierCode() == null
                || supplier.supplierCode().isBlank()
                || supplier.supplierName() == null
                || supplier.supplierName().isBlank()
                || supplier.status() == null
                || !VALID_STATUSES.contains(
                    supplier.status().toUpperCase()
                )
                || (supplier.rating() != null
                    && (supplier.rating().signum() < 0
                    || supplier.rating().compareTo(
                        new java.math.BigDecimal("5.00")) > 0))) {

            throw new ResponseStatusException(
                HttpStatus.BAD_REQUEST,
                "Invalid supplier details"
            );
        }
    }
}
