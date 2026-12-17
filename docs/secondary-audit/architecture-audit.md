# Nitisara Architecture Audit

## 1. Actual architecture

```mermaid
flowchart LR
  U[User] --> FE[React/Vite SPA]
  FE -->|DEMO| LS[localStorage demoStore]
  FE -->|LIVE CRUD| SB[Spring Boot REST]
  FE -->|DEMO forecast| AI[FastAPI]
  FE -->|LIVE forecast| SB
  SB -->|JdbcTemplate| PG[(PostgreSQL)]
  SB -->|RestClient actual source| AI
  AI -->|pg8000 optional| PG
  AI -->|joblib| RF[Random Forest artifact]
  AI -->|synthetic generator| SIM[Generated demand]
```

The frontend has a compile-time `VITE_DATA_MODE` switch in [api.js](/Users/sravyavarada/supplychain-ai-platform/frontend/src/services/api.js:18). DEMO requests are resolved through browser localStorage. LIVE CRUD is sent to Spring Boot; LIVE forecast requests are proxied through Spring to FastAPI, which is required to request `source=actual`.

## 2. Component assessment

### Frontend

The client is a component-based React/Vite application, but [App.jsx](/Users/sravyavarada/supplychain-ai-platform/frontend/src/App.jsx:10) implements navigation with local React state rather than URL routing. [api.js](/Users/sravyavarada/supplychain-ai-platform/frontend/src/services/api.js:32) serves as a provider abstraction and DEMO/LIVE adapter, which is useful. The main inventory page contains substantial workflow logic and is more complex than a page-level component should be.

**Issues**

- There is no React Router or bookmarked/deep-linkable state.
- The Navbar search field is visually present but not wired to data or navigation; notifications are disabled placeholders. [Navbar.jsx](/Users/sravyavarada/supplychain-ai-platform/frontend/src/components/Navbar.jsx:8).
- [App.jsx](/Users/sravyavarada/supplychain-ai-platform/frontend/src/App.jsx:37) contains a placeholder AI Assistant.
- DEMO and LIVE calculations are duplicated: [demoAssessment.js](/Users/sravyavarada/supplychain-ai-platform/frontend/src/services/demoAssessment.js) mirrors a subset of backend assessment logic.

### Backend

Spring Boot controllers combine REST mapping, validation, SQL, row locking, generated keys, and business rules. This is fast for a prototype but violates service/repository separation.

- Inventory CRUD is in [InventoryController.java](/Users/sravyavarada/supplychain-ai-platform/backend/src/main/java/com/supplychain/backend/InventoryController.java:20).
- Stock, allocations, POs, receipts, and policy logic are in [InventoryAccountingController.java](/Users/sravyavarada/supplychain-ai-platform/backend/src/main/java/com/supplychain/backend/InventoryAccountingController.java:22).
- Assessment orchestration is in [InventoryAssessmentController.java](/Users/sravyavarada/supplychain-ai-platform/backend/src/main/java/com/supplychain/backend/InventoryAssessmentController.java:24).
- The deterministic rules are isolated in [InventoryAssessmentCalculator.java](/Users/sravyavarada/supplychain-ai-platform/backend/src/main/java/com/supplychain/backend/InventoryAssessmentCalculator.java:10), which is a good separation.

### AI service

FastAPI separates routes, configuration, database access, ML data, and forecast-serving functions. However, database connection and model metadata logic are tightly mixed with routing. The simulated forecast is local and not persisted.

## 3. Database access patterns

Flyway owns schema migrations. V1 creates core tables, V2 canonicalizes products and warehouses and adds procurement tables, and V3 adds assessment reviews. Spring and FastAPI access PostgreSQL through separate mechanisms: Spring uses Hikari/JdbcTemplate, while Python uses pg8000.

No SQL text found in the reviewed code uses string interpolation for parameter values; queries use positional parameters. [InventoryAccountingController.java](/Users/sravyavarada/supplychain-ai-platform/backend/src/main/java/com/supplychain/backend/InventoryAccountingController.java:201) and [InventoryController.java](/Users/sravyavarada/supplychain-ai-platform/backend/src/main/java/com/supplychain/backend/InventoryController.java:214) use parameterized or `JdbcTemplate` prepared statements.

## 4. API contracts

The API mixes camelCase DTO JSON fields with snake_case database map keys. For example, inventory requests use `productName`, while results contain `product_name`. The frontend currently adapts via demo payload normalization and direct backend assumptions.

No OpenAPI/Swagger contract is retained for the Spring API, and no shared schema generates both frontend and backend types.

## 5. Error handling and logging

Backend `ResponseStatusException` usage is reasonable for known validation/conflict cases. FastAPI's data routes distinguish configuration errors but data routes catch broad exceptions and return generic 500 responses.

The reviewed application has no centralized structured logging policy, correlation IDs, audit logging, or sensitive-data redaction; startup and request logs are framework defaults.

## 6. Circular dependencies and dead code

No direct Java/Python circular dependency was found. The frontend contains only the active provider abstraction, although duplicate assessment logic exists. The placeholder global search and AI Assistant are UI-only, not dead code in a build sense.

## 7. Complexity concerns

[Inventory.java](/Users/sravyavarada/supplychain-ai-platform/frontend/src/pages/Inventory.jsx:68) manages records, assessments, stock, allocations, POs, receipts, suppliers, policies, forecast, reviews, forms, and loading states in one component. This should be split into inventory detail/workflow hooks and components.

*** Add File: /Users/sravyavarada/.copilot/session-state/9103a042-0c07-421c-b7a8-010444f3587d/files/nitisara-audit/ml-engineering-audit.md
# Nitisara ML Engineering Audit

## 1. Production implementation

The approved production model is a `RandomForestRegressor` in [demand_forecasting.py](/Users/sravyavarada/supplychain-ai-platform/ai-service/app/ml/demand_forecasting.py:14). It uses:

- 200 trees
- maximum depth 12
- minimum leaf size 2
- random seed 42
- all CPU cores

Training data is synthetic and explicitly restricted to `data_origin == "SIMULATED"`. Features are lag 1, lag 7, lag 14, rolling means 7/14, weekday, and month.

## 2. Data and leakage review

The rolling feature builder drops missing lag/rolling rows and uses previous observed demand only in [demand_features.py](/Users/sravyavarada/supplychain-ai-platform/ai-service/app/ml/demand_features.py:67). Rolling means exclude the current target through `shift(1)`. Recursive serving appends each rounded forecast to the history, [forecast_service.py](/Users/sravyavarada/supplychain-ai-platform/ai-service/app/ml/forecast_service.py:105), so the next day's features do not use future actuals.

No direct time-series leakage is apparent in the evaluator. Training history is filtered by origin and each candidate trains on rows at or before the origin in [evaluation.py](/Users/sravyavarada/supplychain-ai-platform/ai-service/app/ml/evaluation.py:276).

## 3. Train/test methodology

The training pipeline uses a chronological date split: last 30 feature rows after lag construction become test rows. It reports MAE and RMSE, plus lag-7 baseline MAE.

The rolling-origin evaluator is stronger: 12 weekly origins on 180 generated days, 90-day minimum history, 7-day recursive horizons, and per-series/per-horizon/per-origin metrics.

**Limitations**

- The generated synthetic data is deterministic and contains no real demand variation from promotions, stockouts, censoring, holidays, or demand events.
- There are only four SKU/warehouse series.
- The single last-30-day split is not a proper confidence interval or robustness evaluation.
- Per-origin and per-series results are not accompanied by confidence intervals or significance tests.
- MAE/RMSE report no residual diagnostics or calibration.
- MAPE excludes zero actuals, as reported, but WAPE and MAE can still overstate practical accuracy on a synthetic scale.
- No forecast uncertainty intervals are produced.

## 4. Experimental and tuning methodology

Extra Trees, Gradient Boosting, and HistGradientBoosting are fitted at common origins and evaluated with the same recursive path. [experimental_models.py](/Users/sravyavarada/supplychain-ai-platform/ai-service/app/ml/experimental_models.py:1) is controlled and testable.

Robustness sweeps seeds 7, 21, 42, 84, and 123 and compares population standard deviations. [robustness.py](/Users/sravyavarada/supplychain-ai-platform/ai-service/app/ml/robustness.py:1). The tuning search is bounded to predefined configurations and does not change the production artifact.

This is fair for a simulated screening experiment, but the 12 origins cannot establish statistical significance. The tuning report's 47,760-line result size is acceptable as an audit artifact but unsuitable for normal source control unless generated reports are policy-controlled.

## 5. Serving and artifact safety

[forecast_service.py](/Users/sravyavarada/supplychain-ai-platform/ai-service/app/ml/forecast_service.py:28) verifies artifact format, feature order, estimator class, feature count, configuration, and runtime package versions for metadata-bearing artifacts.

Missing artifact handling is explicit and simulated forecasting remains unavailable without the artifact.

**Risks**

- Joblib/pickle artifacts require trusted artifact supply and can execute code when loaded.
- There is no checksum, signed manifest, artifact registry, or model-run ID.
- Legacy artifacts have only loose model configuration checks.
- Runtime package versions are exact-match requirements, which protects compatibility but makes deployment brittle.
- The artifact is absent on this machine and not in Git by design.

## 6. ML improvement roadmap

1. Acquire governed, source-verified actual demand and stockout policies.
2. Use purge gaps or rolling-origin backtests with embargo periods.
3. Add SKU/warehouse identity features or hierarchical/grouped models rather than a single pooled model with no series identity.
4. Add missing-demand policies, censored-demand adjustments, promotions, holidays, and zero-demand handling.
5. Report MAE/RMSE/MAPE/WAPE by series and origin plus confidence intervals and residual distributions.
6. Add calibrated uncertainty intervals and validation of interval coverage.
7. Promote a model only after an independent holdout and a predeclared minimum improvement threshold.
8. Add model registry metadata, signed/checksummed artifacts, lineage, training/run IDs, and rollback.

