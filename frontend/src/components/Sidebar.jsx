
import {
  LayoutDashboard,
  Package,
  Truck,
  BarChart3,
  Bot,
  Settings,
  Boxes,
  Activity,
  Users,
  TrendingUp,
} from 'lucide-react';
import { isDemoDataMode } from '../services/api';

const navigation = [
  { label: 'Overview', icon: LayoutDashboard },
  { label: 'Inventory', icon: Package },
  { label: 'Shipments', icon: Truck },
  { label: 'Suppliers', icon: Users },
  { label: 'Analytics', icon: BarChart3 },
  { label: 'Demand Forecast', icon: TrendingUp },
  { label: 'AI Assistant', icon: Bot },
];

export default function Sidebar({ activePage, onNavigate, roles = [] }) {
  const canAdmin = roles.includes('ADMIN');
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-icon">
          <Boxes size={23} />
        </div>

        <div>
          <h2>SupplyChain AI</h2>
          <span>INTELLIGENCE PLATFORM</span>
        </div>
      </div>

      <div className="nav-section">
        <p className="nav-heading">WORKSPACE</p>

        {navigation.filter(({ label }) => label !== 'AI Assistant').map(({ label, icon: Icon }) => (
          <button
            className={`nav-item ${
              activePage === label ? 'active' : ''
            }`}
            key={label}
            onClick={() => onNavigate(label)}
          >
            <Icon size={19} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      <div className="sidebar-bottom">
        <div className="system-status">
          <Activity size={17} />

          <div>
            <strong>{isDemoDataMode() ? 'Demo mode' : 'Live mode'}</strong>
            <span>
              {isDemoDataMode()
                ? 'Simulated browser data'
                : 'Spring Boot API data'}
            </span>
          </div>
        </div>

        {canAdmin && <button
          className={`nav-item ${
            activePage === 'Settings' ? 'active' : ''
          }`}
          onClick={() => onNavigate('Settings')}
        >
          <Settings size={19} />
          <span>Settings</span>
        </button>}
      </div>
    </aside>
  );
}
