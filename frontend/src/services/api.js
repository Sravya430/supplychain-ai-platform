
const API_BASE_URL = 'http://localhost:8081/api';
const AI_API_BASE_URL =
  import.meta.env.VITE_AI_API_BASE_URL || 'http://localhost:8000';

// Shared request handler for the Spring Boot backend.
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

// Request handler for the FastAPI AI service.
async function aiApiRequest(endpoint) {
  const response = await fetch(`${AI_API_BASE_URL}${endpoint}`);

  if (!response.ok) {
    let message = `AI service request failed (${response.status})`;

    try {
      const errorData = await response.json();
      message = errorData.detail || message;
    } catch {
      // Keep the default message if the response is not JSON.
    }

    throw new Error(message);
  }

  return response.json();
}

function createResourceApi(resource) {
  return {
    getAll: () => apiRequest(`/${resource}`),
    getById: (id) => apiRequest(`/${resource}/${id}`),

    create: (data) =>
      apiRequest(`/${resource}`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),

    update: (id, data) =>
      apiRequest(`/${resource}/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      }),

    remove: (id) =>
      apiRequest(`/${resource}/${id}`, {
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
export const deleteSupplier = suppliersApi.delete;

// System
export const getSystemHealth = () => apiRequest('/health');
export const getSystemStatus = () => apiRequest('/status');

// AI and forecasting
export const getDemandForecast = () =>
  aiApiRequest('/api/forecast/demand');
