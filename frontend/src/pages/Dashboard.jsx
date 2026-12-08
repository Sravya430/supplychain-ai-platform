import {
  Package,
  Truck,
  AlertTriangle,
  TrendingUp,
  ArrowUpRight,
  ArrowRight,
  Bot,
} from 'lucide-react';

import StatCard from '../components/StatCard';

const shipments = [
  {
    id: 'SHP-2041',
    destination: 'Mumbai, India',
    status: 'In Transit',
    progress: 75,
  },
  {
    id: 'SHP-2042',
    destination: 'Bengaluru, India',
    status: 'Processing',
    progress: 40,
  },
  {
    id: 'SHP-2043',
    destination: 'Hyderabad, India',
    status: 'Delivered',
    progress: 100,
  },
];

export default function Dashboard() {
  return (
    <div className="dashboard-content">
      <div className="page-heading">
        <div>
          <h1>Supply Chain Overview</h1>
          <p>Monitor your supply chain operations in real time.</p>
        </div>

        <button className="date-button">December 2026</button>
      </div>

      <section className="stats-grid">
        <StatCard
          title="Total Inventory"
          value="1,248"
          change="+8.2%"
          description="vs last month"
          icon={Package}
        />

        <StatCard
          title="Active Shipments"
          value="86"
          change="+12.5%"
          description="vs last month"
          icon={Truck}
        />

        <StatCard
          title="Supply Chain Alerts"
          value="12"
          change="3 critical"
          description="require attention"
          icon={AlertTriangle}
        />

        <StatCard
          title="On-Time Delivery"
          value="94.2%"
          change="+2.4%"
          description="vs last month"
          icon={TrendingUp}
        />
      </section>

      <section className="content-grid">
        <div className="panel shipments-panel">
          <div className="panel-heading">
            <div>
              <h3>Recent Shipments</h3>
              <p>Track your latest supply chain movements.</p>
            </div>

            <button className="text-button">
              View all <ArrowUpRight size={15} />
            </button>
          </div>

          <div className="shipment-list">
            {shipments.map((shipment) => (
              <div className="shipment-row" key={shipment.id}>
                <div className="shipment-info">
                  <strong>{shipment.id}</strong>
                  <span>{shipment.destination}</span>
                </div>

                <div className="shipment-progress">
                  <div className="progress-track">
                    <div
                      className="progress-fill"
                      style={{ width: `${shipment.progress}%` }}
                    />
                  </div>

                  <span>{shipment.progress}%</span>
                </div>

                <span
                  className={`status ${shipment.status
                    .toLowerCase()
                    .replace(' ', '-')}`}
                >
                  {shipment.status}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="panel alerts-panel">
          <div className="panel-heading">
            <div>
              <h3>Operational Alerts</h3>
              <p>Issues requiring attention.</p>
            </div>

            <AlertTriangle size={20} />
          </div>

          <div className="alert-item">
            <span className="alert-dot critical" />

            <div>
              <strong>Shipment delay detected</strong>
              <p>Shipment SHP-2041 is delayed.</p>
            </div>
          </div>

          <div className="alert-item">
            <span className="alert-dot warning" />

            <div>
              <strong>Low inventory warning</strong>
              <p>Warehouse inventory below threshold.</p>
            </div>
          </div>

          <button className="text-button">
            View all alerts <ArrowRight size={15} />
          </button>
        </div>
      </section>

      <section className="ai-banner">
        <div className="ai-icon">
          <Bot size={26} />
        </div>

        <div className="ai-description">
          <h3>SupplyChain AI Assistant</h3>
          <p>
            Ask questions about inventory, shipments and supply chain
            operations.
          </p>
        </div>

        <button className="ai-button">
          Explore AI Assistant <ArrowRight size={16} />
        </button>
      </section>

      <p className="demo-disclaimer">
        Demonstration environment · Metrics and shipment records are sample
        data.
      </p>
    </div>
  );
}