
import { useEffect, useState } from 'react';

import {
  Package,
  Truck,
  AlertTriangle,
  Users,
  ArrowUpRight,
  ArrowRight,
  Bot,
  RefreshCw,
} from 'lucide-react';

import StatCard from '../components/StatCard';

import {
  getInventory,
  getShipments,
  getSuppliers,
  getInventoryAssessments,
  isDemoDataMode,
} from '../services/api';

function fetchDashboardData() {
  return Promise.all([
    getInventory(),
    getShipments(),
    getSuppliers(),
    getInventoryAssessments(),
  ]);
}

export default function Dashboard({ onNavigate }) {
  const [inventory, setInventory] = useState([]);
  const [shipments, setShipments] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [assessments, setAssessments] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadDashboardData() {
    try {
      setLoading(true);
      setError('');

      const [inventoryData, shipmentData, supplierData, assessmentData] =
        await fetchDashboardData();

      setInventory(inventoryData);
      setShipments(shipmentData);
      setSuppliers(supplierData);
      setAssessments(assessmentData);
    } catch (err) {
      console.error('Dashboard loading error:', err);
      setError('Unable to load operational data.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;

    Promise.resolve()
      .then(fetchDashboardData)
      .then(([inventoryData, shipmentData, supplierData, assessmentData]) => {
        if (!active) return;
        setInventory(inventoryData);
        setShipments(shipmentData);
        setSuppliers(supplierData);
        setAssessments(assessmentData);
      })
      .catch((err) => {
        if (!active) return;
        console.error('Dashboard loading error:', err);
        setError('Unable to load operational data.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const totalStock = inventory.reduce(
    (total, item) => total + Number(item.quantity || 0),
    0
  );

  const activeShipments = shipments.filter(
    (shipment) => shipment.status !== 'DELIVERED'
  );

  const delayedShipments = shipments.filter(
    (shipment) => shipment.status === 'DELAYED'
  );

  const inventoryAttention = assessments.filter((item) => [
    'MONITOR', 'REORDER_RECOMMENDED', 'CRITICAL_STOCK_RISK', 'POLICY_CONFLICT', 'INSUFFICIENT_DATA',
  ].includes(item.status));
  const pendingReviews = assessments.filter((item) => item.review?.available
    && item.review?.decision === 'PENDING').length;
  const incomingUnits = assessments.reduce((sum, item) => sum
    + (Number(item.stock?.confirmedIncoming) || 0), 0);

  const recentShipments = [...shipments]
    .sort((a, b) => b.id - a.id)
    .slice(0, 4);

  function formatStatus(status) {
    const labels = {
      PENDING: 'Pending',
      IN_TRANSIT: 'In Transit',
      DELIVERED: 'Delivered',
      DELAYED: 'Delayed',
    };

    return labels[status] || status;
  }

  return (
    <div className="dashboard-content">

      <div className="page-heading">
        <div>
          <h1>Supply Chain Overview</h1>
          <p>Your operations, inventory and shipments at a glance.</p>
        </div>

        <button
          className="date-button"
          onClick={loadDashboardData}
          disabled={loading}
        >
          <RefreshCw size={15} />
          {loading ? 'Refreshing...' : 'Refresh data'}
        </button>
      </div>

      {error && (
        <div className="dashboard-error">
          <AlertTriangle size={18} />
          <span>{error}</span>
          <button onClick={loadDashboardData}>Retry</button>
        </div>
      )}

      <section className="stats-grid">

        <StatCard
          title="Total Stock Units"
          value={loading ? '...' : totalStock.toLocaleString()}
          change={`${inventory.length} products`}
          description="across all warehouses"
          icon={Package}
        />

        <StatCard
          title="Active Shipments"
          value={loading ? '...' : activeShipments.length}
          change={`${shipments.length} total`}
          description="currently tracked"
          icon={Truck}
        />

        <StatCard
          title="Registered Suppliers"
          value={loading ? '...' : suppliers.length}
          change="Supplier network"
          description="registered suppliers"
          icon={Users}
        />

        <StatCard
          title="Inventory requiring attention"
          value={loading ? '...' : error ? '—' : inventoryAttention.length}
          change={error ? 'Assessment unavailable' : `${pendingReviews} reviews awaiting decision`}
          description={error ? 'Risk status unavailable' : `${assessments.filter((item) => item.status === 'CRITICAL_STOCK_RISK').length} critical risks`}
          icon={AlertTriangle}
        />

      </section>

      <section className="content-grid">

        <div className="panel shipments-panel">

          <div className="panel-heading">
            <div>
              <h3>Recent Shipments</h3>
              <p>Latest shipment activity across your supply chain.</p>
            </div>

            <button className="text-button" onClick={() => onNavigate?.('Shipments')}>
              View all <ArrowUpRight size={15} />
            </button>
          </div>

          {loading ? (
            <p className="empty-state">Loading shipments...</p>
          ) : recentShipments.length === 0 ? (
            <p className="empty-state">No shipments found.</p>
          ) : (
            <div className="shipment-list">

              {recentShipments.map((shipment) => (
                <div className="shipment-row" key={shipment.id}>

                  <div className="shipment-info">
                    <strong>{shipment.tracking_number}</strong>
                    <span>
                      {shipment.origin} → {shipment.destination}
                    </span>
                  </div>

                  <div className="shipment-info">
                    <strong>{shipment.carrier || 'Not assigned'}</strong>
                    <span>{shipment.product_name}</span>
                  </div>

                  <span
                    className={`status ${shipment.status
                      .toLowerCase()
                      .replace('_', '-')}`}
                  >
                    {formatStatus(shipment.status)}
                  </span>

                </div>
              ))}

            </div>
          )}

        </div>

        <div className="panel alerts-panel">

          <div className="panel-heading">
            <div>
              <h3>Operational Alerts</h3>
              <p>Items that may need attention.</p>
            </div>

            <AlertTriangle size={20} />
          </div>

          {!loading && error ? (
            <div className="empty-state"><p>Inventory assessment alerts are unavailable.</p></div>
          ) : !loading && delayedShipments.length === 0 &&
           inventoryAttention.length === 0 ? (
            <div className="empty-state">
              <p>No operational alerts right now.</p>
            </div>
          ) : (
            <>
              {delayedShipments.map((shipment) => (
                <div className="alert-item" key={`delay-${shipment.id}`}>
                  <span className="alert-dot critical" />
                  <div>
                    <strong>Shipment delayed</strong>
                    <p>{shipment.tracking_number} is delayed.</p>
                  </div>
                </div>
              ))}

              {inventoryAttention.map((item) => (
                <button className="alert-item inventory-dashboard-alert" key={`assessment-${item.inventoryId}`}
                  onClick={() => onNavigate?.('Inventory')}>
                  <span className={`alert-dot ${item.status === 'CRITICAL_STOCK_RISK' || item.status === 'POLICY_CONFLICT' ? 'critical' : 'warning'}`} />
                  <div>
                    <strong>{String(item.status).replaceAll('_', ' ')}</strong>
                    <p>{item.identity?.productName} · {item.identity?.warehouse} · available {item.stock?.availableStock ?? '—'}</p>
                  </div>
                </button>
              ))}
            </>
          )}

        </div>

      </section>

      <p className="dashboard-inventory-footnote">
        {error ? 'Assessment summary unavailable' : `${assessments.filter((item) => item.status === 'INSUFFICIENT_DATA').length} insufficient-data assessments · ${incomingUnits.toLocaleString('en-IN')} confirmed incoming units`}
      </p>

      <section className="ai-banner">

        <div className="ai-icon">
          <Bot size={26} />
        </div>

        <div className="ai-description">
          <h3>Demand Forecasting</h3>
          <p>
            Check seven-day forecast readiness and its data source.
          </p>
        </div>

        <button className="ai-button" onClick={() => onNavigate?.('Demand Forecast')}>
          Open forecasts <ArrowRight size={16} />
        </button>

      </section>

      <p className="demo-disclaimer">
        {isDemoDataMode()
          ? 'DEMO MODE · Metrics use simulated records saved in this browser.'
          : 'LIVE MODE · Metrics are calculated from records returned by your backend.'}
      </p>

    </div>
  );
}
