package com.supplychain.backend;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

import java.time.Duration;

@Configuration
public class AiServiceClientConfiguration {

    @Bean
    RestClient aiServiceRestClient(
            @Value("${app.ai-service.base-url:http://127.0.0.1:8001}") String baseUrl,
            @Value("${app.ai-service.connect-timeout-ms:3000}") int connectTimeoutMs,
            @Value("${app.ai-service.read-timeout-ms:5000}") int readTimeoutMs) {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofMillis(Math.max(500, connectTimeoutMs)));
        factory.setReadTimeout(Duration.ofMillis(Math.max(500, readTimeoutMs)));
        return RestClient.builder()
            .baseUrl(baseUrl)
            .requestFactory(factory)
            .build();
    }
}
