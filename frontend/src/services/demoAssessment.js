import {
  getDemoRecords,
  getDemoStockAccounting,
} from './demoStore.js';

const today = () => new Date().toISOString().slice(0, 10);

function assessmentSignature(identity, stock, policy, forecast) {
  return JSON.stringify([identity, stock, policy, forecast]);
}

export function getDemoInventoryAssessment(inventoryId) {
  const inventory = getDemoRecords('inventory')
    .find((item) => Number(item.id) === Number(inventoryId));
  if (!inventory) throw new Error('Inventory item was not found.');

  const stockBase = getDemoStockAccounting(inventoryId);
  const policies = getDemoRecords('policies')
    .filter((policy) => Number(policy.inventory_id) === Number(inventoryId)
      && policy.status === 'ACTIVE' && policy.effective_date <= today())
    .sort((a, b) => b.effective_date.localeCompare(a.effective_date));
  const policy = policies[0] || null;
  const stock = {
    onHand: stockBase.onHand,
    allocated: stockBase.allocated,
    availableStock: stockBase.availableStock,
    confirmedIncoming: stockBase.confirmedIncoming,
    inventoryPosition: stockBase.inventoryPosition,
    leadTimeDemand: null,
    reorderPoint: null,
    reorderPointAvailable: false,
    baseReorderQuantity: null,
    suggestedReorderQuantity: null,
  };
  const missingData = [];
  const warnings = [];
  const reasons = [];
  const steps = {
    availableStock: 'On-hand stock - allocated stock',
    inventoryPosition: 'On-hand stock - allocated stock + confirmed incoming stock',
  };
  if (!policy) {
    missingData.push('active replenishment policy');
    reasons.push('No active replenishment policy is configured.');
  }
  for (const [key, label] of [
    ['safety_stock', 'safety stock'],
    ['target_stock', 'target stock'],
    ['supplier_lead_time_days', 'supplier lead time'],
  ]) {
    if (policy?.[key] == null) missingData.push(label);
  }
  if (policy?.minimum_order_quantity == null) {
    warnings.push('Minimum order quantity is not configured; no MOQ constraint was applied.');
  }
  if (policy?.pack_size == null) {
    warnings.push('Pack size is not configured; no pack rounding was applied.');
  }
  if (policy?.maximum_stock_level == null) {
    warnings.push('Maximum stock is not configured; no maximum-stock cap was applied.');
  }

  const leadDays = policy?.supplier_lead_time_days;
  let reorderPoint = null;
  let status;
  let policyConflict = false;
  const policyConflicts = [];
  if (policy?.safety_stock != null && policy?.target_stock != null
      && policy.target_stock < policy.safety_stock) {
    policyConflicts.push('Target stock is below safety stock.');
  }
  if (policy?.maximum_stock_level != null
      && ((policy.safety_stock != null && policy.maximum_stock_level < policy.safety_stock)
        || (policy.target_stock != null && policy.maximum_stock_level < policy.target_stock))) {
    policyConflicts.push('Maximum stock is below safety stock or target stock.');
  }
  if (policy?.maximum_stock_level != null && policy.minimum_order_quantity != null) {
    const minOrder = policy.pack_size
      ? Math.ceil(policy.minimum_order_quantity / policy.pack_size) * policy.pack_size
      : policy.minimum_order_quantity;
    if (minOrder > policy.maximum_stock_level) {
      policyConflicts.push('MOQ/pack requirements exceed maximum stock at zero inventory position.');
    }
  }
  if (policy?.safety_stock != null && Number.isInteger(leadDays) && leadDays >= 0) {
    if (leadDays === 0) {
      stock.leadTimeDemand = 0;
      reorderPoint = policy.safety_stock;
      stock.reorderPoint = reorderPoint;
      stock.reorderPointAvailable = true;
      steps.leadTimeDemand = '0 units for a configured zero-day lead time.';
    } else {
      missingData.push('actual forecast for supplier lead time');
      reasons.push('Simulated DEMO forecasts are not eligible for operational reorder calculations.');
      reasons.push('Reorder point and suggested quantity are unavailable without actual demand.');
    }
  }
  steps.reorderPoint = 'sum(actual forecast during supplier lead time) + safety stock';
  steps.baseReorderQuantity = 'target stock - inventory position';

  if (stock.availableStock < 0) {
    status = 'INSUFFICIENT_DATA';
    reasons.push('Allocated stock exceeds on-hand stock; accounting needs correction.');
  } else if (stock.availableStock === 0) {
    status = 'CRITICAL_STOCK_RISK';
    reasons.push('No available stock remains after allocations.');
  } else if (policyConflicts.length > 0) {
    status = 'POLICY_CONFLICT';
    policyConflict = true;
    reasons.push(...policyConflicts);
  } else if (!policy || policy.safety_stock == null || policy.target_stock == null || leadDays == null) {
    status = 'INSUFFICIENT_DATA';
    reasons.push('Required policy values are missing; no reorder quantity was calculated.');
  } else if (stock.reorderPointAvailable && stock.inventoryPosition <= reorderPoint) {
    const base = policy.target_stock - stock.inventoryPosition;
    stock.baseReorderQuantity = base;
    if (base <= 0) {
      status = 'POLICY_CONFLICT';
      policyConflict = true;
      reasons.push('Policy target does not produce a positive order quantity at the calculated reorder point.');
    } else {
      const requested = Math.max(base, policy.minimum_order_quantity ?? base);
      const quantity = policy.pack_size
        ? Math.ceil(requested / policy.pack_size) * policy.pack_size
        : requested;
      if (policy.maximum_stock_level != null
          && quantity > policy.maximum_stock_level - stock.inventoryPosition) {
        status = 'POLICY_CONFLICT';
        policyConflict = true;
        reasons.push('MOQ/pack-adjusted quantity would exceed the configured maximum stock level.');
      } else {
        status = 'REORDER_RECOMMENDED';
        stock.suggestedReorderQuantity = quantity;
        reasons.push('Inventory position is at or below the calculated reorder point.');
        if (policy.minimum_order_quantity != null) {
          steps.minimumOrder = `Applied configured MOQ of ${policy.minimum_order_quantity} units.`;
        }
        if (policy.pack_size != null) {
          steps.packRounding = `Rounded up to a multiple of configured pack size ${policy.pack_size}.`;
        }
        if (policy.maximum_stock_level != null) {
          steps.maximumStock = `Confirmed order remains within maximum stock level ${policy.maximum_stock_level}.`;
        }
      }
    }
  } else if (stock.availableStock <= policy.safety_stock) {
    status = 'MONITOR';
    reasons.push('Available stock is at or below configured safety stock.');
  } else if (stock.inventoryPosition < policy.target_stock) {
    status = 'MONITOR';
    reasons.push(leadDays > 0
      ? 'Inventory position is below target; forecast-dependent reorder point is unavailable.'
      : 'Inventory position is below target stock.');
  } else if (!stock.reorderPointAvailable && leadDays > 0) {
    status = 'INSUFFICIENT_DATA';
    reasons.push('Forecast-dependent risk classification is unavailable.');
  } else {
    status = 'HEALTHY';
    reasons.push('Inventory position is above the configured replenishment thresholds.');
  }

  const identity = {
    sku: inventory.sku,
    productName: inventory.product_name,
    warehouse: inventory.warehouse,
    productId: inventory.sku,
    warehouseId: inventory.warehouse,
  };
  const forecast = {
    available: false,
    requiredForLeadTime: leadDays > 0,
    dataOrigin: leadDays === 0 ? 'NOT_REQUIRED' : 'SIMULATED',
    matched: false,
    horizonDays: null,
    reason: leadDays > 0
      ? 'The demo model artifact is unavailable or simulated forecasts are not eligible for actual-demand calculations.'
      : null,
  };
  const key = assessmentSignature(identity, stock, policy, forecast);
  const review = getDemoRecords('assessmentReviews')
    .find((item) => Number(item.inventory_id) === Number(inventoryId)
      && item.assessment_key === key);

  return {
    inventoryId: inventory.id,
    identity,
    dataOrigin: 'SIMULATED',
    stock,
    stockInputsAvailable: {
      onHand: true, allocated: true, confirmedIncoming: true, inventoryPosition: true,
    },
    policyAvailable: Boolean(policy),
    policy,
    forecast,
    status,
    policyConflict,
    reasons: [...new Set(reasons)],
    missingData: [...new Set(missingData)],
    warnings,
    calculation: {
      steps,
      availableStockFormula: 'onHand - allocated',
      inventoryPositionFormula: 'onHand - allocated + confirmedIncoming',
      reorderPointFormula: 'sum(actual forecast during supplier lead time) + safety stock',
      baseReorderQuantityFormula: 'target stock - inventory position',
      forecastHorizonDays: 7,
    },
    assessmentKey: key,
    review: {
      available: status === 'REORDER_RECOMMENDED',
      decision: review?.decision || 'PENDING',
      note: review?.note || null,
    },
  };
}

export function getDemoInventoryAssessments() {
  return getDemoRecords('inventory').map((item) => getDemoInventoryAssessment(item.id));
}
