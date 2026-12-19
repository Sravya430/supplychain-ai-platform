
import { useState } from 'react';

import Sidebar from './components/Sidebar';
import Navbar from './components/Navbar';

import Dashboard from './pages/Dashboard';
import Inventory from './pages/Inventory';
import Shipments from './pages/Shipments';
import Suppliers from './pages/Suppliers';
import Analytics from './pages/Analytics';
import DemandForecast from './pages/DemandForecast';
import Settings from './pages/Settings';
import { useAuth } from './services/authContext';

import './App.css';

function App() {
  const [activePage, setActivePage] = useState('Overview');
  const auth = useAuth();

  if (auth.status === 'loading') {
    return <AuthGate title="Checking your session" message="Connecting securely to Nitisara…" />;
  }
  if (auth.status === 'disabled') {
    return <AuthGate title="Sign-in is not configured" message="Set up the local OIDC provider and backend client settings to enable authenticated access." />;
  }
  if (auth.status === 'error') {
    return <AuthGate title="Sign-in service unavailable" message={auth.error} />;
  }
  if (auth.status === 'anonymous') {
    return <AuthGate title="Sign in to Nitisara" message={auth.error || 'Use your organization account to continue.'} onLogin={auth.login} />;
  }

  function renderPage() {
    switch (activePage) {
      case 'Overview':
        return <Dashboard onNavigate={setActivePage} />;

      case 'Inventory':
        return <Inventory />;

      case 'Shipments':
        return <Shipments />;

      case 'Suppliers':
        return <Suppliers />;

      case 'Analytics':
        return <Analytics />;

      case 'Demand Forecast':
        return <DemandForecast />;

      case 'AI Assistant':
        return (
          <div className="dashboard-content">
            <div className="page-heading">
              <div>
                <h1>AI Assistant</h1>
                <p>Your intelligent supply chain assistant.</p>
              </div>
            </div>
            <div className="panel">
              AI Assistant module is coming next.
            </div>
          </div>
        );

      case 'Settings':
        return <Settings />;

      default:
        return <Dashboard onNavigate={setActivePage} />;
    }
  }

  return (
    <div className="app-layout">
      <Sidebar
        activePage={activePage}
        onNavigate={setActivePage}
        roles={auth.user.roles}
      />

      <main className="main-area">
        <Navbar activePage={activePage} user={auth.user} onLogout={auth.logout} onNavigate={setActivePage} />
        {renderPage()}
      </main>
    </div>
  );
}

function AuthGate({ title, message, onLogin }) {
  const failed = new URLSearchParams(window.location.search).get('auth') === 'failed';
  return (
    <main className="auth-gate">
      <section className="panel auth-gate-panel">
        <div className="brand-icon">N</div>
        <h1>{title}</h1>
        <p>{failed ? 'Sign-in did not complete. Check your account access and try again.' : message}</p>
        {onLogin && <button className="primary-button" onClick={onLogin}>Continue with Keycloak</button>}
      </section>
    </main>
  );
}

export default App;
