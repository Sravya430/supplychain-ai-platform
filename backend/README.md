# Spring Boot API

The Spring Boot service exposes inventory, shipment, supplier, and system
endpoints on port `8081`. The current controllers query PostgreSQL directly;
the API is not available in the no-database demo setup.

Configure PostgreSQL connection properties through
`src/main/resources/application.properties` and set `DB_PASSWORD` in the
process environment. Do not commit credentials. PostgreSQL setup is deferred
for development on a machine configured for the database.

Build and run the test suite with:

```bash
bash ./mvnw test
```
