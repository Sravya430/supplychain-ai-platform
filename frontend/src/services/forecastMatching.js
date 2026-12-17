function canonicalText(value) {
  return typeof value === 'string'
    ? value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en')
    : '';
}

function getIdentity(record) {
  return {
    sku: canonicalText(record?.sku),
    productName: canonicalText(record?.product_name ?? record?.productName),
    warehouse: canonicalText(record?.warehouse),
  };
}

export function matchForecastToInventory(forecastRecord, inventoryRecords = []) {
  const forecastIdentity = getIdentity(forecastRecord);
  const origin = String(forecastRecord?.data_origin ?? 'UNKNOWN').toUpperCase();
  const result = {
    status: 'UNMATCHED',
    reasons: [],
    forecast: {
      sku: forecastRecord?.sku ?? null,
      productName: forecastRecord?.product_name ?? null,
      warehouse: forecastRecord?.warehouse ?? null,
      dataOrigin: origin,
      generatedAt: forecastRecord?.generated_at ?? forecastRecord?.generatedAt ?? null,
      horizonDays: forecastRecord?.forecast_horizon_days ?? forecastRecord?.horizonDays ?? null,
      model: forecastRecord?.model ?? null,
    },
    inventory: null,
    recommendationEligible: false,
  };

  const skuCandidates = forecastIdentity.sku
    ? inventoryRecords.filter((item) => getIdentity(item).sku === forecastIdentity.sku)
    : [];

  if (!forecastIdentity.sku || skuCandidates.length === 0) {
    result.reasons.push('SKU_NOT_FOUND');
  } else if (skuCandidates.length > 1) {
    result.status = 'CONFLICT';
    result.reasons.push('AMBIGUOUS_INVENTORY_IDENTITY');
  } else {
    const candidate = skuCandidates[0];
    const inventoryIdentity = getIdentity(candidate);

    if (!forecastIdentity.productName || !inventoryIdentity.productName) {
      result.status = 'CONFLICT';
      result.reasons.push('MISSING_PRODUCT_IDENTITY');
    } else if (forecastIdentity.productName !== inventoryIdentity.productName) {
      result.status = 'CONFLICT';
      result.reasons.push('PRODUCT_NAME_MISMATCH');
    }

    if (!forecastIdentity.warehouse || !inventoryIdentity.warehouse) {
      result.status = 'CONFLICT';
      result.reasons.push('MISSING_WAREHOUSE_IDENTITY');
    } else if (forecastIdentity.warehouse !== inventoryIdentity.warehouse) {
      result.status = 'CONFLICT';
      result.reasons.push('WAREHOUSE_MISMATCH');
    }

    if (result.reasons.length === 0) {
      result.status = 'MATCHED';
      result.inventory = {
        id: candidate.id ?? null,
        sku: candidate.sku,
        productName: candidate.product_name ?? candidate.productName ?? null,
        warehouse: candidate.warehouse,
      };
    }
  }

  if (origin !== 'ACTUAL') {
    result.reasons.push(origin === 'SIMULATED'
      ? 'SIMULATED_FORECAST'
      : 'FORECAST_ORIGIN_UNAVAILABLE');
  }

  return result;
}
