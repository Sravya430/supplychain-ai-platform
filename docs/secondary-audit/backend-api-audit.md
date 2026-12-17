# Nitisara Backend and API Audit

## API surface

- Inventory CRUD: `/api/inventory`
- Stock and allocations: `/api/inventory/{id}/stock`, `/allocations`
- Purchase orders and receipts: `/api/inventory/purchase-orders`, `/receipts`
- Replenishment policy: `/api/inventory/{id}/policy`
- Inventory assessments and reviews: `/api/inventory/assessments`, `/assessment`
- Shipments: `/api/shipments`
- Suppliers: `/api/suppliers`
- Forecast proxy: `/api/forecast/demand`
- Health/status: `/api/health`, `/api/health/database`, `/api/status`

All frontend calls in [api.js](/Users/sravyavarada/supplychain-ai-platform/frontend/src/services/api.js:82) map to corresponding Spring routes except DEMO calls, which are resolved locally. The live forecast call requests actual source in [ForecastController.java](/Users/sravyavarada/supplychain-ai-platform/backend/src/main/java/com/supplychain/backend/ForecastController.java:26).

## Correct design elements

- Transactions protect allocation, purchase-order, receipt, policy, and review mutations.
- Inventory and PO line rows are locked where concurrency-sensitive.
- SQL values are parameterized.
- Receipt references and allocation references provide idempotency/conflict behavior.
- Known 404/409/400 cases use explicit status codes.
- Product/SKU/warehouse identity and duplicate-location constraints are enforced.
- The assessment calculator has extensive unit coverage and is deterministic.

## Inconsistencies and defects

1. **P0 - No authentication or authorization.** Every mutation is publicly callable in any exposed deployment.
2. **P1 - Controllers own SQL and business workflows.** The codebase lacks services, repositories, typed models, and consistent domain exceptions.
3. **P1 - API response structures are inconsistent.** Spring uses `Map<String,Object>` and mixed snake/camel keys. Purchase-order lookup differs from inventory purchase-order list and demo data.
4. **P1 - Exception detail can reveal upstream/implementation state.** The forecast proxy can return raw FastAPI response text.
5. **P1 - AI service calls have no explicit timeouts or circuit-breaker policy** in `RestClient.create` or the forecast controller. A slow AI service may consume Spring request threads.
6. **P1 - No per-request user, audit actor, or mutation audit trail.** Assessment reviews are changeable by anyone.
7. **P2 - No pagination or sort/filter contract on inventory, shipment, supplier, PO, or status lists.**
8. **P2 - No global `@ControllerAdvice` for consistent error payloads.** Validation and upstream failures vary by endpoint.
9. **P2 - Duplicate status/product-name/warehouse semantics are only partially normalized.** Equality is case-insensitive in some places but database unique constraints are exact in others.
10. **P2 - Invoice/ERP shipment and supplier integrations do not exist.** Shipment and supplier tables are master/administrative records only.

## Inventory accounting correctness

The stock formula is on-hand minus allocations, plus confirmed remaining PO quantities. Allocation and receipt logic is transactional and isolated tests pass. [InventoryAccountingController.java](/Users/sravyavarada/supplychain-ai-platform/backend/src/main/java/com/supplychain/backend/InventoryAccountingController.java:30).

Missing capabilities include stock movement history beyond receipts and allocations, reversal/cancellation workflows, optimistic concurrency, supplier performance history, and shipment-event history.

