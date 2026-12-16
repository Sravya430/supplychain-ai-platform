import {
  getDemoRecords,
  createDemoRecord,
  updateDemoRecord,
  deleteDemoRecord,
  getDemoDataStatus,
  resetDemoData,
} from './demoStore';

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:8081/api';

const AI_API_BASE_URL =
  import.meta.env.VITE_AI_API_BASE_URL || 'http://localhost:8000';

// Demo mode is the default for the office laptop.
// Change VITE_DATA_MODE to LIVE when a backend is available.
const DATA_MODE = (
  import.meta.env.VITE_DATA_MODE || 'DEMO'
).toUpperCase();

if (!['DEMO', 'LIVE'].includes(DATA_MODE)) {
  throw new Error(
    `Unsupported VITE_DATA_MODE "${DATA_MODE}". Use DEMO or LIVE.`
  );
}

const isDemoMode = DATA_MODE === 'DEMO';

async function apiRequest(endpoint, options = {}) {
  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });

  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || `Request failed: ${response.status}`);
  }

  if (response.status === 204) return null;

  return response.json();
}

async function aiApiRequest(endpoint) {
  const response = await fetch(`${AI_API_BASE_URL}${endpoint}`);

  if (!response.ok) {
    let message = `AI service request failed (${response.status})`;

    try {
      const errorData = await response.json();
      message = errorData.detail || message;
    } catch {
      // Keep the default error message.
    }

    throw new Error(message);
  }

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
export const getSystemStatus = () => apiRequest('/status');
export const getAiServiceHealth = () => aiApiRequest('/api/health/');

// AI and forecasting remain independent of the demo data provider.
export const getDemandForecast = () =>
  aiApiRequest('/api/forecast/demand');