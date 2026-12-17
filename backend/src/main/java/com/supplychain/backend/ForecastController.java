package com.supplychain.backend;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.util.Map;

@RestController
@CrossOrigin(origins = "${app.cors.allowed-origin:http://localhost:5173}")
public class ForecastController {
    private final RestClient aiClient;

    public ForecastController(
            @Value("${app.ai-service.base-url:http://localhost:8001}") String aiBaseUrl) {
        this.aiClient = RestClient.create(aiBaseUrl);
    }

    @GetMapping("/api/forecast/demand")
    public ResponseEntity<?> getDemandForecast() {
        try {
            Map<?, ?> result = aiClient.get()
                .uri(uriBuilder -> uriBuilder
                    .path("/api/forecast/demand")
                    .queryParam("source", "actual")
                    .build())
                .retrieve()
                .body(Map.class);
            if (result == null) {
                return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
                    .body(Map.of("detail", "AI service returned an empty forecast response"));
            }
            return ResponseEntity.ok(result);
        } catch (RestClientResponseException error) {
            String body = error.getResponseBodyAsString();
            if (body.isBlank()) body = "{\"detail\":\"AI forecasting service returned an error\"}";
            return ResponseEntity.status(error.getStatusCode())
                .contentType(MediaType.APPLICATION_JSON)
                .body(body);
        } catch (ResourceAccessException error) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                .body(Map.of("detail", "AI forecasting service is unavailable"));
        }
    }

}
