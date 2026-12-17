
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

import './App.css';

function App() {
  const [activePage, setActivePage] = useState('Overview');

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
        return <Dashboard />;
    }
  }

  return (
    <div className="app-layout">
      <Sidebar
        activePage={activePage}
        onNavigate={setActivePage}
      />

      <main className="main-area">
        <Navbar activePage={activePage} />
        {renderPage()}
      </main>
    </div>
  );
}

export default App;
