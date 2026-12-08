import Sidebar from './components/Sidebar';
import Navbar from './components/Navbar';
import Dashboard from './pages/Dashboard';

import './App.css';

function App() {
  return (
    <div className="app-layout">
      <Sidebar />

      <main className="main-area">
        <Navbar />
        <Dashboard />
      </main>
    </div>
  );
}

export default App;