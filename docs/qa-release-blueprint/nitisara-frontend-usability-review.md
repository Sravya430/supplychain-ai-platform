# Nitisara Frontend Usability Review

## Primary supply-chain manager journey

### 1. Open dashboard

**Implementation:** Overview shows stock units, active shipments, supplier count, and assessment attention.

**Usability concerns**

- The distinction between live and simulated values is visible in several places but not at the top of every metric.
- Refresh and loading states exist.
- Deep-link routing is absent.

**Enhancement, not defect:** add data timestamps and “source: DEMO/LIVE/AI unavailable” at every intelligence KPI.

### 2. Understand inventory health

**Implementation:** Inventory shows on-hand, allocated, available, incoming, position and assessment status.

**Strength:** formulas and missing inputs are exposed.

**Defect:** the inventory page is very dense and combines details, policy, allocations, POs and receipts.

**Enhancement:** split it into product detail, policy, inventory movement, procurement and review tabs.

### 3. Identify low-stock products

**Implementation:** assessment statuses and attention counts.

**Current limitation:** LIVE lead-time forecast-dependent reorder point is unavailable unless verified ACTUAL forecast exists.

**Usability risk:** users may confuse MONITOR or INSUFFICIENT_DATA with an explicit reorder result.

**Expected copy:** explain unavailable forecast separately from a healthy or critical status.

### 4. Review suppliers

**Implementation:** supplier CRUD and status.

**Gap:** supplier rating is master-data rating, not delivery performance.

**Confusing behavior:** inactive suppliers are excluded from PO supplier choices, but the UI should explicitly explain why.

### 5. Create purchase order

**Implementation:** selected inventory row, active suppliers, order number and quantity.

**Gaps**

- expected delivery date is not shown in the inventory PO form.
- the UI does not display supplier lead-time context during order creation.
- no review/confirmation summary before creation.
- no product/warehouse context in every PO form error.

### 6. Record goods receipt

**Implementation:** partial receipt form with remaining maximum.

**Strength:** remaining and received quantities are visible.

**Gaps**

- no separate receipt history view for all POs.
- no receipt date default/confirmation feedback beyond refreshed totals.
- duplicate references depend on the user noticing an error.

### 7. Allocate inventory

**Implementation:** allocation reference and quantity form.

**Usability improvements**

- show available stock immediately beside the allocation quantity field.
- disable allocation submit when quantity > available where known.
- distinguish active and released allocations.

### 8. Track shipments

**Implementation:** CRUD/status/filter/table.

**Missing interactions**

- no shipment event timeline.
- no actual-delivery date.
- no supplier/warehouse/PO relationship.
- no status transition restriction in UI.

### 9. Review demand forecast

**Implementation:** chart, selector, provenance notice and seven-day breakdown.

**Strength:** simulated origin is clearly disclosed.

**Problems**

- no confidence interval or model evaluation in the screen.
- no inventory implication unless a matching demo/actual result is separately calculated.
- missing artifact and live unavailable states must remain clear and not look like “no data” in the chart.

### 10. Understand operational risks

**Implementation:** risk/assessment statuses and reasons.

**Usability improvements**

- show a consistent status legend for HEALTHY, MONITOR, CRITICAL, POLICY_CONFLICT, INSUFFICIENT_DATA.
- separate data-quality problems from policy and stock risk.
- keep human review and create-purchase-order actions visually distinct.

## Defect vs enhancement classification

### Defects

- AI Assistant navigation exposes a placeholder.
- Navbar search is visually interactive but no operation occurs.
- Shipment, supplier and inventory UI does not show real identity/authentication context.
- LIVE pages can present unavailable data as generic errors rather than a clear source/status.

### Enhancements

- URL routing.
- Centralized notification system.
- Inventory detail tabs.
- Shipment events and supplier performance.
- Model evaluation and confidence.
- Mobile/responsive audit beyond build acceptance.

