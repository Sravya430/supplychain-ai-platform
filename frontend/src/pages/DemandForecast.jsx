
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CalendarDays,
  Clock3,
  Package,
  RefreshCw,
  TrendingUp,
  Warehouse,
} from 'lucide-react';

import { getDemandForecast, getInventory } from '../services/api';
import { matchForecastToInventory } from '../services/forecastMatching';

function formatNumber(value) {
  return Number(value || 0).toLocaleString('en-IN');
}

function formatDate(dateString) {
  return new Date(`${dateString}T00:00:00`).toLocaleDateString(
    'en-IN',
    {
      day: '2-digit',
      month: 'short',
    }
  );
}

function MetricCard({ icon: Icon, label, value, description }) {
  return (
    <article className="forecast-metric">
      <div className="forecast-metric-top">
        <span>{label}</span>
        <div className="forecast-metric-icon">
          <Icon size={19} />
        </div>
      </div>
      <strong>{value}</strong>
      <span className="forecast-metric-description">
        {description}
      </span>
    </article>
  );
}

async function fetchForecastResults() {
  const response = await getDemandForecast();

  if (!response.success || !response.data?.results) {
    throw new Error('The forecasting service returned an invalid response.');
  }

  return response.data.results.map((product) => ({
    ...product,
    data_origin: product.data_origin ?? response.data.data_origin ?? null,
    forecast_horizon_days:
      product.forecast_horizon_days ?? response.data.forecast_horizon_days ?? null,
  }));
}

function ForecastChart({ forecast }) {
  if (!forecast.length) {
    return (
      <div className="forecast-empty">
        No forecast data is available.
      </div>
    );
  }

  const width = 760;
  const height = 260;
  const padding = {
    top: 20,
    right: 25,
    bottom: 45,
    left: 45,
  };

  const values = forecast.map((item) =>
    Number(item.predicted_demand)
  );

  const maximum = Math.max(...values, 1) * 1.2;
  const minimum = 0;

  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;

  const points = forecast.map((item, index) => {
    const x =
      padding.left +
      (index / Math.max(forecast.length - 1, 1)) * chartWidth;

    const y =
      padding.top +
      chartHeight -
      ((Number(item.predicted_demand) - minimum) /
        (maximum - minimum)) *
        chartHeight;

    return { x, y, item };
  });

  const line = points
    .map((point, index) =>
      `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`
    )
    .join(' ');

  const area = [
    line,
    `L ${points[points.length - 1].x} ${padding.top + chartHeight}`,
    `L ${points[0].x} ${padding.top + chartHeight}`,
    'Z',
  ].join(' ');

  return (
    <div className="forecast-chart-container">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="forecast-chart"
        role="img"
        aria-label="Seven-day predicted demand chart"
      >
        {[0, 0.25, 0.5, 0.75, 1].map((fraction) => {
          const y = padding.top + chartHeight * fraction;
          const value = Math.round(maximum * (1 - fraction));

          return (
            <g key={fraction}>
              <line
                x1={padding.left}
                y1={y}
                x2={width - padding.right}
                y2={y}
                stroke="#393444"
                strokeDasharray="4 5"
              />
              <text
                x={padding.left - 10}
                y={y + 4}
                textAnchor="end"
                fill="#797386"
                fontSize="11"
              >
                {value}
              </text>
            </g>
          );
        })}

        <path d={area} fill="#b9a7e8" opacity="0.12" />

        <path
          d={line}
          fill="none"
          stroke="#b9a7e8"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {points.map(({ x, y, item }) => (
          <g key={item.date}>
            <circle
              cx={x}
              cy={y}
              r="5"
              fill="#b9a7e8"
              stroke="#211e2b"
              strokeWidth="2"
            />
            <text
              x={x}
              y={height - 15}
              textAnchor="middle"
              fill="#a49caf"
              fontSize="11"
            >
              {formatDate(item.date)}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

function seriesKey(product) {
  return `${product.sku}::${product.warehouse || ''}`;
}

export default function DemandForecast() {
  const [forecastData, setForecastData] = useState([]);
  const [inventory, setInventory] = useState([]);
  const [inventoryError, setInventoryError] = useState('');
  const [selectedKey, setSelectedKey] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadForecast = useCallback(async () => {
    try {
      setLoading(true);
      setError('');

      const results = await fetchForecastResults();
      setForecastData(results);

      setSelectedKey((currentKey) => {
        const stillExists = results.some(
          (product) => seriesKey(product) === currentKey
        );

        return stillExists
          ? currentKey
          : (results[0] ? seriesKey(results[0]) : '');
      });
    } catch (err) {
      setError(
        err.message || 'Unable to load demand forecasts.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    getInventory()
      .then((records) => {
        if (active) setInventory(records);
      })
      .catch((err) => {
        if (active) setInventoryError(err.message || 'Inventory records are unavailable.');
      });

    fetchForecastResults()
      .then((results) => {
        if (!active) return;
        setForecastData(results);
        setSelectedKey((currentKey) =>
          results.some((product) => seriesKey(product) === currentKey)
            ? currentKey
            : (results[0] ? seriesKey(results[0]) : '')
        );
      })
      .catch((err) => {
        if (active) {
          setError(err.message || 'Unable to load demand forecasts.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const selectedProduct = useMemo(
    () =>
      forecastData.find(
        (product) => seriesKey(product) === selectedKey
      ),
    [forecastData, selectedKey]
  );

  const forecast = selectedProduct?.forecast || [];
  const match = selectedProduct
    ? matchForecastToInventory(selectedProduct, inventory)
    : null;

  const totalDemand = forecast.reduce(
    (sum, item) => sum + Number(item.predicted_demand || 0),
    0
  );

  const averageDemand = forecast.length
    ? (totalDemand / forecast.length).toFixed(1)
    : '0';

  const peakDemand = forecast.length
    ? Math.max(
        ...forecast.map((item) =>
          Number(item.predicted_demand || 0)
        )
      )
    : 0;

  if (loading && forecastData.length === 0) {
    return (
      <div className="dashboard-content forecast-page">
        <div className="forecast-loading">
          <RefreshCw size={23} className="refresh-spin" />
          <p>Generating demand forecasts...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="dashboard-content forecast-page">
      <div className="forecast-heading">
        <div>
          <div className="forecast-eyebrow">
            MACHINE LEARNING · DEMAND INTELLIGENCE
          </div>
          <h1>Demand Forecasting</h1>
          <p>
            Predict upcoming product demand using historical
            demand patterns and machine learning.
          </p>
        </div>

        <button
          className="refresh-button"
          onClick={loadForecast}
          disabled={loading}
        >
          <RefreshCw
            size={16}
            className={loading ? 'refresh-spin' : ''}
          />
          {loading ? 'Refreshing...' : 'Refresh Forecast'}
        </button>
      </div>

      {forecastData.length > 0 && (
        <div className="forecast-data-notice">
          <Activity size={17} />
          <div>
            <strong>{forecastData[0].data_origin || 'ORIGIN UNAVAILABLE'} FORECAST SOURCE</strong>
            <p>
              {forecastData[0].data_origin === 'SIMULATED'
                ? 'Forecasts use generated demonstration demand and do not represent actual business demand.'
                : forecastData[0].data_origin === 'ACTUAL'
                  ? 'Forecasts use actual operational demand history.'
                  : 'The service did not verify a demand data origin.'}
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="forecast-error">
          <AlertTriangle size={18} />
          <span>{error}</span>
          <button onClick={loadForecast}>Retry</button>
        </div>
      )}

      {!error && forecastData.length > 0 && (
        <>
          <section className="forecast-selector-panel">
            <div>
              <label htmlFor="forecast-product">
                Select product
              </label>
              <select
                id="forecast-product"
                value={selectedKey}
                onChange={(event) =>
                  setSelectedKey(event.target.value)
                }
              >
                {forecastData.map((product) => (
                  <option
                    key={seriesKey(product)}
                    value={seriesKey(product)}
                  >
                    {product.product_name} ({product.sku}) — {product.warehouse || 'No warehouse'}
                  </option>
                ))}
              </select>
            </div>

            <div className="forecast-product-context">
              <span>WAREHOUSE</span>
              <strong>
                {selectedProduct?.warehouse || '—'}
              </strong>
            </div>

            <div className="forecast-product-context">
              <span>CATEGORY</span>
              <strong>
                {selectedProduct?.category || '—'}
              </strong>
            </div>
          </section>

          {selectedProduct && (
            <>
              <section className={`forecast-match-panel ${(inventoryError ? 'unavailable' : match.status).toLowerCase()}`}>
                <div>
                  <span className="forecast-match-label">INVENTORY IDENTITY</span>
                  <strong>{inventoryError ? 'UNAVAILABLE' : match.status}</strong>
                </div>
                <p>
                  {inventoryError
                    ? `Inventory matching unavailable: ${inventoryError}`
                    : match.status === 'MATCHED'
                      ? `Matched to ${match.inventory.productName} at ${match.inventory.warehouse}.`
                      : `No verified inventory connection. ${match.reasons
                        .filter((reason) => reason !== 'SIMULATED_FORECAST' && reason !== 'FORECAST_ORIGIN_UNAVAILABLE')
                        .map((reason) => reason.toLowerCase().replaceAll('_', ' '))
                        .join('; ') || 'Identity could not be verified.'}.`}
                </p>
                <span className="simulated-tag">
                  {match.forecast.dataOrigin === 'UNKNOWN'
                    ? 'ORIGIN UNAVAILABLE'
                    : match.forecast.dataOrigin}
                </span>
              </section>

              <div className="forecast-section-label">
                <TrendingUp size={16} />
                <span>FORECAST SUMMARY</span>
              </div>

              <section className="forecast-metrics">
                <MetricCard
                  icon={Package}
                  label="Predicted demand"
                  value={`${formatNumber(totalDemand)} units`}
                  description="Total over the next seven days"
                />

                <MetricCard
                  icon={Activity}
                  label="Daily average"
                  value={`${averageDemand} units`}
                  description="Average predicted daily demand"
                />

                <MetricCard
                  icon={TrendingUp}
                  label="Peak daily demand"
                  value={`${formatNumber(peakDemand)} units`}
                  description="Highest predicted daily demand"
                />

                <MetricCard
                  icon={CalendarDays}
                  label="Forecast horizon"
                  value="7 days"
                  description="Seven consecutive daily predictions"
                />
              </section>

              <section className="forecast-panel">
                <div className="forecast-panel-heading">
                  <div>
                    <h2>Seven-day demand outlook</h2>
                    <p>
                      Predicted units for {selectedProduct.product_name}
                    </p>
                  </div>
                  <span className="forecast-legend">
                    <span />
                    Predicted demand
                  </span>
                </div>

                <ForecastChart forecast={forecast} />
              </section>

              <section className="forecast-panel forecast-table-panel">
                <div className="forecast-panel-heading">
                  <div>
                    <h2>Daily forecast breakdown</h2>
                    <p>
                      Day-by-day predictions for the selected product.
                    </p>
                  </div>
                  <span className="forecast-record-count">
                    {forecast.length} DAYS
                  </span>
                </div>

                <div className="forecast-table-scroll">
                  <table className="forecast-table">
                    <thead>
                      <tr>
                        <th>Forecast day</th>
                        <th>Date</th>
                        <th>Predicted demand</th>
                        <th>Data source</th>
                      </tr>
                    </thead>
                    <tbody>
                      {forecast.map((item) => (
                        <tr key={item.date}>
                          <td>
                            <span className="forecast-day">
                              <Clock3 size={14} />
                              Day {item.day}
                            </span>
                          </td>
                          <td>{formatDate(item.date)}</td>
                          <td>
                            <strong>
                              {formatNumber(item.predicted_demand)} units
                            </strong>
                          </td>
                          <td>
                            <span className="simulated-tag">
                              {selectedProduct.data_origin || 'UNKNOWN'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </>
      )}

      {!error && !loading && forecastData.length === 0 && (
        <div className="forecast-empty">
          No product forecasts were returned by the AI service.
        </div>
      )}

      <div className="forecast-disclaimer">
        <Warehouse size={14} />
        Forecasts use the approved Random Forest model when available. The
        data-origin label identifies the input used for each forecast.
      </div>
    </div>
  );
}
