import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import {
  createDemoAllocation,
  getDemoRecords,
  receiveDemoGoods,
  resetDemoData,
} from './demoStore.js';
import { getDemoInventoryAssessment } from './demoAssessment.js';

afterEach(() => resetDemoData());

test('demo inventory assessment produces a reproducible simulated recommendation', () => {
  const assessment = getDemoInventoryAssessment(4);

  assert.equal(assessment.dataOrigin, 'SIMULATED');
  assert.equal(assessment.status, 'REORDER_RECOMMENDED');
  assert.equal(assessment.stock.onHand, 24);
  assert.equal(assessment.stock.allocated, 2);
  assert.equal(assessment.stock.availableStock, 22);
  assert.equal(assessment.stock.inventoryPosition, 22);
  assert.equal(assessment.stock.leadTimeDemand, 0);
  assert.equal(assessment.stock.reorderPoint, 26);
  assert.equal(assessment.stock.baseReorderQuantity, 58);
  assert.equal(assessment.stock.suggestedReorderQuantity, 60);
  assert.equal(assessment.forecast.dataOrigin, 'NOT_REQUIRED');
});

test('demo incoming includes only unreceived PO quantities and receipts increase physical stock once', () => {
  let stock = getDemoInventoryAssessment(8).stock;
  assert.equal(stock.onHand, 16);
  assert.equal(stock.confirmedIncoming, 30);
  assert.equal(stock.inventoryPosition, 46);

  receiveDemoGoods(1, 1, {
    receiptReference: 'DEMO-RCPT-1', quantity: 10, actualReceiptDate: '2026-12-17',
  });
  stock = getDemoInventoryAssessment(8).stock;
  assert.equal(stock.onHand, 26);
  assert.equal(stock.confirmedIncoming, 20);
  assert.equal(stock.inventoryPosition, 46);

  assert.throws(() => receiveDemoGoods(1, 1, {
    receiptReference: 'DEMO-RCPT-1', quantity: 1,
  }), /unique receipt reference/);
  assert.equal(getDemoRecords('purchaseOrders')[0].lines[0].received_quantity, 10);
});

test('demo allocations enforce available stock and change inventory position transparently', () => {
  assert.throws(() => createDemoAllocation(4, 'DEMO-OVER', 23), /exceeds available stock/);
  createDemoAllocation(4, 'DEMO-ALLOC-EXTRA', 3);
  const stock = getDemoInventoryAssessment(4).stock;
  assert.equal(stock.availableStock, 19);
  assert.equal(stock.inventoryPosition, 19);
});

test('demo policies and reviews remain browser-local data', () => {
  const assessment = getDemoInventoryAssessment(4);
  const reviews = getDemoRecords('assessmentReviews');
  reviews.push({ inventory_id: 4, assessment_key: assessment.assessmentKey, decision: 'DEFERRED' });
  assert.equal(getDemoRecords('assessmentReviews').length, 0);
  assert.equal(assessment.review.decision, 'PENDING');
});
