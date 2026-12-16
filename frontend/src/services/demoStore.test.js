import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';

import {
  createDemoRecord,
  deleteDemoRecord,
  getDemoRecords,
  resetDemoData,
  updateDemoRecord,
} from './demoStore.js';

const storedValues = new Map();

Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem(key) {
      return storedValues.get(key) ?? null;
    },
    setItem(key, value) {
      storedValues.set(key, String(value));
    },
  },
});

beforeEach(() => {
  storedValues.clear();
});

after(() => {
  delete globalThis.localStorage;
});

test('demo CRUD normalizes request fields to the backend record shape', () => {
  const created = createDemoRecord('inventory', {
    sku: 'SKU-NEW',
    productName: 'Demo part',
    unitPrice: 125.5,
    quantity: 3,
  });

  assert.equal(created.product_name, 'Demo part');
  assert.equal(created.unit_price, 125.5);
  assert.equal(created.id, 9);

  const updated = updateDemoRecord('inventory', created.id, {
    productName: 'Updated demo part',
  });

  assert.equal(updated.product_name, 'Updated demo part');
  assert.equal(Object.hasOwn(updated, 'productName'), false);

  deleteDemoRecord('inventory', created.id);
  assert.equal(
    getDemoRecords('inventory').some((record) => record.id === created.id),
    false
  );
});

test('demo reads return copies and reset restores the initial records', () => {
  const records = getDemoRecords('suppliers');
  records.pop();

  assert.equal(getDemoRecords('suppliers').length, 5);

  deleteDemoRecord('suppliers', 1);
  const reset = resetDemoData();
  reset.suppliers.pop();

  assert.equal(getDemoRecords('suppliers').length, 5);
});

test('corrupt local storage is restored to the initial demo data', () => {
  storedValues.set('supplychain-ai-demo-data', '{invalid');

  assert.equal(getDemoRecords('shipments').length, 5);
  assert.doesNotThrow(() =>
    JSON.parse(storedValues.get('supplychain-ai-demo-data'))
  );
});

test('missing demo resources and record IDs fail explicitly', () => {
  assert.throws(() => getDemoRecords('unknown'), /Unknown demo resource/);
  assert.throws(
    () => updateDemoRecord('inventory', 999, {}),
    /Record 999 was not found/
  );
});
