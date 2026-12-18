package com.supplychain.backend;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.client.ResourceAccessException;

import java.util.Map;

@RestController
public class AiServiceController {
    private final RestClient client;

    public AiServiceController(@Value("${app.ai-service.base-url:http://127.0.0.1:8001}") String baseUrl) {
        this.client = RestClient.create(baseUrl);
    }

    @GetMapping("/api/ai/health")
    public ResponseEntity<?> health() { return proxy("/api/health/"); }

    @GetMapping("/api/ai/database")
    public ResponseEntity<?> database() { return proxy("/api/health/database"); }

    @GetMapping("/api/ai/readiness")
    public ResponseEntity<?> readiness() { return proxy("/api/health/readiness"); }

    private ResponseEntity<?> proxy(String path) {
        try {
            Map<?, ?> body = client.get().uri(path).retrieve().body(Map.class);
            if (body == null) return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
                .body(Map.of("detail", "AI service returned an empty response"));
            return ResponseEntity.ok(body);
        } catch (RestClientResponseException error) {
            return ResponseEntity.status(error.getStatusCode())
                .body(Map.of("detail", "AI service health information is unavailable"));
        } catch (ResourceAccessException error) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                .body(Map.of("detail", "AI service is unavailable"));
        }
    }
}
