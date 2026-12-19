import {
  getDemoRecords,
  createDemoRecord,
  updateDemoRecord,
  deleteDemoRecord,
  getDemoDataStatus,
  resetDemoData,
  getDemoStockAccounting,
  getDemoPolicy,
  saveDemoPolicy,
  createDemoAllocation,
  releaseDemoAllocation,
  getDemoPurchaseOrders,
  getDemoAllocations,
  createDemoPurchaseOrder,
  receiveDemoGoods,
  saveDemoAssessmentReview,
} from './demoStore';
import { getDemoInventoryAssessment, getDemoInventoryAssessments } from './demoAssessment';

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:8081/api';

// Demo mode stores clearly labeled simulated records in browser localStorage.
// Authentication and forecast requests still pass through the Spring Boot BFF.
// Set VITE_DATA_MODE=LIVE to back inventory, shipments, and suppliers with PostgreSQL.
const DATA_MODE = (
  import.meta.env.VITE_DATA_MODE || 'DEMO'
).toUpperCase();

if (!['DEMO', 'LIVE'].includes(DATA_MODE)) {
  throw new Error(
    `Unsupported VITE_DATA_MODE "${DATA_MODE}". Use DEMO or LIVE.`
  );
}

const isDemoMode = DATA_MODE === 'DEMO';

let csrfToken;

async function loadCsrfToken() {
  const response = await fetch(`${API_BASE_URL}/auth/csrf`, { credentials: 'include' });
  if (!response.ok) throw new Error('Unable to establish a secure session request.');
  const result = await response.json();
  csrfToken = result.token;
  return result.token;
}

export class ApiRequestError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
  }
}

async function apiRequest(endpoint, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const headers = {
    'Content-Type': 'application/json',
    ...options.headers,
  };
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    headers['X-XSRF-TOKEN'] = csrfToken || await loadCsrfToken();
  }
  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    method,
    credentials: 'include',
    headers,
  });

  if (!response.ok) {
    if (response.status === 401) {
      csrfToken = undefined;
      window.dispatchEvent(new Event('nitisara:unauthorized'));
    }
    let message = await response.text();
    try {
      const errorData = JSON.parse(message);
      message = errorData.detail || errorData.message || message;
      if (typeof message === 'string') {
        try {
          const nestedError = JSON.parse(message);
          message = nestedError.detail || message;
        } catch {
          // Keep a plain Spring error detail as-is.
        }
      }
    } catch {
      // Keep plain text error responses readable.
    }
    throw new ApiRequestError(message || `Request failed: ${response.status}`, response.status);
  }

  if (response.status === 204) return null;

  return response.json();
}

function createResourceApi(resource) {
  return {
    getAll: () =>
      isDemoMode
        ? Promise.resolve(getDemoRecords(resource))
        : apiRequest(`/${resource}`),

    getById: (id) =>
      isDemoMode
        ? Promise.resolve(
            getDemoRecords(resource).find(
              (record) => Number(record.id) === Number(id)
            ) || null
          )
        : apiRequest(`/${resource}/${id}`),

    create: (data) =>
      isDemoMode
        ? Promise.resolve(createDemoRecord(resource, data))
        : apiRequest(`/${resource}`, {
            method: 'POST',
            body: JSON.stringify(data),
          }),

    update: (id, data) =>
      isDemoMode
        ? Promise.resolve(updateDemoRecord(resource, id, data))
        : apiRequest(`/${resource}/${id}`, {
            method: 'PUT',
            body: JSON.stringify(data),
          }),

    remove: (id) =>
      isDemoMode
        ? Promise.resolve(deleteDemoRecord(resource, id))
        : apiRequest(`/${resource}/${id}`, {
            method: 'DELETE',
          }),
  };
}

const inventoryApi = createResourceApi('inventory');
const shipmentsApi = createResourceApi('shipments');
const suppliersApi = createResourceApi('suppliers');

// Inventory
export const getInventory = inventoryApi.getAll;
export const getInventoryById = inventoryApi.getById;
export const addInventory = inventoryApi.create;
export const updateInventory = inventoryApi.update;
export const deleteInventory = inventoryApi.remove;

export const getInventoryStock = (id) => isDemoMode
  ? Promise.resolve(getDemoStockAccounting(id))
  : apiRequest(`/inventory/${id}/stock`);

export const adjustInventoryStock = (id, adjustment) => isDemoMode
  ? Promise.reject(new ApiRequestError('Manual stock adjustments are available in LIVE mode only.', 400))
  : apiRequest(`/inventory/${id}/adjustments`, {
      method: 'POST', body: JSON.stringify(adjustment),
    });

export const getInventoryMovements = (id) => isDemoMode
  ? Promise.resolve([])
  : apiRequest(`/inventory/${id}/movements`);

export const getInventoryPolicy = (id) => isDemoMode
  ? Promise.resolve({ inventoryId: Number(id), policyAvailable: Boolean(getDemoPolicy(id)), policy: getDemoPolicy(id) })
  : apiRequest(`/inventory/${id}/policy`);

export const saveInventoryPolicy = (id, policy) => isDemoMode
  ? Promise.resolve(saveDemoPolicy(id, policy))
  : apiRequest(`/inventory/${id}/policy`, { method: 'PUT', body: JSON.stringify(policy) });

export const getInventoryAssessment = (id) => isDemoMode
  ? Promise.resolve(getDemoInventoryAssessment(id))
  : apiRequest(`/inventory/${id}/assessment`);

export const getInventoryAssessments = () => isDemoMode
  ? Promise.resolve(getDemoInventoryAssessments())
  : apiRequest('/inventory/assessments');

export const allocateInventory = (id, allocationReference, quantity) => isDemoMode
  ? Promise.resolve(createDemoAllocation(id, allocationReference, quantity))
  : apiRequest(`/inventory/${id}/allocations`, {
      method: 'POST', body: JSON.stringify({ allocationReference, quantity }),
    });

export const getInventoryAllocations = (id) => isDemoMode
  ? Promise.resolve(getDemoAllocations(id))
  : apiRequest(`/inventory/${id}/allocations`);

export const releaseInventoryAllocation = (id, reference) => isDemoMode
  ? Promise.resolve(releaseDemoAllocation(id, reference))
  : apiRequest(`/inventory/${id}/allocations/${encodeURIComponent(reference)}`, { method: 'DELETE' });

export const getInventoryPurchaseOrders = (id) => isDemoMode
  ? Promise.resolve(getDemoPurchaseOrders(id))
  : apiRequest(`/inventory/${id}/purchase-orders`);

export const createInventoryPurchaseOrder = (order) => isDemoMode
  ? Promise.resolve(createDemoPurchaseOrder(order))
  : apiRequest('/inventory/purchase-orders', {
      method: 'POST', body: JSON.stringify({
        orderNumber: order.orderNumber,
        supplierId: order.supplierId,
        warehouseId: order.warehouseId,
        expectedDelivery: order.expectedDelivery || null,
        lines: [{ inventoryId: order.inventoryId, orderedQuantity: order.orderedQuantity }],
      }),
    });

export const receiveInventoryGoods = (orderId, lineId, receipt) => isDemoMode
  ? Promise.resolve(receiveDemoGoods(orderId, lineId, receipt))
  : apiRequest(`/inventory/purchase-orders/${orderId}/receipts`, {
      method: 'POST', body: JSON.stringify({
        purchaseOrderLineId: lineId,
        receiptReference: receipt.receiptReference,
        quantity: receipt.quantity,
        actualReceiptDate: receipt.actualReceiptDate || null,
      }),
    });

export const cancelInventoryReceipt = (orderId, receiptId, reason) => isDemoMode
  ? Promise.reject(new ApiRequestError('Receipt cancellation is available in LIVE mode only.', 400))
  : apiRequest(
      `/inventory/purchase-orders/${orderId}/receipts/${receiptId}`,
      { method: 'DELETE', body: JSON.stringify({ reason }) }
    );

export const reviewInventoryAssessment = (id, assessmentKey, decision, note) => isDemoMode
  ? Promise.resolve(saveDemoAssessmentReview(id, assessmentKey, decision, note))
  : apiRequest(`/inventory/${id}/assessment/review`, {
      method: 'POST', body: JSON.stringify({ assessmentKey, decision, note }),
    });

// Shipments
export const getShipments = shipmentsApi.getAll;
export const getShipmentById = shipmentsApi.getById;
export const addShipment = shipmentsApi.create;
export const updateShipment = shipmentsApi.update;
export const deleteShipment = shipmentsApi.remove;

// Suppliers
export const getSuppliers = suppliersApi.getAll;
export const getSupplierById = suppliersApi.getById;
export const addSupplier = suppliersApi.create;
export const updateSupplier = suppliersApi.update;
export const deleteSupplier = suppliersApi.remove;

// Mode information
export const getDataMode = () =>
  isDemoMode
    ? getDemoDataStatus()
    : { mode: 'LIVE', storage: 'SPRING_BOOT_API', persisted: true };

export const isDemoDataMode = () => isDemoMode;

export const restoreDemoData = () => {
  if (!isDemoMode) {
    throw new Error('Demo data can only be reset while DEMO mode is active.');
  }

  return resetDemoData();
};

// System
export const getSystemHealth = () => apiRequest('/health');
export const getApplicationUsers = () => apiRequest('/admin/users');
export const createApplicationUser = (user) => apiRequest('/admin/users', {
  method: 'POST', body: JSON.stringify(user),
});
export const updateApplicationUserRoles = (id, roles) => apiRequest(`/admin/users/${id}/roles`, {
  method: 'PUT', body: JSON.stringify({ roles }),
});
export const setApplicationUserEnabled = (id, enabled) => apiRequest(`/admin/users/${id}/enabled`, {
  method: 'PUT', body: JSON.stringify({ enabled }),
});
export const getDatabaseHealth = () => apiRequest('/health/database');
export const getSystemStatus = () => apiRequest('/status');
export const getAiServiceHealth = () => apiRequest('/ai/health');
export const getAiDatabaseHealth = () => apiRequest('/ai/database');
export const getAiReadiness = () => apiRequest('/ai/readiness');

// Both LIVE and DEMO forecasts are proxied through the authenticated Spring Boot BFF.
// DEMO requests simulated provenance explicitly; LIVE requests actual provenance only.
export const getDemandForecast = () =>
  isDemoMode
    ? apiRequest('/forecast/demo/demand')
    : apiRequest('/forecast/demand');

export const getAuthConfig = () => apiRequest('/auth/config');
export const getAuthSession = () => apiRequest('/auth/session');
export const startLogin = () => {
  const backendRoot = API_BASE_URL.replace(/\/api\/?$/, '');
  window.location.assign(`${backendRoot}/oauth2/authorization/keycloak`);
};
export const logout = async () => {
  const token = await loadCsrfToken();
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = `${API_BASE_URL}/auth/logout`;
  const input = document.createElement('input');
  input.type = 'hidden';
  input.name = '_csrf';
  input.value = token;
  form.append(input);
  document.body.append(form);
  form.submit();
  csrfToken = undefined;
};
