import { useEffect, useState } from 'react';
import { AlertTriangle, Database, RotateCcw } from 'lucide-react';

import {
  getDataMode,
  getAiServiceHealth,
  getSystemHealth,
  restoreDemoData,
} from '../services/api';

function describeConnection(result) {
  if (result.status === 'rejected') {
    return `Unavailable: ${result.reason.message || 'connection failed'}`;
  }

  if (result.value?.status !== 'UP') {
    return 'Unavailable: unexpected health response.';
  }

  return 'Connected';
}

export default function Settings() {
  const dataMode = getDataMode();
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [serviceStatus, setServiceStatus] = useState({
    backend: 'Checking…',
    ai: 'Checking…',
  });

  useEffect(() => {
    let active = true;
    const backendCheck = dataMode.mode === 'LIVE'
      ? getSystemHealth().then(
          (response) => ({ status: 'fulfilled', value: response }),
          (reason) => ({ status: 'rejected', reason })
        )
      : Promise.resolve(null);

    backendCheck.then((result) => {
      if (!active) return;
      setServiceStatus((current) => ({
        ...current,
        backend: result ? describeConnection(result) : 'Not used in DEMO mode',
      }));
    });

    getAiServiceHealth()
      .then((response) => ({ status: 'fulfilled', value: response }))
      .catch((reason) => ({ status: 'rejected', reason }))
      .then((result) => {
        if (active) {
          setServiceStatus((current) => ({
            ...current,
            ai: describeConnection(result),
          }));
        }
      });

    return () => {
      active = false;
    };
  }, [dataMode.mode]);

  function handleResetDemoData() {
    const confirmed = window.confirm(
      'Restore the original simulated inventory, shipments, and suppliers? This will remove your demo changes.'
    );

    if (!confirmed) return;

    try {
      restoreDemoData();
      setError('');
      setMessage('Demo records have been restored.');
    } catch (resetError) {
      setMessage('');
      setError(resetError.message || 'Unable to reset demo records.');
    }
  }

  return (
    <div className="dashboard-content">
      <div className="page-heading">
        <div>
          <h1>Settings</h1>
          <p>Review the active data source and manage demo records.</p>
        </div>
      </div>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <h3>Data source</h3>
            <p>Demo data is simulated and stored in this browser.</p>
          </div>
          <Database size={20} />
        </div>

        <p><strong>Mode:</strong> {dataMode.mode}</p>
        <p><strong>Storage:</strong> {dataMode.storage}</p>
        <p>
          <strong>Persistent:</strong>{' '}
          {dataMode.persisted ? 'Browser/API managed' : 'No'}
        </p>
        <p><strong>Spring Boot:</strong> {serviceStatus.backend}</p>
        <p><strong>AI service:</strong> {serviceStatus.ai}</p>

        {dataMode.mode === 'DEMO' ? (
          <button
            className="primary-button"
            onClick={handleResetDemoData}
          >
            <RotateCcw size={16} />
            Reset demo data
          </button>
        ) : (
          <p>
            Demo data reset is unavailable while live backend mode is active.
          </p>
        )}

        {error && (
          <div className="resource-error" role="alert">
            <AlertTriangle size={17} />
            <span>{error}</span>
          </div>
        )}
        {message && (
          <p className="demo-disclaimer" role="status">{message}</p>
        )}
      </section>
    </div>
  );
}
