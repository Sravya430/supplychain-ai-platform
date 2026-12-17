import {
  DEMO_INVENTORY,
  DEMO_SHIPMENTS,
  DEMO_SUPPLIERS,
  DEMO_REPLENISHMENT_POLICIES,
  DEMO_ALLOCATIONS,
  DEMO_PURCHASE_ORDERS,
  DEMO_ASSESSMENT_REVIEWS,
} from '../data/demoData.js';

const STORAGE_KEY = 'supplychain-ai-demo-data';

const INITIAL_DATA = {
  inventory: DEMO_INVENTORY,
  shipments: DEMO_SHIPMENTS,
  suppliers: DEMO_SUPPLIERS,
  policies: DEMO_REPLENISHMENT_POLICIES,
  allocations: DEMO_ALLOCATIONS,
  purchaseOrders: DEMO_PURCHASE_ORDERS,
  assessmentReviews: DEMO_ASSESSMENT_REVIEWS,
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function getStorage() {
  try {
    if (!globalThis.localStorage) {
      throw new Error('Browser storage is unavailable.');
    }

    return globalThis.localStorage;
  } catch (error) {
    throw new Error(
      'Demo mode requires browser localStorage to be available.',
      { cause: error }
    );
  }
}

function saveData(data) {
  try {
    getStorage().setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (error) {
    throw new Error('Unable to save demo data to browser storage.', {
      cause: error,
    });
  }
}

function normalizePayload(payload) {
  return Object.fromEntries(
    Object.entries(payload).map(([key, value]) => [
      key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`),
      value,
    ])
  );
}

function readData() {
  const storage = getStorage();
  let stored;

  try {
    stored = storage.getItem(STORAGE_KEY);
  } catch (error) {
    throw new Error('Unable to read demo data from browser storage.', {
      cause: error,
    });
  }

  if (!stored) {
    const initial = clone(INITIAL_DATA);
    saveData(initial);
    return initial;
  }

  let parsed;
  try {
    parsed = JSON.parse(stored);
  } catch (error) {
    if (!(error instanceof SyntaxError)) {
      throw error;
    }

    const initial = clone(INITIAL_DATA);
    saveData(initial);
    return initial;
  }

  return normalizeStoredData(parsed);
}

function normalizeStoredData(parsed) {
  const storedData =
    parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed
      : {};

  const data = {
    inventory: Array.isArray(storedData.inventory)
      ? storedData.inventory
      : clone(DEMO_INVENTORY),
    shipments: Array.isArray(storedData.shipments)
      ? storedData.shipments
      : clone(DEMO_SHIPMENTS),
    suppliers: Array.isArray(storedData.suppliers)
      ? storedData.suppliers
      : clone(DEMO_SUPPLIERS),
    policies: Array.isArray(storedData.policies)
      ? storedData.policies
      : clone(DEMO_REPLENISHMENT_POLICIES),
    allocations: Array.isArray(storedData.allocations)
      ? storedData.allocations
      : clone(DEMO_ALLOCATIONS),
    purchaseOrders: Array.isArray(storedData.purchaseOrders)
      ? storedData.purchaseOrders
      : clone(DEMO_PURCHASE_ORDERS),
    assessmentReviews: Array.isArray(storedData.assessmentReviews)
      ? storedData.assessmentReviews
      : clone(DEMO_ASSESSMENT_REVIEWS),
  };

  if (JSON.stringify(data) !== JSON.stringify(storedData)) {
    saveData(data);
  }

  return data;
}

function getNextId(records) {
  return records.reduce(
    (maximum, record) => Math.max(maximum, Number(record.id) || 0),
    0
  ) + 1;
}

export function getDemoRecords(resource) {
  const data = readData();

  if (!Object.hasOwn(data, resource)) {
    throw new Error(`Unknown demo resource: ${resource}`);
  }

  return clone(data[resource]);
}

export function createDemoRecord(resource, payload) {
  const data = readData();
  const records = data[resource];

  if (!Array.isArray(records)) {
    throw new Error(`Unknown demo resource: ${resource}`);
  }

  const record = {
    ...normalizePayload(payload),
    id: getNextId(records),
  };

  data[resource] = [...records, record];
  saveData(data);

  return clone(record);
}

export function updateDemoRecord(resource, id, payload) {
  const data = readData();
  const records = data[resource];

  if (!Array.isArray(records)) {
    throw new Error(`Unknown demo resource: ${resource}`);
  }

  const exists = records.some(
    (record) => Number(record.id) === Number(id)
  );

  if (!exists) {
    throw new Error(`Record ${id} was not found.`);
  }

  data[resource] = records.map((record) =>
    Number(record.id) === Number(id)
      ? { ...record, ...normalizePayload(payload), id: record.id }
      : record
  );

  saveData(data);

  return clone(
    data[resource].find(
      (record) => Number(record.id) === Number(id)
    )
  );
}

export function deleteDemoRecord(resource, id) {
  const data = readData();
  const records = data[resource];

  if (!Array.isArray(records)) {
    throw new Error(`Unknown demo resource: ${resource}`);
  }

  const nextRecords = records.filter(
    (record) => Number(record.id) !== Number(id)
  );

  if (nextRecords.length === records.length) {
    throw new Error(`Record ${id} was not found.`);
  }

  if (resource === 'inventory') {
    const hasPurchaseOrderHistory = data.purchaseOrders.some((order) =>
      order.lines.some((line) => Number(line.inventory_id) === Number(id))
    );
    if (hasPurchaseOrderHistory) {
      throw new Error('Inventory item has purchase order history and cannot be deleted.');
    }
    data.allocations = data.allocations.filter((item) => Number(item.inventory_id) !== Number(id));
    data.policies = data.policies.filter((item) => Number(item.inventory_id) !== Number(id));
    data.assessmentReviews = data.assessmentReviews.filter((item) => Number(item.inventory_id) !== Number(id));
  }

  data[resource] = nextRecords;
  saveData(data);

  return null;
}

export function resetDemoData() {
  const initial = clone(INITIAL_DATA);
  saveData(initial);
  return initial;
}

export function getDemoDataStatus() {
  return {
    mode: 'DEMO',
    storage: 'LOCAL_STORAGE',
    persisted: true,
  };
}

function nextId(records) {
  return records.reduce((maximum, record) => Math.max(maximum, Number(record.id) || 0), 0) + 1;
}

export function getDemoStockAccounting(inventoryId) {
  const data = readData();
  const inventory = data.inventory.find((item) => Number(item.id) === Number(inventoryId));
  if (!inventory) throw new Error('Inventory item was not found.');
  const allocated = data.allocations
    .filter((allocation) => Number(allocation.inventory_id) === Number(inventoryId) && allocation.status === 'ACTIVE')
    .reduce((sum, allocation) => sum + Number(allocation.quantity), 0);
  const confirmedIncoming = data.purchaseOrders
    .filter((order) => ['ORDERED', 'PARTIALLY_RECEIVED'].includes(order.status))
    .flatMap((order) => order.lines)
    .filter((line) => Number(line.inventory_id) === Number(inventoryId))
    .reduce((sum, line) => sum + Number(line.ordered_quantity - line.received_quantity), 0);
  return {
    inventoryId: inventory.id,
    onHand: Number(inventory.quantity),
    allocated,
    availableStock: Number(inventory.quantity) - allocated,
    confirmedIncoming,
    inventoryPosition: Number(inventory.quantity) - allocated + confirmedIncoming,
  };
}

export function getDemoPolicy(inventoryId) {
  const policy = readData().policies
    .filter((item) => Number(item.inventory_id) === Number(inventoryId)
      && item.status === 'ACTIVE'
      && item.effective_date <= new Date().toISOString().slice(0, 10))
    .sort((left, right) => right.effective_date.localeCompare(left.effective_date))[0];
  return policy ? clone(policy) : null;
}

export function saveDemoPolicy(inventoryId, payload) {
  const data = readData();
  const normalized = normalizePayload(payload);
  const existing = data.policies.find((item) => Number(item.inventory_id) === Number(inventoryId)
    && item.effective_date === normalized.effective_date);
  const safety = normalized.safety_stock;
  const target = normalized.target_stock;
  const maximum = normalized.maximum_stock_level;
  if (!normalized.effective_date || !['ACTIVE', 'INACTIVE'].includes(normalized.status)) {
    throw new Error('Policy status and effective date are required.');
  }
  if ([safety, target, maximum, normalized.supplier_lead_time_days]
    .some((value) => value != null && (!Number.isInteger(value) || value < 0))
    || [normalized.minimum_order_quantity, normalized.pack_size]
      .some((value) => value != null && (!Number.isInteger(value) || value <= 0))) {
    throw new Error('Policy quantities and lead time are invalid.');
  }
  if (safety != null && target != null && target < safety) {
    throw new Error('Target stock cannot be below safety stock.');
  }
  if (maximum != null && ((safety != null && maximum < safety)
    || (target != null && maximum < target))) {
    throw new Error('Maximum stock cannot be below safety stock or target stock.');
  }
  if (maximum != null && normalized.minimum_order_quantity != null) {
    const minimumOrder = normalized.pack_size
      ? Math.ceil(normalized.minimum_order_quantity / normalized.pack_size) * normalized.pack_size
      : normalized.minimum_order_quantity;
    if (minimumOrder > maximum) {
      throw new Error('MOQ/pack requirements cannot exceed maximum stock.');
    }
  }
  const policy = { ...normalized, id: existing?.id ?? nextId(data.policies), inventory_id: Number(inventoryId) };
  data.policies = existing
    ? data.policies.map((item) => item.id === existing.id ? policy : item)
    : [...data.policies, policy];
  saveData(data);
  return clone(policy);
}

export function createDemoAllocation(inventoryId, allocationReference, quantity) {
  const data = readData();
  const stock = getDemoStockAccounting(inventoryId);
  if (!allocationReference?.trim() || !Number.isInteger(quantity) || quantity <= 0) {
    throw new Error('Allocation reference and positive quantity are required.');
  }
  if (data.allocations.some((item) => item.allocation_reference === allocationReference.trim())) {
    throw new Error('Allocation reference has already been used.');
  }
  if (quantity > stock.availableStock) throw new Error('Allocation exceeds available stock.');
  const allocation = {
    id: nextId(data.allocations), inventory_id: Number(inventoryId),
    allocation_reference: allocationReference.trim(), quantity, status: 'ACTIVE',
  };
  data.allocations = [...data.allocations, allocation];
  saveData(data);
  return clone(allocation);
}

export function releaseDemoAllocation(inventoryId, reference) {
  const data = readData();
  const allocation = data.allocations.find((item) => Number(item.inventory_id) === Number(inventoryId)
    && item.allocation_reference === reference && item.status === 'ACTIVE');
  if (!allocation) throw new Error('Active allocation was not found.');
  data.allocations = data.allocations.map((item) => item.id === allocation.id
    ? { ...item, status: 'RELEASED' } : item);
  saveData(data);
  return { status: 'RELEASED', allocationReference: reference };
}

export function getDemoPurchaseOrders(inventoryId) {
  return readData().purchaseOrders
    .filter((order) => inventoryId == null
      || order.lines.some((line) => Number(line.inventory_id) === Number(inventoryId)))
    .map(clone);
}

export function getDemoAllocations(inventoryId) {
  return readData().allocations
    .filter((item) => Number(item.inventory_id) === Number(inventoryId))
    .map(clone);
}

export function createDemoPurchaseOrder({ orderNumber, supplierId, inventoryId, orderedQuantity, expectedDelivery }) {
  const data = readData();
  const item = data.inventory.find((record) => Number(record.id) === Number(inventoryId));
  const supplier = data.suppliers.find((record) => Number(record.id) === Number(supplierId));
  if (!item || !supplier || supplier.status !== 'ACTIVE') {
    throw new Error('Select an active supplier and existing inventory item.');
  }
  if (!orderNumber?.trim() || data.purchaseOrders.some((order) => order.order_number === orderNumber.trim())) {
    throw new Error('A unique purchase order number is required.');
  }
  if (!Number.isInteger(orderedQuantity) || orderedQuantity <= 0) {
    throw new Error('Ordered quantity must be a positive whole number.');
  }
  const order = {
    id: nextId(data.purchaseOrders), order_number: orderNumber.trim(), supplier_id: supplier.id,
    warehouse: item.warehouse, expected_delivery: expectedDelivery || null, status: 'ORDERED',
    created_at: new Date().toISOString().slice(0, 10),
    lines: [{ id: 1, inventory_id: item.id, ordered_quantity: orderedQuantity, received_quantity: 0 }],
    receipts: [],
  };
  data.purchaseOrders = [...data.purchaseOrders, order];
  saveData(data);
  return clone(order);
}

export function receiveDemoGoods(orderId, lineId, { receiptReference, quantity, actualReceiptDate }) {
  const data = readData();
  const order = data.purchaseOrders.find((item) => Number(item.id) === Number(orderId));
  const line = order?.lines.find((item) => Number(item.id) === Number(lineId));
  if (!order || !line || order.status === 'CANCELLED') throw new Error('Active purchase order line was not found.');
  if (!receiptReference?.trim() || data.purchaseOrders.some((item) => item.receipts
    .some((receipt) => receipt.receipt_reference === receiptReference.trim()))) {
    throw new Error('A unique receipt reference is required.');
  }
  if (!Number.isInteger(quantity) || quantity <= 0
    || quantity > line.ordered_quantity - line.received_quantity) {
    throw new Error('Receipt quantity must be positive and cannot exceed the remaining order.');
  }
  const inventory = data.inventory.find((item) => Number(item.id) === Number(line.inventory_id));
  if (!inventory) throw new Error('Receipt inventory item no longer exists.');
  inventory.quantity += quantity;
  line.received_quantity += quantity;
  order.receipts = [...order.receipts, {
    receipt_reference: receiptReference.trim(), purchase_order_line_id: line.id,
    quantity, actual_receipt_date: actualReceiptDate || new Date().toISOString().slice(0, 10),
  }];
  order.status = order.lines.every((item) => item.received_quantity === item.ordered_quantity)
    ? 'RECEIVED' : 'PARTIALLY_RECEIVED';
  saveData(data);
  return clone(order);
}

export function saveDemoAssessmentReview(inventoryId, assessmentKey, decision, note) {
  const data = readData();
  if (!['ACCEPTED', 'DEFERRED', 'DISMISSED'].includes(decision)) {
    throw new Error('Choose accept, defer, or dismiss.');
  }
  const existing = data.assessmentReviews.find((item) => Number(item.inventory_id) === Number(inventoryId)
    && item.assessment_key === assessmentKey);
  const review = {
    id: existing?.id ?? nextId(data.assessmentReviews), inventory_id: Number(inventoryId),
    assessment_key: assessmentKey, decision, note: note || null,
  };
  data.assessmentReviews = existing
    ? data.assessmentReviews.map((item) => item.id === existing.id ? review : item)
    : [...data.assessmentReviews, review];
  saveData(data);
  return clone(review);
}
