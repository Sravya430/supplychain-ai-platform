import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, Check, ChevronRight, Package, Plus, RefreshCw,
  RotateCcw, Save, Trash2, Truck, X,
} from 'lucide-react';

import {
  addInventory,
  allocateInventory,
  adjustInventoryStock,
  cancelInventoryReceipt,
  createInventoryPurchaseOrder,
  deleteInventory,
  getDemandForecast,
  getInventory,
  getInventoryAllocations,
  getInventoryAssessment,
  getInventoryAssessments,
  getInventoryPurchaseOrders,
  getInventoryMovements,
  getSuppliers,
  isDemoDataMode,
  receiveInventoryGoods,
  releaseInventoryAllocation,
  reviewInventoryAssessment,
  saveInventoryPolicy,
  updateInventory,
} from '../services/api';
import { matchForecastToInventory } from '../services/forecastMatching';
import { useAuth } from '../services/authContext';

const EMPTY_ITEM = {
  sku: '', productName: '', category: '', quantity: '', unitPrice: '', warehouse: '',
};

const POLICY_FIELDS = [
  ['safety_stock', 'Safety stock'],
  ['target_stock', 'Target stock'],
  ['minimum_order_quantity', 'Minimum order quantity'],
  ['pack_size', 'Pack size'],
  ['maximum_stock_level', 'Maximum stock'],
  ['supplier_lead_time_days', 'Supplier lead time (days)'],
];

function shown(value) {
  return value == null || value === '' ? '—' : Number(value).toLocaleString('en-IN');
}

function statusLabel(status) {
  return String(status || 'INSUFFICIENT_DATA').replaceAll('_', ' ');
}

function normalizePurchaseOrders(records) {
  const orders = new Map();
  for (const record of records) {
    let order = orders.get(record.id);
    if (!order) {
      order = {
        id: record.id,
        order_number: record.order_number,
        status: record.status,
        expected_delivery: record.expected_delivery,
        supplier_name: record.supplier_name || `Supplier ${record.supplier_id}`,
        warehouse: record.warehouse,
        lines: [],
      };
      orders.set(record.id, order);
    }
    const lineId = record.line_id ?? record.lines?.[0]?.id;
    let line = order.lines.find((item) => Number(item.id) === Number(lineId));
    if (!line) {
      const demoLine = record.lines?.[0];
      line = {
        id: lineId,
        inventory_id: record.inventory_id ?? demoLine?.inventory_id,
        ordered_quantity: record.ordered_quantity ?? demoLine?.ordered_quantity,
        received_quantity: record.received_quantity ?? demoLine?.received_quantity ?? 0,
        receipts: [],
      };
      order.lines.push(line);
    }
    if (record.receipt_id && !line.receipts.some((receipt) => receipt.id === record.receipt_id)) {
      line.receipts.push({
        id: record.receipt_id,
        receipt_reference: record.receipt_reference,
        quantity: record.receipt_quantity,
        actual_receipt_date: record.actual_receipt_date,
        cancelled_at: record.cancelled_at,
        cancellation_reason: record.cancellation_reason,
      });
    }
    if (record.lines) {
      line.receipts = record.receipts
        .filter((receipt) => Number(receipt.purchase_order_line_id) === Number(line.id))
        .map((receipt) => ({ ...receipt, id: receipt.receipt_reference }));
    }
  }
  return [...orders.values()];
}

export default function Inventory() {
  const { hasRole } = useAuth();
  const canManageInventory = hasRole('ADMIN', 'INVENTORY_MANAGER');
  const canOperate = hasRole('ADMIN', 'OPERATIONS_MANAGER');
  const canReview = hasRole('ADMIN', 'OPERATIONS_MANAGER');
  const [records, setRecords] = useState([]);
  const [assessments, setAssessments] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [assessment, setAssessment] = useState(null);
  const [allocations, setAllocations] = useState([]);
  const [orders, setOrders] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [forecastProducts, setForecastProducts] = useState([]);
  const [forecastError, setForecastError] = useState('');
  const [loading, setLoading] = useState(true);
  const [assessmentError, setAssessmentError] = useState('');
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [itemForm, setItemForm] = useState(EMPTY_ITEM);
  const [editingId, setEditingId] = useState(null);
  const [showItemForm, setShowItemForm] = useState(false);
  const [policyForm, setPolicyForm] = useState(null);
  const [allocationForm, setAllocationForm] = useState({ allocationReference: '', quantity: '' });
  const [purchaseForm, setPurchaseForm] = useState({ orderNumber: '', supplierId: '', orderedQuantity: '' });
  const [receiptForms, setReceiptForms] = useState({});
  const [reviewNote, setReviewNote] = useState('');
  const [adjustmentForm, setAdjustmentForm] = useState({ newQuantity: '', reason: '', reference: '' });
  const [movements, setMovements] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('product_name');
  const [showReleasedAllocations, setShowReleasedAllocations] = useState(false);

  const loadRecords = useCallback(async (preferredId) => {
    try {
      setLoading(true);
      setError('');
      const [inventoryResult, assessmentResult] = await Promise.allSettled([
        getInventory(), getInventoryAssessments(),
      ]);
      if (inventoryResult.status === 'rejected') throw inventoryResult.reason;
      const inventoryData = inventoryResult.value;
      const assessmentData = assessmentResult.status === 'fulfilled'
        ? assessmentResult.value : [];
      setAssessmentError(assessmentResult.status === 'rejected'
        ? assessmentResult.reason.message || 'Assessments are unavailable.' : '');
      setRecords(inventoryData);
      setAssessments(assessmentData);
      const nextId = inventoryData.some((item) => Number(item.id) === Number(preferredId))
        ? Number(preferredId) : inventoryData[0]?.id ?? null;
      setSelectedId(nextId);
    } catch (loadError) {
      setError(loadError.message || 'Unable to load inventory and assessments.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadDetails = useCallback(async (id) => {
    if (id == null) return;
    setDetailsLoading(true);
    const [assessmentResult, allocationResult, orderResult, supplierResult, forecastResult, movementResult] = await Promise.allSettled([
      getInventoryAssessment(id),
      getInventoryAllocations(id),
      getInventoryPurchaseOrders(id),
      getSuppliers(),
      getDemandForecast(),
      isDemoDataMode() ? Promise.resolve([]) : getInventoryMovements(id),
    ]);
    if (assessmentResult.status === 'fulfilled') {
      setAssessment(assessmentResult.value);
      setPolicyForm({
        safety_stock: assessmentResult.value.policy?.safety_stock ?? '',
        target_stock: assessmentResult.value.policy?.target_stock ?? '',
        minimum_order_quantity: assessmentResult.value.policy?.minimum_order_quantity ?? '',
        pack_size: assessmentResult.value.policy?.pack_size ?? '',
        maximum_stock_level: assessmentResult.value.policy?.maximum_stock_level ?? '',
        supplier_lead_time_days: assessmentResult.value.policy?.supplier_lead_time_days ?? '',
        status: assessmentResult.value.policy?.status ?? 'ACTIVE',
        effective_date: assessmentResult.value.policy?.effective_date?.slice(0, 10)
          || new Date().toISOString().slice(0, 10),
      });
    } else {
      setError(assessmentResult.reason.message || 'Unable to load the inventory assessment.');
      setAssessment(null);
    }
    setAllocations(allocationResult.status === 'fulfilled' ? allocationResult.value : []);
    setOrders(orderResult.status === 'fulfilled' ? normalizePurchaseOrders(orderResult.value) : []);
    setSuppliers(supplierResult.status === 'fulfilled' ? supplierResult.value : []);
    setMovements(movementResult.status === 'fulfilled' ? movementResult.value : []);
    if (forecastResult.status === 'fulfilled') {
      setForecastProducts(forecastResult.value?.data?.results || []);
      setForecastError('');
    } else {
      setForecastProducts([]);
      setForecastError(forecastResult.reason.message || 'Forecast is unavailable.');
    }
    setDetailsLoading(false);
  }, []);

  useEffect(() => {
    Promise.resolve().then(() => loadRecords(null));
  }, [loadRecords]);
  useEffect(() => {
    if (selectedId != null) Promise.resolve().then(() => loadDetails(selectedId));
  }, [selectedId, loadDetails]);

  const selectedItem = useMemo(
    () => records.find((item) => Number(item.id) === Number(selectedId)),
    [records, selectedId]
  );
  const selectedForecast = selectedItem
    ? forecastProducts.find((product) => product.sku === selectedItem.sku)
    : null;
  const forecastMatch = selectedForecast && selectedItem
    ? matchForecastToInventory(selectedForecast, [selectedItem])
    : null;
  const attentionCount = assessments.filter((item) => [
    'MONITOR', 'REORDER_RECOMMENDED', 'CRITICAL_STOCK_RISK', 'POLICY_CONFLICT', 'INSUFFICIENT_DATA',
  ].includes(item.status)).length;
  const pendingReviews = assessments.filter((item) => item.review?.available
    && item.review?.decision === 'PENDING').length;
  const criticalCount = assessments.filter((item) => item.status === 'CRITICAL_STOCK_RISK').length;
  const insufficientCount = assessments.filter((item) => item.status === 'INSUFFICIENT_DATA').length;
  const incomingValues = assessments.map((item) => item.stock?.confirmedIncoming);
  const incomingTotal = !assessmentError && incomingValues.length > 0
    && incomingValues.every((value) => Number.isFinite(Number(value)))
    ? incomingValues.reduce((sum, value) => sum + Number(value), 0) : null;

  const filteredRecords = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = records.filter((item) => {
      const summary = assessments.find((row) => Number(row.inventoryId) === Number(item.id));
      const matchesSearch = !query || [item.product_name, item.sku, item.warehouse, item.category]
        .some((value) => String(value ?? '').toLowerCase().includes(query));
      const matchesStatus = statusFilter === 'ALL'
        || String(summary?.status || 'INSUFFICIENT_DATA') === statusFilter;
      return matchesSearch && matchesStatus;
    });
    return [...list].sort((left, right) => {
      const leftSummary = assessments.find((row) => Number(row.inventoryId) === Number(left.id));
      const rightSummary = assessments.find((row) => Number(row.inventoryId) === Number(right.id));
      if (sortBy === 'quantity') return Number(right.quantity || 0) - Number(left.quantity || 0);
      if (sortBy === 'available') return Number(rightSummary?.stock?.availableStock ?? -1) - Number(leftSummary?.stock?.availableStock ?? -1);
      if (sortBy === 'position') return Number(rightSummary?.stock?.inventoryPosition ?? -1) - Number(leftSummary?.stock?.inventoryPosition ?? -1);
      if (sortBy === 'warehouse') return String(left.warehouse || '').localeCompare(String(right.warehouse || ''));
      return String(left.product_name || '').localeCompare(String(right.product_name || ''));
    });
  }, [records, assessments, search, statusFilter, sortBy]);

  async function refresh() {
    setNotice('');
    await loadRecords(selectedId);
    if (selectedId != null) await loadDetails(selectedId);
  }

  function openNewItem() {
    setEditingId(null);
    setItemForm({ ...EMPTY_ITEM });
    setShowItemForm(true);
    setError('');
  }

  function openEditItem(item) {
    setEditingId(item.id);
    setItemForm({
      sku: item.sku || '', productName: item.product_name || '', category: item.category || '',
      quantity: item.quantity ?? '', unitPrice: item.unit_price ?? '', warehouse: item.warehouse || '',
    });
    setShowItemForm(true);
    setError('');
  }

  async function saveItem(event) {
    event.preventDefault();
    try {
      setSaving(true);
      const payload = {
        ...itemForm,
        quantity: Number(itemForm.quantity),
        unitPrice: Number(itemForm.unitPrice),
      };
      const saved = editingId == null
        ? await addInventory(payload)
        : await updateInventory(editingId, payload);
      setShowItemForm(false);
      setNotice(editingId == null ? 'Inventory item created.' : 'Inventory item updated.');
      await loadRecords(saved.id);
    } catch (saveError) {
      setError(saveError.message || 'Unable to save inventory item.');
    } finally {
      setSaving(false);
    }
  }

  async function removeItem(item) {
    if (!window.confirm(`Delete ${item.product_name} at ${item.warehouse}?`)) return;
    try {
      await deleteInventory(item.id);
      setNotice('Inventory item deleted.');
      await loadRecords(null);
    } catch (deleteError) {
      setError(deleteError.message || 'Unable to delete inventory item.');
    }
  }

  async function savePolicy(event) {
    event.preventDefault();
    try {
      setSaving(true);
      const numericKeys = POLICY_FIELDS.map(([key]) => key);
      const payload = { ...policyForm };
      numericKeys.forEach((key) => {
        payload[key] = payload[key] === '' ? null : Number(payload[key]);
      });
      await saveInventoryPolicy(selectedId, payload);
      setNotice('Replenishment policy saved.');
      await refresh();
    } catch (saveError) {
      setError(saveError.message || 'Unable to save replenishment policy.');
    } finally {
      setSaving(false);
    }
  }

  async function submitAllocation(event) {
    event.preventDefault();
    try {
      await allocateInventory(selectedId, allocationForm.allocationReference, Number(allocationForm.quantity));
      setAllocationForm({ allocationReference: '', quantity: '' });
      setNotice('Stock allocation recorded.');
      await refresh();
    } catch (allocationError) {
      setError(allocationError.message || 'Unable to allocate stock.');
    }
  }

  async function releaseAllocation(reference) {
    try {
      await releaseInventoryAllocation(selectedId, reference);
      setNotice('Allocation released.');
      await refresh();
    } catch (releaseError) {
      setError(releaseError.message || 'Unable to release allocation.');
    }
  }

  async function submitPurchaseOrder(event) {
    event.preventDefault();
    try {
      await createInventoryPurchaseOrder({
        ...purchaseForm,
        inventoryId: selectedId,
        warehouseId: selectedItem.warehouse_id,
        orderedQuantity: Number(purchaseForm.orderedQuantity),
      });
      setPurchaseForm({ orderNumber: '', supplierId: '', orderedQuantity: '' });
      setNotice('Purchase order created. No stock was added until receipt.');
      await refresh();
    } catch (orderError) {
      setError(orderError.message || 'Unable to create purchase order.');
    }
  }

  async function submitReceipt(event, order, line) {
    event.preventDefault();
    const key = `${order.id}-${line.id}`;
    const form = receiptForms[key] || {};
    try {
      await receiveInventoryGoods(order.id, line.id, {
        receiptReference: form.reference,
        quantity: Number(form.quantity),
      });
      setReceiptForms((current) => ({ ...current, [key]: { reference: '', quantity: '' } }));
      setNotice('Goods receipt recorded and physical stock updated.');
      await refresh();
    } catch (receiptError) {
      setError(receiptError.message || 'Unable to receive goods.');
    }
  }

  async function submitAdjustment(event) {
    event.preventDefault();
    try {
      await adjustInventoryStock(selectedId, {
        newQuantity: Number(adjustmentForm.newQuantity),
        reason: adjustmentForm.reason,
        reference: adjustmentForm.reference || null,
      });
      setAdjustmentForm({ newQuantity: '', reason: '', reference: '' });
      setNotice('Stock adjustment recorded with the signed-in actor.');
      await refresh();
    } catch (adjustmentError) {
      setError(adjustmentError.message || 'Unable to adjust stock.');
    }
  }

  async function cancelReceipt(order, receipt) {
    if (isDemoDataMode()) {
      setError('Receipt cancellation is available in LIVE mode only.');
      return;
    }
    const reason = window.prompt(`Reason for cancelling ${receipt.receipt_reference}:`);
    if (!reason?.trim()) return;
    try {
      await cancelInventoryReceipt(order.id, receipt.id, reason.trim());
      setNotice(`Receipt ${receipt.receipt_reference} cancelled and stock reversed.`);
      await refresh();
    } catch (cancelError) {
      setError(cancelError.message || 'Unable to cancel receipt.');
    }
  }

  async function decideReview(decision) {
    try {
      await reviewInventoryAssessment(selectedId, assessment.assessmentKey, decision, reviewNote);
      setReviewNote('');
      setNotice(`Recommendation ${decision.toLowerCase()}. No purchase order was created.`);
      await refresh();
    } catch (reviewError) {
      setError(reviewError.message || 'Unable to save recommendation review.');
    }
  }

  return (
    <div className="dashboard-content inventory-intelligence">
      <div className="resource-breadcrumb">
        <span>Workspace</span><ChevronRight size={14} /><strong>Inventory Intelligence</strong>
      </div>
      <div className="inventory-page-heading">
        <div>
          <div className="resource-eyebrow">{isDemoDataMode() ? 'SIMULATED OPERATIONS' : 'LIVE OPERATIONS'}</div>
          <h1>Inventory Intelligence</h1>
          <p>Warehouse-aware stock accounting, policy checks, risk and human-reviewed replenishment.</p>
        </div>
        <div className="inventory-heading-actions">
          <button className="secondary-button" onClick={refresh} disabled={loading || detailsLoading}>
            <RefreshCw size={16} /> Refresh
          </button>
          {canManageInventory && <button className="primary-button" onClick={openNewItem}><Plus size={16} /> Add inventory</button>}
        </div>
      </div>

      {isDemoDataMode() && (
        <div className="inventory-demo-notice">
          DEMO MODE · Inventory, policies, allocations, orders and receipts use labeled browser-local sample data.
          Demo forecasts are simulated and are never used for LIVE recommendations.
        </div>
      )}
      {error && <div className="resource-error" role="alert"><AlertTriangle size={17} /><span>{error}</span><button onClick={() => setError('')} aria-label="Dismiss error"><X size={16} /></button></div>}
      {assessmentError && <div className="resource-error" role="status"><AlertTriangle size={17} /><span>Assessment unavailable: {assessmentError}</span></div>}
      {notice && <div className="inventory-success" role="status"><Check size={16} />{notice}</div>}

      <section className="inventory-summary-grid">
        <article><span>Inventory records</span><strong>{loading ? '…' : records.length}</strong></article>
        <article><span>Items requiring attention</span><strong>{loading ? '…' : assessmentError ? '—' : attentionCount}</strong></article>
        <article><span>Critical stock risks</span><strong>{loading ? '…' : assessmentError ? '—' : criticalCount}</strong></article>
        <article><span>Reviews awaiting decision</span><strong>{loading ? '…' : assessmentError ? '—' : pendingReviews}</strong></article>
        <article><span>Insufficient-data assessments</span><strong>{loading ? '…' : assessmentError ? '—' : insufficientCount}</strong></article>
        <article><span>Confirmed incoming units</span><strong>{loading ? '…' : shown(incomingTotal)}</strong></article>
      </section>

      <section className="inventory-layout">
        <div className="panel inventory-list-panel">
          <div className="panel-heading"><div><h3>By product and warehouse</h3><p>Each row is assessed independently.</p></div><Package size={20} /></div>
          <div className="resource-toolbar" style={{ marginBottom: '12px', gap: '8px', flexWrap: 'wrap' }}>
            <input
              aria-label="Search inventory"
              placeholder="Search SKU, product, warehouse..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              style={{ flex: '1 1 180px' }}
            />
            <select aria-label="Filter by assessment status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option value="ALL">All statuses</option>
              <option value="HEALTHY">Healthy</option>
              <option value="MONITOR">Monitor</option>
              <option value="REORDER_RECOMMENDED">Reorder recommended</option>
              <option value="CRITICAL_STOCK_RISK">Critical stock risk</option>
              <option value="POLICY_CONFLICT">Policy conflict</option>
              <option value="INSUFFICIENT_DATA">Insufficient data</option>
            </select>
            <select aria-label="Sort inventory" value={sortBy} onChange={(event) => setSortBy(event.target.value)}>
              <option value="product_name">Sort: Product</option>
              <option value="warehouse">Sort: Warehouse</option>
              <option value="quantity">Sort: On-hand (high)</option>
              <option value="available">Sort: Available (high)</option>
              <option value="position">Sort: Position (high)</option>
            </select>
          </div>
          {loading ? <div className="inventory-empty"><RefreshCw className="refresh-spin" /> Loading inventory…</div>
            : records.length === 0 ? <div className="inventory-empty">No inventory records. Add one to begin the stock workflow.</div>
              : filteredRecords.length === 0 ? <div className="inventory-empty">No inventory records match the current search or filter.</div>
              : <div className="inventory-table-wrap"><table className="inventory-table">
                <thead><tr><th>Product</th><th>Warehouse</th><th>On hand</th><th>Available</th><th>Position</th><th>Assessment</th></tr></thead>
                <tbody>{filteredRecords.map((item) => {
                  const summary = assessments.find((row) => Number(row.inventoryId) === Number(item.id));
                  return <tr key={item.id} className={Number(selectedId) === Number(item.id) ? 'selected' : ''} onClick={() => setSelectedId(item.id)}>
                    <td><strong>{item.product_name}</strong><small>{item.sku}</small></td>
                    <td>{item.warehouse || '—'}</td>
                    <td>{shown(item.quantity)}</td>
                    <td>{shown(summary?.stock?.availableStock)}</td>
                    <td>{shown(summary?.stock?.inventoryPosition)}</td>
                    <td>{assessmentError ? <span className="assessment-status insufficient-data">unavailable</span>
                      : <span className={`assessment-status ${String(summary?.status || 'INSUFFICIENT_DATA').toLowerCase().replaceAll('_', '-')}`}>{statusLabel(summary?.status)}</span>}</td>
                  </tr>;
                })}</tbody>
              </table></div>}
        </div>

        {selectedItem && (
          <div className="inventory-detail-column">
            <section className="panel inventory-detail-panel">
              <div className="panel-heading">
                <div><div className="resource-eyebrow">PRODUCT · WAREHOUSE DETAIL</div><h3>{selectedItem.product_name}</h3><p>{selectedItem.sku} · {selectedItem.warehouse || 'Warehouse unavailable'}</p></div>
                {canManageInventory && <div className="inventory-heading-actions">
                  <button className="secondary-button" onClick={() => openEditItem(selectedItem)}>Edit</button>
                  <button className="danger-button" onClick={() => removeItem(selectedItem)} aria-label="Delete inventory"><Trash2 size={15} /></button>
                </div>}
              </div>
              {detailsLoading ? <div className="inventory-empty">Refreshing details…</div> : assessment && <>
                <div className="inventory-status-row">
                  <span className={`assessment-status ${assessment.status.toLowerCase().replaceAll('_', '-')}`}>{statusLabel(assessment.status)}</span>
                  <span className="simulated-tag">{assessment.dataOrigin}</span>
                  {assessment.policyConflict && <strong>Policy conflict</strong>}
                </div>
                <div className="inventory-stock-grid">
                  {[
                    ['On-hand', assessment.stock.onHand], ['Allocated', assessment.stock.allocated],
                    ['Available', assessment.stock.availableStock], ['Confirmed incoming', assessment.stock.confirmedIncoming],
                    ['Inventory position', assessment.stock.inventoryPosition], ['Reorder point', assessment.stock.reorderPointAvailable ? assessment.stock.reorderPoint : null],
                    ['Suggested quantity', assessment.stock.suggestedReorderQuantity],
                  ].map(([label, value]) => <div key={label}><span>{label}</span><strong>{shown(value)}</strong></div>)}
                </div>
                {canManageInventory && !isDemoDataMode() && <form className="inventory-inline-form" onSubmit={submitAdjustment}>
                  <h4>Reasoned stock adjustment</h4>
                  <input required type="number" min="0" step="1" aria-label="New on-hand quantity" placeholder="New on-hand quantity" value={adjustmentForm.newQuantity} onChange={(event) => setAdjustmentForm((current) => ({ ...current, newQuantity: event.target.value }))} />
                  <input required maxLength="500" aria-label="Adjustment reason" placeholder="Reason" value={adjustmentForm.reason} onChange={(event) => setAdjustmentForm((current) => ({ ...current, reason: event.target.value }))} />
                  <input maxLength="150" aria-label="Adjustment reference" placeholder="Optional reference" value={adjustmentForm.reference} onChange={(event) => setAdjustmentForm((current) => ({ ...current, reference: event.target.value }))} />
                  <button className="secondary-button" type="submit">Record adjustment</button>
                </form>}
                {!isDemoDataMode() && <details className="inventory-calculation">
                  <summary>Stock movement history</summary>
                  {movements.length ? <ul className="inventory-compact-list">{movements.map((movement) => <li key={movement.id}>
                    <span>{movement.movement_type}: {movement.previous_quantity} → {movement.new_quantity} ({movement.quantity_delta > 0 ? '+' : ''}{movement.quantity_delta}) · {movement.reason}</span>
                  </li>)}</ul> : <p className="inventory-muted">No movement history is available.</p>}
                </details>}
                <div className="inventory-source-line">
                  <strong>Forecast matching:</strong>{' '}
                  {forecastError ? `UNAVAILABLE · ${forecastError}`
                    : forecastMatch ? `${forecastMatch.status} · ${forecastMatch.reasons.join(', ') || 'identity verified'}`
                      : assessment.forecast?.reason || 'No forecast series matches this product and warehouse.'}
                </div>
                {assessment.missingData?.length > 0 && <div className="inventory-data-note"><strong>Missing inputs</strong><ul>{assessment.missingData.map((item) => <li key={item}>{item}</li>)}</ul></div>}
                {assessment.reasons?.length > 0 && <div className="inventory-data-note"><strong>Assessment reasons</strong><ul>{assessment.reasons.map((item) => <li key={item}>{item}</li>)}</ul></div>}
                {assessment.warnings?.length > 0 && <div className="inventory-data-note"><strong>Policy warnings</strong><ul>{assessment.warnings.map((item) => <li key={item}>{item}</li>)}</ul></div>}
                <details className="inventory-calculation"><summary>Calculation inputs and formulas</summary>
                  <p>Available = {shown(assessment.stock.onHand)} on-hand − {shown(assessment.stock.allocated)} allocated = {shown(assessment.stock.availableStock)}.</p>
                  <p>Position = on-hand − allocated + confirmed incoming = {shown(assessment.stock.inventoryPosition)}.</p>
                  <p>Reorder point = actual forecast demand during lead time + safety stock. The result stays unavailable if actual forecast inputs are missing.</p>
                  <p>Suggested quantity = target stock − inventory position, then apply configured MOQ, pack size and maximum stock.</p>
                </details>
                {canReview && assessment.review?.available && <div className="inventory-review-box">
                  <h4>Human review · {assessment.review.decision}</h4>
                  <p>Reviewing this suggestion does not create a purchase order.</p>
                  <input aria-label="Review note" placeholder="Optional review note" value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} />
                  <div className="inventory-heading-actions">
                    <button className="primary-button" onClick={() => decideReview('ACCEPTED')}>Accept</button>
                    <button className="secondary-button" onClick={() => decideReview('DEFERRED')}>Defer</button>
                    <button className="secondary-button" onClick={() => decideReview('DISMISSED')}>Dismiss</button>
                  </div>
                </div>}
              </>}
            </section>

            <section className="inventory-detail-grid">
              <div className="panel inventory-subpanel">
                <div className="panel-heading"><div><h3>Replenishment policy</h3><p>Only configured values are used.</p></div><Save size={18} /></div>
                {canManageInventory && policyForm && <form onSubmit={savePolicy} className="inventory-policy-form">
                  <div className="inventory-form-grid">{POLICY_FIELDS.map(([key, label]) => <label key={key}><span>{label}</span><input type="number" min={key === 'minimum_order_quantity' || key === 'pack_size' ? 1 : 0} step="1" value={policyForm[key]} onChange={(event) => setPolicyForm((current) => ({ ...current, [key]: event.target.value }))} /></label>)}</div>
                  <label className="inventory-date-field"><span>Effective date</span><input type="date" value={policyForm.effective_date} onChange={(event) => setPolicyForm((current) => ({ ...current, effective_date: event.target.value }))} /></label>
                  <button className="primary-button" type="submit" disabled={saving}><Save size={15} /> Save policy</button>
                </form>}
                {!assessment?.policyAvailable && <p className="inventory-data-note">No active policy is currently configured.</p>}
              </div>

              <div className="panel inventory-subpanel">
                <div className="panel-heading"><div><h3>Stock allocations</h3><p>Available stock decreases when a reservation is active.</p></div><Package size={18} /></div>
                {canOperate && <form className="inventory-inline-form" onSubmit={submitAllocation}>
                  <input required placeholder="Allocation reference" value={allocationForm.allocationReference} onChange={(event) => setAllocationForm((current) => ({ ...current, allocationReference: event.target.value }))} />
                  <input required type="number" min="1" step="1" placeholder="Units" value={allocationForm.quantity} onChange={(event) => setAllocationForm((current) => ({ ...current, quantity: event.target.value }))} />
                  <button className="secondary-button" type="submit">Allocate</button>
                </form>}
                <ul className="inventory-compact-list">{allocations.filter((item) => showReleasedAllocations || item.status === 'ACTIVE').map((item) => <li key={item.id}>
                  <span>{item.allocation_reference} · {shown(item.quantity)} units{item.status !== 'ACTIVE' ? ` · ${item.status}` : ''}</span>
                  {canOperate && item.status === 'ACTIVE' && <button className="text-button" onClick={() => releaseAllocation(item.allocation_reference)}><RotateCcw size={14} /> Release</button>}
                </li>)}</ul>
                {allocations.some((item) => item.status !== 'ACTIVE') && (
                  <button type="button" className="text-button" onClick={() => setShowReleasedAllocations((value) => !value)}>
                    {showReleasedAllocations ? 'Hide released allocations' : 'Show released allocations'}
                  </button>
                )}
                {allocations.filter((item) => showReleasedAllocations || item.status === 'ACTIVE').length === 0 && <p className="inventory-muted">No active allocations.</p>}
              </div>

              <div className="panel inventory-subpanel inventory-procurement-panel">
                <div className="panel-heading"><div><h3>Purchase orders and receipts</h3><p>Only confirmed receipts add to physical stock.</p></div><Truck size={18} /></div>
                {canOperate && <form className="inventory-order-form" onSubmit={submitPurchaseOrder}>
                  <input required placeholder="Order number" value={purchaseForm.orderNumber} onChange={(event) => setPurchaseForm((current) => ({ ...current, orderNumber: event.target.value }))} />
                  <select required value={purchaseForm.supplierId} onChange={(event) => setPurchaseForm((current) => ({ ...current, supplierId: event.target.value }))}>
                    <option value="">Select active supplier</option>
                    {suppliers.filter((supplier) => supplier.status === 'ACTIVE').map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.supplier_name}</option>)}
                  </select>
                  <input required type="number" min="1" step="1" placeholder="Order quantity" value={purchaseForm.orderedQuantity} onChange={(event) => setPurchaseForm((current) => ({ ...current, orderedQuantity: event.target.value }))} />
                  <button className="secondary-button" type="submit">Create order</button>
                </form>}
                {orders.length === 0 ? <p className="inventory-muted">No purchase-order history for this warehouse item.</p> : orders.map((order) => <article className="inventory-order-card" key={order.id}>
                  <div className="inventory-order-header"><strong>{order.order_number}</strong><span className={`assessment-status ${order.status.toLowerCase().replaceAll('_', '-')}`}>{statusLabel(order.status)}</span></div>
                  <p>{order.supplier_name} · {order.warehouse || selectedItem.warehouse} · Expected {order.expected_delivery || 'date not set'}</p>
                  {order.lines.map((line) => {
                    const remaining = Number(line.ordered_quantity) - Number(line.received_quantity);
                    const key = `${order.id}-${line.id}`;
                    return <div className="inventory-order-line" key={line.id}>
                      <span>Ordered {shown(line.ordered_quantity)} · received {shown(line.received_quantity)} · remaining {shown(remaining)}</span>
                      {line.receipts.map((receipt) => <small key={receipt.id}>
                        {receipt.receipt_reference}: {shown(receipt.quantity)} units on {receipt.actual_receipt_date}
                        {receipt.cancelled_at
                          ? ` · CANCELLED${receipt.cancellation_reason ? ` (${receipt.cancellation_reason})` : ''}`
                          : canOperate && !isDemoDataMode() && <button className="text-button" onClick={() => cancelReceipt(order, receipt)}>Cancel receipt</button>}
                      </small>)}
                      {canOperate && remaining > 0 && <form className="inventory-inline-form" onSubmit={(event) => submitReceipt(event, order, line)}>
                        <input required placeholder="Receipt reference" value={receiptForms[key]?.reference || ''} onChange={(event) => setReceiptForms((current) => ({ ...current, [key]: { ...current[key], reference: event.target.value } }))} />
                        <input required type="number" min="1" max={remaining} step="1" placeholder="Received units" value={receiptForms[key]?.quantity || ''} onChange={(event) => setReceiptForms((current) => ({ ...current, [key]: { ...current[key], quantity: event.target.value } }))} />
                        <button className="secondary-button" type="submit">Record receipt</button>
                      </form>}
                    </div>;
                  })}
                </article>)}
              </div>
            </section>
          </div>
        )}
      </section>

      {showItemForm && <div className="resource-modal-overlay"><div className="resource-modal">
        <div className="resource-modal-header"><div><span>INVENTORY RECORD</span><h2>{editingId == null ? 'Add inventory' : 'Edit inventory'}</h2><p>Product and warehouse identity are required.</p></div><button className="modal-close" onClick={() => setShowItemForm(false)}><X size={18} /></button></div>
        <form onSubmit={saveItem}><div className="resource-form-grid">
          {[
            ['sku', 'SKU', 'text', true], ['productName', 'Product name', 'text', true], ['category', 'Category', 'text', false],
            ['quantity', 'On-hand quantity', 'number', true], ['unitPrice', 'Unit price', 'number', true], ['warehouse', 'Warehouse', 'text', true],
          ].filter(([name]) => canManageInventory && (editingId == null || name !== 'quantity')).map(([name, label, type, isRequired]) => <label className="resource-form-field" key={name}><span>{label}{isRequired ? ' *' : ''}</span><input required={isRequired} name={name} type={type} min={type === 'number' ? 0 : undefined} step={name === 'unitPrice' ? '0.01' : type === 'number' ? 1 : undefined} value={itemForm[name]} onChange={(event) => setItemForm((current) => ({ ...current, [name]: event.target.value }))} /></label>)}
        </div><div className="resource-modal-footer"><button type="button" className="secondary-button" onClick={() => setShowItemForm(false)}>Cancel</button><button type="submit" className="primary-button" disabled={saving}>{saving ? 'Saving…' : 'Save inventory'}</button></div></form>
      </div></div>}
    </div>
  );
}
