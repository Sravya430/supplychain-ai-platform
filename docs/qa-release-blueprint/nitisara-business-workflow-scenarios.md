# Nitisara Realistic Business Workflow Scenarios

All data below is fictional and synthetic. It must not be inserted into PostgreSQL or operational systems. Its purpose is controlled DEMO test design.

## Scenario A: Stock-out investigation

**Organizations:** Northstar Industrial Supply; Apex Industrial Components.

**Entities**

| Entity | Fictional value |
|---|---|
| Inventory | Hydraulic Pump SK-HP-100, Pune, on-hand 38 |
| Allocation | Reserved for order NS-2026-044, 5 units |
| Available | 33 units |
| Policy | safety 10, target 60, MOQ 5, pack 5, maximum 100, lead time 8 |
| Supplier | Apex Industrial Components, ACTIVE |
| Shipment | SCA-DEMO-HP-01, IN_TRANSIT or DELAYED |

**Expected flow**

1. Dashboard shows the pump among items requiring attention.
2. Inventory detail shows on-hand 38, allocated 5, available 33, confirmed incoming and position.
3. With lead time 8 and no verified actual forecast, forecast-dependent reorder quantity is unavailable.
4. If policy permits lead-time zero only, policy-only reassessment may remain available; otherwise the result is INSUFFICIENT_DATA/MONITOR according to rules.
5. No order or purchase request is silently created by review.

**Consistency rules**

- Available = on-hand − active allocations.
- Position = available + remaining confirmed incoming.
- Receipt increases on-hand and decreases remaining incoming.
- Shipment status does not mutate stock.

## Scenario B: Partial receipt

**Organizations:** Northstar Industrial Supply; SafePack Solutions.

**Entities**

| Entity | Fictional value |
|---|---|
| Product | Protective Packaging Foam SK-FOAM-008 |
| Warehouse | Chennai Logistics Hub |
| Supplier | SafePack Solutions, ACTIVE |
| PO | NS-DEMO-PO-008, ordered 30 |
| Initial on-hand | 16 |

**Steps**

1. Create PO for 30 units.
2. Record receipt 12 under unique reference GRN-FOAM-001.
3. Record receipt 18 under GRN-FOAM-002.

**Expected outcome**

- On PO creation: on-hand 16, confirmed incoming 30.
- After first receipt: on-hand 28, incoming 18, PO PARTIALLY_RECEIVED.
- After second receipt: on-hand 46, incoming 0, PO RECEIVED.
- Reusing either receipt reference is rejected.

## Scenario C: Allocation prevents oversubscription

**Organization:** Northstar Industrial Supply.

| Step | On-hand | Active allocation | Available |
|---|---:|---:|---:|
| Initial | 20 | 0 | 20 |
| Reserve NS-ORDER-100 | 20 | 20 | 0 |
| Attempt second 1-unit reservation | 20 | 20 | 0 |
| Release NS-ORDER-100 | 20 | 0 | 20 |

**Business outcome:** The second reservation must fail, and inventory quantity cannot be reduced below active allocations.

## Scenario D: Supplier and shipment review

**Fictional suppliers**

- Apex Industrial Components: machinery, ACTIVE.
- Prime Steel Industries: raw materials, ACTIVE.
- VoltEdge Electricals: electrical, UNDER_REVIEW or ACTIVE.
- SafePack Solutions: packaging, UNDER_REVIEW.
- Global Sensor Technologies: electronics, INACTIVE.

**Flow**

1. Confirm that inactive suppliers are excluded from purchase-order supplier choices.
2. Create a PO only against active suppliers.
3. Track shipment by status and no-silent stock mutation.
4. A delayed shipment remains an operational fact, not automatic receipt or stock adjustment.

## Scenario E: Warehouse separation

**Products**

| SKU | Product | Warehouse | Opening stock |
|---|---|---|---|
| NS-BEAR-001 | Steel bearings | Mumbai Central | 240 |
| NS-BEAR-001 | Steel bearings | Pune Distribution | 40 |
| NS-SENS-007 | Temperature sensors | Chennai Logistics Hub | 67 |

**Expected outcomes**

- Same SKU is allowed in multiple warehouse rows.
- Identical SKU/warehouse duplicates are rejected.
- Purchase-order warehouse must match the selected inventory row warehouse.
- Assessment is calculated independently per inventory row.

## Scenario F: Invalid data rejection

Use the following values in negative scenarios:

- Quantity: -1, 0 where zero is valid for inventory but invalid for allocations/receipts/PO lines.
- Unit price: -1.
- Rating: -0.01 and 5.01.
- Missing: SKU, product name, warehouse, supplier code, supplier name, shipment tracking, origin, destination.
- Status: unsupported enum values.
- Receipt: quantity above remaining, duplicate reference, wrong PO line.

**Acceptance rule:** Rejection must not alter stock, incoming, PO state, or allocation state.

