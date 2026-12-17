# Nitisara Independent Acceptance Test Plan

## Scope and source basis

The QA plan source was prepared against application code at commit `ee2aa2069d5a1ff51f10a35ce175186de2c9d726`. At final QA inventory, the checkout was on `docs/secondary-engineering-audit` at `486ee55be7c224b1234674881eca99fa62f27e9c`, which adds secondary-audit documentation to that application commit. No application source change was made for this QA plan.

This plan is for the code at commit `ee2aa2069d5a1ff51f10a35ce175186de2c9d726`. It uses implemented Spring/FastAPI/React behavior and existing H2 tests. No test was executed, no database write was made, and no service was started.

Priority: P0 release blocker, P1 must pass for controlled demo, P2 important, P3 enhancement.

Automation: A = readily automated, H = browser/manual UI, PG = PostgreSQL-specific integration, I = requires external AI/database integration.

## Implementation status key

- **Implemented** — route/UI/workflow is present.
- **H2-verified only** — backend test evidence exists but PostgreSQL and browser integration may remain unverified.
- **Mocked** — AI test substitutes an artifact/model response.
- **Unavailable** — intentionally refuses current result.
- **Placeholder** — visible UI exists without behavior.

## A. Dashboard

| ID | Type | Module/user scenario | Preconditions | Steps/input | Expected result | Integrity checks | Priority/automation/PostgreSQL |
|---|---|---|---|---|---|---|---|
| DASH-P-01 | Positive | Load DEMO dashboard | DEMO mode, reset data | Open Overview; wait for load | 8 inventory, 5 shipments, 5 suppliers and simulated assessment summaries | Counts match local DEMO state | P1/H/A no PG |
| DASH-P-02 | Positive | Refresh dashboard | DEMO mode | Click Refresh | Data reloads and refresh button exits loading | No duplicate records or stale IDs | P2/H no PG |
| DASH-P-03 | Positive | Navigate recent shipment | DEMO mode | View recent shipment, click Shipments | Shipment page shows same records | Tracking and status match | P2/H no PG |
| DASH-P-04 | Positive | Empty database | Empty LIVE inventory/shipments/suppliers | Open Overview | No fabricated totals or critical states; appropriate empty/unavailable values | No fallback to DEMO in LIVE | P0/H/PG |
| DASH-N-01 | Negative | Backend unavailable | LIVE mode, Spring stopped | Open Overview | Error plus Retry; no partial success displayed as live data | No stale DEMO values | P0/H/I |
| DASH-N-02 | Negative | Assessment unavailable | LIVE mode, AI unavailable | Open Dashboard | Inventory attention unavailable rather than assumed healthy | Forecast/assessment clearly unavailable | P0/H/I |
| DASH-B-01 | Boundary | Zero inventory/supplier/shipment arrays | Empty result arrays | Open Overview | Zero totals, no null arithmetic or division failure | Counts are zero; no negative stock | P1/A/H no PG |
| DASH-I-01 | Integration | All LIVE dependencies | PostgreSQL, Spring, FastAPI, auth-free test scope | Load Dashboard | Inventory, shipment, supplier, assessment and health values originate from live services | IDs and statuses match direct reads | P0/H/I/PG |

## B. Inventory

| ID | Type | Module/user scenario | Preconditions | Steps/input | Expected result | Integrity checks | Priority/automation/PostgreSQL |
|---|---|---|---|---|---|---|---|
| INV-P-01 | Positive | Create inventory | Valid active supplier/warehouse context | SKU `QA-001`, name, category, quantity 10, price 25.50, warehouse `QA-Hub` | Record created; warehouse and product identities created | Quantity 10; positive price; warehouse/product IDs populated | P0/A/PG |
| INV-P-02 | Positive | Same SKU at second warehouse | First row exists | Add `QA-001` at `QA-Wh-2`, quantity 5 | Allowed because SKU can span warehouses | One product, two inventory rows | P0/A/PG |
| INV-P-03 | Positive | Edit quantity | Existing row | Change on-hand to 20 | Updated row and assessments reflect 20 | No allocation below quantity | P1/A/PG |
| INV-P-04 | Positive | Delete unused inventory | No PO/allocation/policy | Delete row | Row deleted | Related records absent and no orphan row | P1/A/PG |
| INV-N-01 | Negative | Negative quantity | Existing UI/backend | quantity `-1` | HTTP 400/UI validation | No row change | P0/A/PG |
| INV-N-02 | Negative | Missing warehouse | Warehouse blank/whitespace | Create | HTTP 400 | No product/warehouse orphan | P0/A/PG |
| INV-N-03 | Negative | Negative unit price | price `-0.01` | Create/edit | Rejected | No invalid row | P0/A/PG |
| INV-N-04 | Negative | Duplicate SKU/location | Existing same SKU/warehouse | Create another identical location | HTTP 409 | Row count unchanged | P0/A/PG |
| INV-N-05 | Negative | SKU name conflict | Existing SKU | Create same SKU under different product name | HTTP 409 | SKU remains associated with original product | P1/A/PG |
| INV-N-06 | Negative | Edit below allocations | On-hand 20, active allocation 20 | Set quantity 19 | HTTP 400 | On-hand/allocated/available unchanged | P0/A/PG |
| INV-N-07 | Negative | Delete with purchase history | PO line references inventory | Delete | HTTP 409 | Inventory/PO remain unchanged | P0/A/PG |
| INV-B-01 | Boundary | Zero quantity | Valid fields | quantity `0`, no allocation | Created and available 0 | Status critical/insufficient according to policy, not negative | P1/A/PG |
| INV-B-02 | Boundary | Integer maximum on hand | H2 known test | quantity `Integer.MAX_VALUE` plus receipt | No arithmetic overflow; receipt rolls back on DB failure | Check database-native integer range in PostgreSQL | P1/A/PG |

## C. Suppliers

| ID | Type | Module/user scenario | Preconditions | Steps/input | Expected result | Integrity checks | Priority/automation/PostgreSQL |
|---|---|---|---|---|---|---|---|
| SUP-P-01 | Positive | Create supplier | Valid fields | Code, name, status ACTIVE, rating 4.25 | Supplier created | Code unique; rating in range | P1/A/PG |
| SUP-P-02 | Positive | Edit supplier | Existing supplier | Change status/contact/category | Updated | Purchase orders remain linked | P2/A/PG |
| SUP-N-01 | Negative | Missing code/name/status | Blank required fields | Create | HTTP 400 | No row | P0/A/PG |
| SUP-N-02 | Negative | Duplicate code | Existing code | Create/update | HTTP 409 | Existing row unchanged | P0/A/PG |
| SUP-N-03 | Negative | Invalid rating | ratings -0.01 or 5.01 | Create/edit | HTTP 400 | No out-of-range rating | P1/A/PG |
| SUP-N-04 | Negative | Invalid status | status `BANNED` | Create/edit | HTTP 400 | Status remains allowed enum | P1/A/PG |
| SUP-N-05 | Negative | Delete referenced supplier | Active PO references supplier | Delete | HTTP 409 | Supplier and PO preserved | P0/A/PG |
| SUP-B-01 | Boundary | Rating 0 and 5 | Valid fields | Save each boundary | Accepted | Rating stored exactly | P2/A/PG |

## D. Procurement

| ID | Type | Module/user scenario | Preconditions | Steps/input | Expected result | Integrity checks | Priority/automation/PostgreSQL |
|---|---|---|---|---|---|---|---|
| PO-P-01 | Positive | Create PO | Active supplier, valid warehouse/item | Order number, supplier, warehouse, line quantity 100 | ORDERED; no stock added | Confirmed incoming 100; on-hand unchanged | P0/A/PG |
| PO-P-02 | Positive | Partial receipts | Existing open PO line ordered 100 | Receipt 40 | PARTIALLY_RECEIVED | On-hand +40; line received 40; remaining 60 | P0/A/PG |
| PO-P-03 | Positive | Complete receipts | Existing remaining 60 | Receipt 60 | RECEIVED | Remaining 0; on-hand increases 60 exactly once | P0/A/PG |
| PO-P-04 | Positive | Expected delivery omitted | Valid PO | Leave date null | Created | Date remains null and status still ORDERED | P2/A/PG |
| PO-N-01 | Negative | Missing order number/supplier/warehouse/line | Omit required data | Create PO | HTTP 400 | No PO/line | P0/A/PG |
| PO-N-02 | Negative | Inactive supplier | Supplier status INACTIVE | Create | 400 or 409 | No PO | P0/A/PG |
| PO-N-03 | Negative | Invalid warehouse for inventory | Warehouse differs from item warehouse | Create | HTTP 400 | No PO/line | P0/A/PG |
| PO-N-04 | Negative | Duplicate PO number | Existing order number | Create | HTTP 409 | Row count unchanged | P0/A/PG |
| PO-N-05 | Negative | Duplicate line | Same inventory twice | Create | 400 | No PO/line | P0/A/PG |
| PO-N-06 | Negative | Duplicate receipt reference | Same reference used | Receipt duplicate | HTTP 409 | No stock/received quantity changed | P0/A/PG |
| PO-N-07 | Negative | Receipt above remaining | remaining 25, quantity 26 | Receive | HTTP 400 | No stock or received quantity change | P0/A/PG |
| PO-N-08 | Negative | Cancelled PO receipt | status CANCELLED | Receipt | HTTP 400 | No stock change | P1/A/PG |
| PO-N-09 | Negative | Wrong PO line | Line not in PO | Receipt | HTTP 404 | No stock change | P1/A/PG |
| PO-N-10 | Negative | Zero/negative receipt | quantity 0 or -1 | Receive | HTTP 400 | No stock change | P0/A/PG |
| PO-I-01 | Integration | Receipt rollback | Inject database failure after partial state write | Complete receipt | Entire receipt transaction rolls back | Received quantity, on-hand, PO status unchanged | P0/A/PG |

## E. Inventory allocation

| ID | Type | Module/user scenario | Preconditions | Steps/input | Expected result | Integrity checks | Priority/automation/PostgreSQL |
|---|---|---|---|---|---|---|---|
| ALC-P-01 | Positive | Allocate available stock | On-hand 20 | Allocate 12 | Active allocation; available 8 | Inventory position unchanged minus allocation | P0/A/PG |
| ALC-P-02 | Positive | Release allocation | Active 12 | Release | Allocation status RELEASED | Available returns to 20; on-hand unchanged | P0/A/PG |
| ALC-N-01 | Negative | Insufficient stock | On-hand 20, existing active 12 | Allocate 9 | HTTP 400 | Available remains 8 | P0/A/PG |
| ALC-N-02 | Negative | Zero/negative quantity | On-hand 20 | quantity 0/-1 | HTTP 400 | No allocation | P0/A/PG |
| ALC-N-03 | Negative | Duplicate allocation reference | Reference already exists | Reuse for second allocation | HTTP 409 | Existing allocation unchanged | P0/A/PG |
| ALC-N-04 | Negative | Release unknown allocation | Inventory exists | Unknown reference | HTTP 404 | No record changed | P1/A/PG |
| ALC-B-01 | Boundary | Allocate entire on-hand | quantity equal on-hand | Allocate | Available 0, allocation succeeds | Allocated equals on-hand | P0/A/PG |
| ALC-B-02 | Boundary | Release after inventory edit | Allocation 20, attempted on-hand 19 | Edit and release | Edit rejected if allocation exceeds stock; release works only while it remains consistent | Available/on-hand invariant | P0/A/PG |

## F. Shipments

| ID | Type | Module/user scenario | Preconditions | Steps/input | Expected result | Integrity checks | Priority/automation/PostgreSQL |
|---|---|---|---|---|---|---|---|
| SHP-P-01 | Positive | Create shipment | Valid fields | Tracking, SKU, product, quantity, route, status PENDING | Shipment created | Status in allowed enum | P1/A/PG |
| SHP-P-02 | Positive | Status transition | PENDING shipment | PENDING→IN_TRANSIT→DELIVERED | UI/backend accepts valid statuses | Shipment identity unchanged | P1/A/PG |
| SHP-N-01 | Negative | Missing tracking | Blank tracking | Create | HTTP 400 | No row | P0/A/PG |
| SHP-N-02 | Negative | Invalid status | status `LOST_FOREVER` | Create/edit | HTTP 400 | No invalid status | P0/A/PG |
| SHP-N-03 | Negative | Duplicate tracking | Existing tracking | Create/update | HTTP 409 | Existing row unchanged | P0/A/PG |
| SHP-N-04 | Negative | Missing route | origin/destination blank | Create | HTTP 400 | No row | P1/A/PG |
| SHP-N-05 | Negative | Invalid quantity | 0 or negative | Create/edit | HTTP 400 | No row change | P0/A/PG |
| SHP-I-01 | Integration | Shipment inventory consistency | Shipment SKU and inventory warehouse | Create shipment | Shipping status does not add or remove physical stock until goods receipt | No silent inventory mutation | P0/A/PG |

## G. Inventory assessment

| ID | Type | Module/user scenario | Preconditions | Steps/input | Expected result | Integrity checks | Priority/automation/PostgreSQL |
|---|---|---|---|---|---|---|---|
| ASM-P-01 | Positive | Healthy policy | Lead time zero or verified forecast; position above thresholds | Assess | HEALTHY where rules support it | Calculation values and key deterministic | P1/A/PG |
| ASM-P-02 | Positive | Monitor | Available ≤ safety or position below target but above reorder point | Assess | MONITOR | No purchase order auto-created | P1/A/PG |
| ASM-P-03 | Positive | Policy conflict | target < safety or max < safety | Save/assess | POLICY_CONFLICT | No suggested quantity | P0/A/PG |
| ASM-P-04 | Positive | Accept eligible review | REORDER_RECOMMENDED | POST ACCEPTED | Review stored; no PO created | Assessment key and decision persisted | P0/A/PG |
| ASM-P-05 | Positive | Defer/dismiss review | Eligible | POST each decision | Stored appropriately | Status can be refreshed | P1/A/PG |
| ASM-N-01 | Negative | Missing policy | No active policy | Assess | INSUFFICIENT_DATA | Missing policy is explicit | P1/A/PG |
| ASM-N-02 | Negative | Lead time > 7 | Lead time 8 | Assess | No extrapolation; insufficient/unavailable state | Reorder point null | P0/A/PG |
| ASM-N-03 | Negative | Missing ACTUAL forecast | LIVE forecast unavailable | Assess | Missing forecast reason; no simulated substitution | data origin unknown/not eligible | P0/I/PG |
| ASM-N-04 | Negative | Review stale key | Change stock/policy/forecast | Submit old key | HTTP 409 | No review update | P0/A/PG |
| ASM-N-05 | Negative | Review ineligible status | Status MONITOR/HEALTHY | Submit | HTTP 409 | No review row | P0/A/PG |
| ASM-N-06 | Negative | Invalid review decision | `APPROVED` | Submit | HTTP 400 | No review row | P0/A/PG |
| ASM-B-01 | Boundary | Allocated equals on-hand | Available 0 | Assess | CRITICAL_STOCK_RISK if no negative accounting | Reorder not falsely suggested | P0/A/PG |
| ASM-B-02 | Boundary | On-hand below zero due bad allocations | Allocation exceeds on-hand | Assess | INSUFFICIENT_DATA, explicit correction reason | No reorder suggested | P0/A/PG |
| ASM-B-03 | Boundary | Position at reorder point | position == reorderPoint | Assess | Reorder logic applies <=; suggested quantity may be produced | No off-by-one | P0/A/PG |

## H. Forecasting

### DEMO

| ID | Type | Scenario | Steps/input | Expected | Integrity | Priority/automation/PostgreSQL |
|---|---|---|---|---|---|---|
| FC-D-P-01 | Positive | Artifact loadable | Valid artifact, DEMO | Open Forecast | Four SKU/warehouse series, seven daily predictions each | Origin SIMULATED, 7 horizons | P0/I/Mock or integration |
| FC-D-P-02 | Positive | Refresh | Valid artifact | Refresh Forecast | New request returns same deterministic scenario unless code changes | Same SKU/warehouse identities | P2/A |
| FC-D-P-03 | Positive | Product selector | Four products | Select/rotate | Chart and metrics update | Selected SKU matches chart | P1/H |
| FC-D-N-01 | Negative | Missing artifact | Artifact absent | Open Forecast | 503 unavailable state | No chart or fabricated values | P0/A/I |
| FC-D-N-02 | Negative | Unreadable artifact | Invalid/corrupt mocked artifact | Open | 503, actionable unavailable reason | No fallback predictions | P0/A/I |
| FC-D-N-03 | Negative | Schema mismatch | Reversed/missing features | Open | 503 feature schema error | No forecast | P0/A/I |
| FC-D-N-04 | Negative | Future actual input | Invalid API input | Source unknown | 503 source error or HTTP validation | No simulation fallback | P0/A/I |

### LIVE

| ID | Type | Scenario | Steps/input | Expected | Integrity | Priority/automation/PostgreSQL |
|---|---|---|---|---|---|---|
| FC-L-P-01 | Positive | Empty ACTUAL history | Connected DB, no ACTUAL rows | LIVE Forecast | 503, explicit no ACTUAL history | No DEMO fallback | P0/I/PG |
| FC-L-P-02 | Positive | Fewer than 14 rows | 13 ACTUAL rows, never manufactured | LIVE Forecast | 503 insufficient history | No forecast | P0/I/PG |
| FC-L-P-03 | Positive | Gapped history | 14+ rows with missing date | LIVE Forecast | 503 date-gap reason | No forecast | P0/I/PG |
| FC-L-P-04 | Positive | Duplicate history | Duplicate SKU/date/warehouse | LIVE Forecast | 503 duplicate reason | No forecast | P0/I/PG |
| FC-L-P-05 | Positive | Declared actual without provenance | Valid structural actual rows but unverified source | LIVE Forecast | 503 no source provenance | No forecast | P0/I/PG |
| FC-L-N-01 | Negative | AI unavailable | FastAPI stopped | LIVE proxy | 503 or Spring 503 with service-unavailable detail | Frontend unavailable state | P0/I/PG |
| FC-L-N-02 | Negative | Backend proxy | Invalid Spring proxy path | LIVE | Never request simulated source | Source remains actual | P0/I/PG |
| FC-L-N-03 | Negative | Missing database | DB unavailable | LIVE | 503 actual history unavailable | No simulated fallback | P0/I/PG |
| FC-L-U-01 | Unsupported | Valid actual production model | Only after real approved artifact, provenance and PG | LIVE forecast | 7 predictions and approved actual model response | Model/runtimes/source/identity verified | P0/I/PG |

