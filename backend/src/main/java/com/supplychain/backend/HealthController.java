
package com.supplychain.backend;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.util.Map;

@RestController
public class HealthController {

    private final JdbcTemplate jdbcTemplate;

    public HealthController(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    @GetMapping("/api/health")
    public Map<String, String> healthCheck() {
        return Map.of(
            "status", "UP",
            "application", "SupplyChain AI Backend",
            "message", "Backend is running successfully"
        );
    }

    @GetMapping("/api/health/database")
    public Map<String, String> databaseHealthCheck() {
        try {
            String database = jdbcTemplate.queryForObject(
                "SELECT current_database()", String.class
            );
            return Map.of("status", "UP", "database", database);
        } catch (DataAccessException exception) {
            throw new ResponseStatusException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "PostgreSQL is unavailable"
            );
        }
    }
}
