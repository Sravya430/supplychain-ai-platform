
package com.supplychain.backend;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class SystemStatusController {

    private final JdbcTemplate jdbcTemplate;

    public SystemStatusController(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    @GetMapping("/status")
    public List<Map<String, Object>> getSystemStatus() {

        String sql = """
            SELECT id, service_name, status, created_at
            FROM system_status
            ORDER BY id
            """;

        return jdbcTemplate.queryForList(sql);
    }
}
