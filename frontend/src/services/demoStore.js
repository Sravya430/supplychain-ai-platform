import {
  DEMO_INVENTORY,
  DEMO_SHIPMENTS,
  DEMO_SUPPLIERS,
} from '../data/demoData.js';

const STORAGE_KEY = 'supplychain-ai-demo-data';

const INITIAL_DATA = {
  inventory: DEMO_INVENTORY,
  shipments: DEMO_SHIPMENTS,
  suppliers: DEMO_SUPPLIERS,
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