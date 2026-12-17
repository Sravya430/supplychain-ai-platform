import assert from 'node:assert/strict';
import { test } from 'node:test';

import { matchForecastToInventory } from './forecastMatching.js';
import { DEMO_INVENTORY } from '../data/demoData.js';

const forecast = {
  sku: 'SKU-2001',
  product_name: 'Widget A',
  warehouse: 'North Hub',
  data_origin: 'ACTUAL',
  forecast: [],
};

const inventory = {
  id: 7,
  sku: 'SKU-2001',
  product_name: 'Widget A',
  warehouse: 'North Hub',
};

test('matches exact SKU, product name and warehouse identities', () => {
  const result = matchForecastToInventory(forecast, [inventory]);
  assert.equal(result.status, 'MATCHED');
  assert.deepEqual(result.reasons, []);
  assert.equal(result.inventory.id, 7);
  assert.equal(result.recommendationEligible, false);
});

test('SKU-1001 with a different product name cannot falsely match', () => {
  const result = matchForecastToInventory({
    ...forecast,
    sku: 'SKU-1001',
    product_name: 'Wireless Barcode Scanner',
  }, [{
    ...inventory,
    sku: 'SKU-1001',
    product_name: 'Industrial Steel Bearings',
    warehouse: 'Mumbai Central',
  }]);
  assert.equal(result.status, 'CONFLICT');
  assert.ok(result.reasons.includes('PRODUCT_NAME_MISMATCH'));
  assert.equal(result.inventory, null);
});

test('the actual demo SKU-1001 record conflicts with the simulated forecast identity', () => {
  const result = matchForecastToInventory({
    sku: 'SKU-1001',
    product_name: 'Wireless Barcode Scanner',
    warehouse: 'Mumbai',
    data_origin: 'SIMULATED',
  }, DEMO_INVENTORY);
  assert.equal(result.status, 'CONFLICT');
  assert.ok(result.reasons.includes('PRODUCT_NAME_MISMATCH'));
  assert.ok(result.reasons.includes('WAREHOUSE_MISMATCH'));
  assert.ok(result.reasons.includes('SIMULATED_FORECAST'));
});

test('matching SKU and product at a different warehouse conflicts', () => {
  const result = matchForecastToInventory(
    { ...forecast, warehouse: 'South Hub' },
    [inventory],
  );
  assert.equal(result.status, 'CONFLICT');
  assert.ok(result.reasons.includes('WAREHOUSE_MISMATCH'));
});

test('missing SKU is unmatched', () => {
  const result = matchForecastToInventory({ ...forecast, sku: '' }, [inventory]);
  assert.equal(result.status, 'UNMATCHED');
  assert.ok(result.reasons.includes('SKU_NOT_FOUND'));
});

test('missing warehouse identity is an explicit conflict', () => {
  const result = matchForecastToInventory(
    { ...forecast, warehouse: null },
    [inventory],
  );
  assert.equal(result.status, 'CONFLICT');
  assert.ok(result.reasons.includes('MISSING_WAREHOUSE_IDENTITY'));
});

test('duplicate SKU records are rejected as ambiguous', () => {
  const result = matchForecastToInventory(forecast, [inventory, { ...inventory, id: 8 }]);
  assert.equal(result.status, 'CONFLICT');
  assert.ok(result.reasons.includes('AMBIGUOUS_INVENTORY_IDENTITY'));
});

test('simulated origin is retained and never eligible for recommendations', () => {
  const result = matchForecastToInventory(
    { ...forecast, data_origin: 'SIMULATED', generated_at: null },
    [inventory],
  );
  assert.equal(result.status, 'MATCHED');
  assert.ok(result.reasons.includes('SIMULATED_FORECAST'));
  assert.equal(result.forecast.generatedAt, null);
  assert.equal(result.recommendationEligible, false);
});

test('missing origin and forecast metadata remain unavailable', () => {
  const result = matchForecastToInventory(
    { sku: forecast.sku, product_name: forecast.product_name, warehouse: forecast.warehouse },
    [inventory],
  );
  assert.ok(result.reasons.includes('FORECAST_ORIGIN_UNAVAILABLE'));
  assert.equal(result.forecast.generatedAt, null);
  assert.equal(result.forecast.horizonDays, null);
  assert.equal(result.forecast.model, null);
});

test('identity comparison tolerates capitalization and repeated whitespace only', () => {
  const result = matchForecastToInventory(
    { ...forecast, product_name: ' widget   a ', warehouse: 'north hub' },
    [inventory],
  );
  assert.equal(result.status, 'MATCHED');
});
