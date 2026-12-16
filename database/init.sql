CREATE EXTENSION IF NOT EXISTS vectors;

CREATE TABLE IF NOT EXISTS system_status(
    id SERIAL PRIMARY KEY,
    service_name VARCHAR(100) NOT NULL,
    status VARCHAR(50) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO system_status (service_name, status) VALUES ('supplychain-database','running');