
import { useEffect, useState } from 'react';
import { isDemoDataMode } from '../services/api';
import {
  getInventory,
  getShipments,
  getSuppliers,
} from '../services/api';

import {
  Package,
  Boxes,
  Truck,
  Users,
  AlertTriangle,
  RefreshCw,
  Star,
  Warehouse,
  Activity,
} from 'lucide-react';

const COLORS = {
  lavender: '#B9A7E8',
  sage: '#A8C9B5',
  pink: '#E9AEBB',
  peach: '#E8C49C',
  blue: '#91B9D8',
  muted: '#797386',
};

function fetchAnalyticsData() {
  return Promise.all([
    getInventory(),
    getShipments(),
    getSuppliers(),
  ]);
}

function calculateBreakdown(records, key) {
  const counts = {};

  records.forEach((record) => {
    const label = record[key] || 'Uncategorised';
    counts[label] = (counts[label] || 0) + 1;
  });

  return Object.entries(counts)
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value);
}

function calculateSum(records, key) {
  return records.reduce(
    (sum, record) => sum + Number(record[key] || 0),
    0
  );
}

function formatNumber(value) {
  return Number(value).toLocaleString('en-IN');
}

function MetricCard({ icon: Icon, label, value, detail, color }) {
  return (
    <article className="analytics-metric">
      <div className="analytics-metric-top">
        <span>{label}</span>
        <div className="analytics-metric-icon" style={{ color }}>
          <Icon size={19} />
        </div>
      </div>

      <strong>{value}</strong>
      <span className="analytics-metric-detail">{detail}</span>
    </article>
  );
}

function HorizontalBreakdown({ title, subtitle, items, color, valueSuffix = '' }) {
  const maximum = Math.max(...items.map((item) => item.value), 1);

  return (
    <section className="analytics-panel">
      <div className="analytics-panel-heading">
        <div>
          <h2>{title}</h2>
          <p>{subtitle}</p>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="analytics-empty">No data available yet.</div>
      ) : (
        <div className="analytics-bars">
          {items.map((item) => (
            <div className="analytics-bar-item" key={item.label}>
              <div className="analytics-bar-label">
                <span>{item.label}</span>
                <strong>
                  {formatNumber(item.value)}{valueSuffix}
                </strong>
              </div>

              <div className="analytics-bar-track">
                <div
                  className="analytics-bar-fill"
                  style={{
                    width: `${(item.value / maximum) * 100}%`,
                    background: color,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function StatusBreakdown({ title, subtitle, items, colors }) {
  const total = items.reduce((sum, item) => sum + item.value, 0);

  let currentPosition = 0;

  const gradientParts = items.map((item, index) => {
    const start = currentPosition;
    const percentage = total > 0 ? (item.value / total) * 100 : 0;
    currentPosition += percentage;

    return `${colors[index % colors.length]} ${start}% ${currentPosition}%`;
  });

  const gradient = total > 0
    ? `conic-gradient(${gradientParts.join(', ')})`
    : '#393444';

  return (
    <section className="analytics-panel">
      <div className="analytics-panel-heading">
        <div>
          <h2>{title}</h2>
          <p>{subtitle}</p>
        </div>
      </div>

      <div className="analytics-donut-layout">
        <div
          className="analytics-donut"
          style={{ background: gradient }}
        >
          <div className="analytics-donut-hole">
            <strong>{formatNumber(total)}</strong>
            <span>Total</span>
          </div>
        </div>

        <div className="analytics-legend">
          {items.map((item, index) => (
            <div className="analytics-legend-item" key={item.label}>
              <span
                className="analytics-legend-dot"
                style={{
                  background: colors[index % colors.length],
                }}
              />
              <span className="analytics-legend-label">{item.label}</span>
              <strong>{item.value}</strong>
            </div>
          ))}

          {items.length === 0 && (
            <span className="analytics-empty">No data available.</span>
          )}
        </div>
      </div>
    </section>
  );
}

export default function Analytics() {
  const [inventory, setInventory] = useState([]);
  const [shipments, setShipments] = useState([]);
  const [suppliers, setSuppliers] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadAnalytics() {
    try {
      setLoading(true);
      setError('');

      const [inventoryData, shipmentData, supplierData] =
        await fetchAnalyticsData();

      setInventory(inventoryData);
      setShipments(shipmentData);
      setSuppliers(supplierData);
    } catch (err) {
      setError(err.message || 'Unable to load analytics data.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;

    Promise.resolve()
      .then(fetchAnalyticsData)
      .then(([inventoryData, shipmentData, supplierData]) => {
        if (!active) return;
        setInventory(inventoryData);
        setShipments(shipmentData);
        setSuppliers(supplierData);
      })
      .catch((err) => {
        if (active) setError(err.message || 'Unable to load analytics data.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const totalStock = calculateSum(inventory, 'quantity');

  const activeShipments = shipments.filter(
    (item) => item.status === 'IN_TRANSIT'
  ).length;

  const delayedShipments = shipments.filter(
    (item) => item.status === 'DELAYED'
  ).length;

  const activeSuppliers = suppliers.filter(
    (item) => item.status === 'ACTIVE'
  ).length;

  const ratedSuppliers = suppliers.filter(
    (item) => item.rating !== null && item.rating !== undefined
  );

  const averageRating = ratedSuppliers.length
    ? (
        calculateSum(ratedSuppliers, 'rating') /
        ratedSuppliers.length
      ).toFixed(1)
    : '—';

  const categoryData = calculateBreakdown(inventory, 'category');

  const warehouseData = calculateBreakdown(inventory, 'warehouse')
    .map((item) => ({
      ...item,
      value: inventory
        .filter((record) => (record.warehouse || 'Uncategorised') === item.label)
        .reduce((sum, record) => sum + Number(record.quantity || 0), 0),
    }))
    .sort((a, b) => b.value - a.value);

  const shipmentStatusData = [
    { label: 'Pending', value: shipments.filter((s) => s.status === 'PENDING').length },
    { label: 'In Transit', value: shipments.filter((s) => s.status === 'IN_TRANSIT').length },
    { label: 'Delivered', value: shipments.filter((s) => s.status === 'DELIVERED').length },
    { label: 'Delayed', value: shipments.filter((s) => s.status === 'DELAYED').length },
  ].filter((item) => item.value > 0);

  const supplierStatusData = [
    { label: 'Active', value: suppliers.filter((s) => s.status === 'ACTIVE').length },
    { label: 'Inactive', value: suppliers.filter((s) => s.status === 'INACTIVE').length },
    { label: 'Under Review', value: suppliers.filter((s) => s.status === 'UNDER_REVIEW').length },
  ].filter((item) => item.value > 0);

  const supplierRatingData = [
    { label: '4.5 – 5.0', value: ratedSuppliers.filter((s) => Number(s.rating) >= 4.5).length },
    { label: '4.0 – 4.49', value: ratedSuppliers.filter((s) => Number(s.rating) >= 4 && Number(s.rating) < 4.5).length },
    { label: '3.0 – 3.99', value: ratedSuppliers.filter((s) => Number(s.rating) >= 3 && Number(s.rating) < 4).length },
    { label: 'Below 3.0', value: ratedSuppliers.filter((s) => Number(s.rating) < 3).length },
  ].filter((item) => item.value > 0);

  if (loading) {
    return (
      <div className="dashboard-content analytics-page">
        <div className="analytics-loading">
          <RefreshCw size={24} className="refresh-spin" />
          <p>Preparing your analytics...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="dashboard-content analytics-page">

      <div className="analytics-heading">
        <div>
          <div className="analytics-eyebrow">BUSINESS INTELLIGENCE</div>
          <h1>Analytics Overview</h1>
          <p>Understand supply chain performance through operational data and insights.</p>
        </div>

        <button
          className="refresh-button"
          onClick={loadAnalytics}
          disabled={loading}
        >
          <RefreshCw size={16} />
          Refresh Data
        </button>
      </div>

      {error && (
        <div className="resource-error">
          <AlertTriangle size={17} />
          <span>{error}</span>
        </div>
      )}

      <div className="analytics-section-label">
        <Activity size={16} />
        <span>OPERATIONAL SNAPSHOT</span>
      </div>

      <section className="analytics-metrics">
        <MetricCard
          icon={Package}
          label="Products"
          value={formatNumber(inventory.length)}
          detail="Registered inventory items"
          color={COLORS.lavender}
        />

        <MetricCard
          icon={Boxes}
          label="Total Stock"
          value={formatNumber(totalStock)}
          detail="Units across all warehouses"
          color={COLORS.sage}
        />

        <MetricCard
          icon={Truck}
          label="In Transit"
          value={formatNumber(activeShipments)}
          detail={`${delayedShipments} delayed shipments`}
          color={COLORS.peach}
        />

        <MetricCard
          icon={Users}
          label="Active Suppliers"
          value={formatNumber(activeSuppliers)}
          detail={`${suppliers.length} registered suppliers`}
          color={COLORS.pink}
        />
      </section>

      <div className="analytics-section-label">
        <Warehouse size={16} />
        <span>INVENTORY INTELLIGENCE</span>
      </div>

      <section className="analytics-chart-grid">
        <HorizontalBreakdown
          title="Stock by Warehouse"
          subtitle="Quantity of inventory held at each location."
          items={warehouseData}
          color={COLORS.lavender}
        />

        <HorizontalBreakdown
          title="Products by Category"
          subtitle="Number of registered products in each category."
          items={categoryData}
          color={COLORS.sage}
        />
      </section>

      <div className="analytics-section-label">
        <Truck size={16} />
        <span>LOGISTICS PERFORMANCE</span>
      </div>

      <section className="analytics-chart-grid">
        <StatusBreakdown
          title="Shipment Status"
          subtitle="Distribution of shipment records by current status."
          items={shipmentStatusData}
          colors={[
            COLORS.peach,
            COLORS.lavender,
            COLORS.sage,
            COLORS.pink,
          ]}
        />

        <StatusBreakdown
          title="Supplier Status"
          subtitle="Current supplier registration status."
          items={supplierStatusData}
          colors={[
            COLORS.sage,
            COLORS.pink,
            COLORS.peach,
          ]}
        />
      </section>

      <div className="analytics-section-label">
        <Star size={16} />
        <span>SUPPLIER QUALITY</span>
      </div>

      <section className="analytics-chart-grid">

        <div className="analytics-panel">
          <div className="analytics-panel-heading">
            <div>
              <h2>Supplier Rating</h2>
              <p>Average rating of suppliers with a recorded rating.</p>
            </div>
          </div>

          <div className="analytics-rating">
            <div>
              <strong>{averageRating}</strong>
              <span>out of 5.0</span>
            </div>
            <div className="analytics-rating-icon">
              <Star size={26} />
            </div>
          </div>

          <div className="analytics-rating-note">
            Based on {ratedSuppliers.length} rated suppliers.
          </div>
        </div>

        <HorizontalBreakdown
          title="Rating Distribution"
          subtitle="Number of suppliers in each rating range."
          items={supplierRatingData}
          color={COLORS.peach}
        />

      </section>

      <div className="analytics-disclaimer">
        <Activity size={14} />
        {isDemoDataMode()
          ? 'Demo analytics are calculated from simulated records stored in this browser.'
          : 'Analytics are calculated from records returned by your backend APIs.'}
      </div>

    </div>
  );
}
