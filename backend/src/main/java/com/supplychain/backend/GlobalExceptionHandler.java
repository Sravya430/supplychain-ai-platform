package com.supplychain.backend;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.server.ResponseStatusException;

import java.util.Map;

/**
 * Centralized JSON error handling so internal stack traces, SQL statements,
 * and raw upstream payloads are never exposed to API callers.
 */
@RestControllerAdvice
public class GlobalExceptionHandler {
    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, Object>> handleResponseStatus(ResponseStatusException error) {
        int status = error.getStatusCode().value();
        String detail = error.getReason() != null && !error.getReason().isBlank()
            ? error.getReason()
            : HttpStatus.valueOf(status).getReasonPhrase();
        return ResponseEntity.status(error.getStatusCode())
            .body(Map.of("status", status, "detail", detail));
    }

    @ExceptionHandler(DuplicateKeyException.class)
    public ResponseEntity<Map<String, Object>> handleDuplicateKey(DuplicateKeyException error) {
        log.warn("Duplicate key conflict: {}", error.getClass().getSimpleName());
        return ResponseEntity.status(HttpStatus.CONFLICT)
            .body(Map.of("status", 409, "detail", "A record with the same unique identifier already exists."));
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<Map<String, Object>> handleDataIntegrity(DataIntegrityViolationException error) {
        log.warn("Data integrity violation: {}", error.getClass().getSimpleName());
        return ResponseEntity.status(HttpStatus.CONFLICT)
            .body(Map.of("status", 409, "detail", "The request conflicts with database integrity constraints."));
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<Map<String, Object>> handleUnreadableBody(HttpMessageNotReadableException error) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
            .body(Map.of("status", 400, "detail", "Malformed or unreadable request body."));
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<Map<String, Object>> handleTypeMismatch(MethodArgumentTypeMismatchException error) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
            .body(Map.of("status", 400, "detail", "Invalid request parameter value."));
    }

    @ExceptionHandler(DataAccessException.class)
    public ResponseEntity<Map<String, Object>> handleDataAccess(DataAccessException error) {
        log.error("Database access failure", error);
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
            .body(Map.of("status", 503, "detail", "Database service is temporarily unavailable."));
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<Map<String, Object>> handleUnexpected(Exception error) {
        log.error("Unhandled API exception", error);
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
            .body(Map.of("status", 500, "detail", "An unexpected internal error occurred."));
    }
}
