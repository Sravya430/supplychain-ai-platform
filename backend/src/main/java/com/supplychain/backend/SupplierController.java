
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
@RequestMapping("/api/suppliers")
public class SupplierController {

    private final JdbcTemplate jdbcTemplate;
    private final AppUserService users;

    private static final Set<String> VALID_STATUSES = Set.of(
        "ACTIVE", "INACTIVE", "UNDER_REVIEW"
    );

    public SupplierController(JdbcTemplate jdbcTemplate, AppUserService users) {
        this.jdbcTemplate = jdbcTemplate;
        this.users = users;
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
    @Transactional
    public Map<String, Object> addSupplier(
            @RequestBody SupplierRequest supplier) {

        validate(supplier);
        ensureSupplierCodeAvailable(supplier.supplierCode(), null);

        String sql = """
            INSERT INTO suppliers
            (supplier_code, supplier_name, contact_person, email,
             phone, category, city, country, rating, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """;

        long id = insertAndGetId(sql, supplier.supplierCode().trim(), supplier.supplierName().trim(),
            trimToNull(supplier.contactPerson()), trimToNull(supplier.email()), trimToNull(supplier.phone()),
            trimToNull(supplier.category()), trimToNull(supplier.city()),
            trimToNull(supplier.country()), supplier.rating(), supplier.status().toUpperCase());
        users.recordOperationalEvent(users.requireCurrentUserId(), "SUPPLIER_CREATED", "SUPPLIER", id,
            "supplierCode=" + supplier.supplierCode().trim());
        return getSupplierById((int) id);
    }

    // PUT: Update a supplier
    @PutMapping("/{id}")
    @Transactional
    public Map<String, Object> updateSupplier(
            @PathVariable int id,
            @RequestBody SupplierRequest supplier) {

        validate(supplier);
        ensureSupplierCodeAvailable(supplier.supplierCode(), (long) id);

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
            """;

        if (jdbcTemplate.update(sql, supplier.supplierCode().trim(), supplier.supplierName().trim(),
                trimToNull(supplier.contactPerson()), trimToNull(supplier.email()), trimToNull(supplier.phone()),
                trimToNull(supplier.category()), trimToNull(supplier.city()),
                trimToNull(supplier.country()), supplier.rating(), supplier.status().toUpperCase(), id) == 0) {
            throw new ResponseStatusException(
                HttpStatus.NOT_FOUND, "Supplier not found"
            );
        }
        users.recordOperationalEvent(users.requireCurrentUserId(), "SUPPLIER_UPDATED", "SUPPLIER", id,
            "supplierCode=" + supplier.supplierCode().trim());
        return getSupplierById(id);
    }

    // DELETE: Delete a supplier
    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void deleteSupplier(@PathVariable int id) {
        Integer references = jdbcTemplate.queryForObject(
            "SELECT COUNT(*) FROM purchase_orders WHERE supplier_id = ?", Integer.class, id);
        if (references != null && references > 0)
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Supplier has purchase order history and cannot be deleted");
        int rows = jdbcTemplate.update(
            "DELETE FROM suppliers WHERE id = ?", id
        );

        if (rows == 0) {
            throw new ResponseStatusException(
                HttpStatus.NOT_FOUND, "Supplier not found"
            );
        }
        users.recordOperationalEvent(users.requireCurrentUserId(), "SUPPLIER_DELETED", "SUPPLIER", id, "");
    }

    // Validate supplier details
    private void validate(SupplierRequest supplier) {

        if (supplier == null
                || supplier.supplierCode() == null
                || supplier.supplierCode().isBlank()
                || supplier.supplierCode().trim().length() > 100
                || supplier.supplierName() == null
                || supplier.supplierName().isBlank()
                || supplier.supplierName().trim().length() > 200
                || (supplier.contactPerson() != null && supplier.contactPerson().trim().length() > 200)
                || (supplier.email() != null && !supplier.email().isBlank()
                    && (supplier.email().trim().length() > 320 || !supplier.email().trim().matches("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$")))
                || (supplier.phone() != null && supplier.phone().trim().length() > 50)
                || (supplier.category() != null && supplier.category().trim().length() > 100)
                || (supplier.city() != null && supplier.city().trim().length() > 150)
                || (supplier.country() != null && supplier.country().trim().length() > 150)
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

    private static String trimToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private void ensureSupplierCodeAvailable(String code, Long excludingId) {
        String sql = "SELECT COUNT(*) FROM suppliers WHERE supplier_code = ?"
            + (excludingId == null ? "" : " AND id <> ?");
        Integer count = excludingId == null
            ? jdbcTemplate.queryForObject(sql, Integer.class, code.trim())
            : jdbcTemplate.queryForObject(sql, Integer.class, code.trim(), excludingId);
        if (count != null && count > 0)
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Supplier code already exists");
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
