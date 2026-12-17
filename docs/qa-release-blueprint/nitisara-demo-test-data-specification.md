# Nitisara DEMO Test Data Specification

This specification is synthetic and non-production. It defines controlled browser-local DEMO data only. It must not be loaded into PostgreSQL.

## Organizations

- Northstar Industrial Supply Private Limited
- Apex Industrial Components
- Prime Steel Industries
- VoltEdge Electricals
- SafePack Solutions
- Global Sensor Technologies

All contact details use `.example` domains or clearly fictional values.

## Warehouses

| Warehouse | City | Purpose |
|---|---|---|
| Mumbai Central | Mumbai | Raw material and finished goods |
| Pune Distribution | Pune | Machinery distribution |
| Bangalore Warehouse | Bangalore | Safety and packaging |
| Chennai Logistics Hub | Chennai | Sensors and packaging |

## Products

| SKU | Product | Category | Unit |
|---|---|---|---|
| NS-BEAR-001 | Industrial Steel Bearings | Raw Materials | unit |
| NS-PUMP-002 | Hydraulic Pumps | Machinery | unit |
| NS-WIRE-003 | Copper Wiring Rolls | Electrical | roll |
| NS-GLOVE-004 | Industrial Safety Gloves | Safety Equipment | pair |
| NS-BELT-005 | Conveyor Belt Assemblies | Machinery | unit |
| NS-CARTON-006 | Packaging Cartons | Packaging | unit |
| NS-SENS-007 | Temperature Sensors | Electronics | unit |
| NS-FOAM-008 | Protective Packaging Foam | Packaging | pack |

## Inventory baseline

| SKU | On-hand | Warehouse | Policy safety/target/MOQ/pack/max/lead |
|---|---:|---|---|
| NS-BEAR-001 | 240 | Mumbai Central | 50/300/50/10/500/4 |
| NS-PUMP-002 | 38 | Pune Distribution | 10/60/5/5/100/8 |
| NS-WIRE-003 | 175 | Mumbai Central | 35/200/30/10/300/5 |
| NS-GLOVE-004 | 24 | Bangalore Warehouse | 26/80/10/10/140/0 |
| NS-BELT-005 | 92 | Pune Distribution | 20/130/25/5/200/6 |
| NS-CARTON-006 | 510 | Bangalore Warehouse | 60/600/100/50/1000/3 |
| NS-SENS-007 | 67 | Chennai Logistics Hub | 15/100/10/10/180/5 |
| NS-FOAM-008 | 16 | Chennai Logistics Hub | 20/100/20/10/160/7 |

## Supplier baseline

| Code | Name | Status | Category |
|---|---|---|---|
| NS-SUP-001 | Apex Industrial Components | ACTIVE | Machinery |
| NS-SUP-002 | Prime Steel Industries | ACTIVE | Raw Materials |
| NS-SUP-003 | VoltEdge Electricals | ACTIVE | Electrical |
| NS-SUP-004 | SafePack Solutions | UNDER_REVIEW | Packaging |
| NS-SUP-005 | Global Sensor Technologies | INACTIVE | Electronics |

## Allocation baseline

- NS-PUMP-002: `NS-ALLOC-PUMP-001`, 5, ACTIVE.
- NS-GLOVE-004: `NS-ALLOC-GLOVE-001`, 2, ACTIVE.

## Purchase order baseline

- Order `NS-DEMO-PO-008`
- Supplier: SafePack Solutions
- Warehouse: Chennai Logistics Hub
- Line: Protective Packaging Foam, 30
- Initial received: 0
- State: ORDERED

## Shipment baseline

| Tracking | SKU | Quantity | Status | Route |
|---|---|---:|---|---|
| NS-SHIP-BEAR-001 | NS-BEAR-001 | 40 | IN_TRANSIT | Mumbai→Bangalore |
| NS-SHIP-PUMP-002 | NS-PUMP-002 | 12 | DELAYED | Pune→Chennai |
| NS-SHIP-WIRE-003 | NS-WIRE-003 | 25 | DELIVERED | Mumbai→Hyderabad |
| NS-SHIP-BELT-005 | NS-BELT-005 | 8 | PENDING | Pune→Delhi |
| NS-SHIP-CARTON-006 | NS-CARTON-006 | 100 | IN_TRANSIT | Bangalore→Mumbai |

## DEMO demand history

For each SKU/warehouse combination, generate only a test fixture at controlled run time if the team's existing DEMO/AI test harness permits. It must remain labelled `SIMULATED`, contain at least 180 consecutive days if using the artifact demo generator, and never be represented as actual demand.

Suggested pattern:

- Base demand 3–12 units/day.
- Weekday and weekend factors.
- Non-negative integer output.
- Stable SKU/warehouse/date unique key.
- No fabricated stockouts or real customer records.

## Reset and isolation rules

- Reset must restore only local DEMO browser state.
- Tests must not alter the existing DEMO data intentionally in a way that contaminates subsequent runs.
- Each browser session should record test mutations and reset at the start/end.
- Synthetic IDs should use the `NS-QA-` prefix.
- No real `.example` identity is a real person or organization.

