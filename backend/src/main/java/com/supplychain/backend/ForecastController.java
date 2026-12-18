package com.supplychain.backend;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.util.Map;

@RestController
public class ForecastController {
    private final RestClient aiClient;

    public ForecastController(
            @Value("${app.ai-service.base-url:http://localhost:8001}") String aiBaseUrl) {
        this.aiClient = RestClient.create(aiBaseUrl);
    }

    @GetMapping("/api/forecast/demand")
    public ResponseEntity<?> getDemandForecast() {
        return getDemandForecast("actual");
    }

    @GetMapping("/api/forecast/demo/demand")
    public ResponseEntity<?> getDemoDemandForecast() {
        return getDemandForecast("simulated");
    }

    private ResponseEntity<?> getDemandForecast(String source) {
        try {
            Map<?, ?> result = aiClient.get()
                .uri(uriBuilder -> uriBuilder
                    .path("/api/forecast/demand")
                    .queryParam("source", source)
                    .build())
                .retrieve()
                .body(Map.class);
            if (result == null) {
                return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
                    .body(Map.of("detail", "AI service returned an empty forecast response"));
            }
            return ResponseEntity.ok(result);
        } catch (RestClientResponseException error) {
            return ResponseEntity.status(error.getStatusCode())
                .body(Map.of("detail", "Forecast unavailable for the requested source"));
        } catch (ResourceAccessException error) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                .body(Map.of("detail", "AI forecasting service is unavailable"));
        }
    }

}
