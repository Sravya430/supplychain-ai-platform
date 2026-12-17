# Nitisara Data Integrity Test Plan

## Rule sources

The rules below are based on the Flyway schema and existing H2 transaction tests. They are acceptance criteria, not instructions to create live data.

## Stock invariants

| ID | Check | Rule | Test environment |
|---|---|---|---|
| DI-01 | Available stock | `available = on_hand - sum(active allocations)` | H2/PG |
| DI-02 | Allocation limit | Sum of active allocations cannot exceed on-hand | H2/PG |
| DI-03 | Allocation release | Released allocation is no longer included in available-stock calculation | H2/PG |
| DI-04 | Receipt on-hand | Receipt quantity increases on-hand once | H2/PG |
| DI-05 | Receipt remaining | Remaining ordered quantity decreases; received quantity increases | H2/PG |
| DI-06 | Incoming | Confirmed incoming equals remaining PO quantities for ORDERED/PARTIALLY_RECEIVED lines | H2/PG |
| DI-07 | Inventory position | `on_hand - active allocations + confirmed incoming` | H2/PG |
| DI-08 | Receipt rollback | Stock, PO line and PO status remain unchanged if transaction fails | H2/PG |

## Entity integrity

| ID | Check | Rule | Environment |
|---|---|---|---|
| DI-09 | SKU uniqueness/location | One SKU/warehouse pair is unique | PG |
| DI-10 | Product/SKU association | Same SKU may have warehouse rows but belongs to one canonical product | PG |
| DI-11 | Supplier reference | PO supplier exists and is active | H2/PG |
| DI-12 | Warehouse reference | PO warehouse matches every PO inventory warehouse | H2/PG |
| DI-13 | PO line uniqueness | No duplicate inventory line in a PO | PG/H2 |
| DI-14 | Receipt reference uniqueness | Receipt reference is globally unique | H2/PG |
| DI-15 | Allocation reference uniqueness | Allocation reference is globally unique in current schema semantics | H2/PG |
| DI-16 | Tracking uniqueness | Shipment tracking number unique | H2/PG |
| DI-17 | Supplier code uniqueness | Supplier code unique | H2/PG |
| DI-18 | Purchase history delete guard | Inventory and supplier cannot be deleted while referenced by POs | H2/PG |

## State transitions

| ID | Transition | Required behavior |
|---|---|---|
| DI-19 | PO ORDERED → PARTIALLY_RECEIVED | At least one line received, remaining quantity >0 |
| DI-20 | PO PARTIALLY_RECEIVED → RECEIVED | All lines received exactly |
| DI-21 | Receipt repeat | Existing receipt reference is conflict, not a second stock update |
| DI-22 | Allocation release | Active→RELEASED only; no restock on physical inventory |
| DI-23 | Assessment review | Eligibility requires REORDER_RECOMMENDED and matching assessment key |
| DI-24 | Shipment status | PENDING→IN_TRANSIT→DELIVERED or DELAYED; no stock mutation |

## Numeric boundary checks

- Quantity: 0 accepted only for inventory; 1 is minimum for allocation, receipt, PO line and shipment.
- Negative stock, unit price, receipt, allocation and PO quantity must be rejected.
- Integer overflow must be prevented or rejected.
- Policy values:
  - negative safety/target/maximum/lead time rejected;
  - MOQ and pack >0;
  - target cannot be below safety;
  - maximum cannot be below safety or target.
- Rating must remain 0–5.

## Transaction test requirements

The primary laptop may automate these in a rollback/H2/PostgreSQL test database:

- PO creation is atomic across PO header and lines.
- Receipt is atomic across receipt row, line received quantity, inventory on-hand and PO status.
- Inventory update and allocation invariant must be atomic.
- Assessment review update/insert race must remain consistent.
- Failed database operation must roll back all previous statements in the transaction.

## Database rows that must not be altered during QA design

No data was inserted in this plan. Production or shared primary-laptop database rows must not be used for write tests without authorization and a dedicated test database or transaction rollback.

