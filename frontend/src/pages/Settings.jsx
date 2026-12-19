import { useEffect, useState } from 'react';
import { AlertTriangle, Database, RotateCcw } from 'lucide-react';

import {
  getDataMode,
  getAiServiceHealth,
  getAiDatabaseHealth,
  getAiReadiness,
  getDatabaseHealth,
  getSystemHealth,
  restoreDemoData,
} from '../services/api';
import { useAuth } from '../services/authContext';
import AdminUsers from '../components/AdminUsers';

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
  const { hasRole } = useAuth();
  const canResetDemo = hasRole('ADMIN', 'INVENTORY_MANAGER');
  const dataMode = getDataMode();
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [serviceStatus, setServiceStatus] = useState({
    backend: 'Checking…',
    database: 'Checking…',
    ai: 'Checking…',
    aiDatabase: 'Checking…',
  });
  const [forecastReadiness, setForecastReadiness] = useState(null);
  const [readinessError, setReadinessError] = useState('');

  useEffect(() => {
    let active = true;
    const backendCheck = getSystemHealth().then(
      (response) => ({ status: 'fulfilled', value: response }),
      (reason) => ({ status: 'rejected', reason })
    );
    const databaseCheck = dataMode.mode === 'LIVE'
      ? getDatabaseHealth().then(
          (response) => ({ status: 'fulfilled', value: response }),
          (reason) => ({ status: 'rejected', reason })
        )
      : Promise.resolve(null);

    backendCheck.then((result) => {
      if (!active) return;
      const connected = describeConnection(result);
      setServiceStatus((current) => ({
        ...current,
        backend: dataMode.mode === 'DEMO' && connected === 'Connected'
          ? 'Connected (auth & forecast proxy)'
          : connected,
      }));
    });

    databaseCheck.then((result) => {
      if (!active) return;
      setServiceStatus((current) => ({
        ...current,
        database: result ? describeConnection(result) : 'Not used in DEMO mode',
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

    getAiReadiness()
      .then((readiness) => {
        if (active) {
          setForecastReadiness(readiness);
          setReadinessError('');
        }
      })
      .catch((reason) => {
        if (active) setReadinessError(reason.message || 'Forecast readiness is unavailable.');
      });

    const aiDatabaseCheck = dataMode.mode === 'LIVE'
      ? getAiDatabaseHealth().then(
          (response) => ({ status: 'fulfilled', value: response }),
          (reason) => ({ status: 'rejected', reason })
        )
      : Promise.resolve(null);

    aiDatabaseCheck.then((result) => {
      if (!active) return;
      setServiceStatus((current) => ({
        ...current,
        aiDatabase: result ? describeConnection(result) : 'Not used in DEMO mode',
      }));
    });

    return () => {
      active = false;
    };
  }, [dataMode.mode]);

  function handleResetDemoData() {
    const confirmed = window.confirm(
      'Restore the original simulated inventory, policies, allocations, purchase orders, receipts and suppliers? This will remove your demo changes.'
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
        {dataMode.mode === 'LIVE' && <p><strong>PostgreSQL:</strong> {serviceStatus.database}</p>}
        <p><strong>AI service:</strong> {serviceStatus.ai}</p>
        <p><strong>Model artifact:</strong> {readinessError || (forecastReadiness
          ? forecastReadiness.modelArtifactLoadable
            ? `Present and loadable (${forecastReadiness.artifactModel})`
            : forecastReadiness.modelArtifactAvailable ? 'Present but not loadable' : 'Missing'
          : 'Checking…')}</p>
        <p><strong>DEMO forecast:</strong> {forecastReadiness
          ? forecastReadiness.demoForecastOperational ? 'Operational' : 'Unavailable: model artifact is not loadable'
          : readinessError ? `Unavailable: ${readinessError}` : 'Checking…'}</p>
        <p><strong>Actual demand:</strong> {forecastReadiness
          ? `${forecastReadiness.actualDemandLabeledRecords ?? 'Unavailable'} ACTUAL-labeled records · source verified: ${forecastReadiness.actualDemandSourceVerified ? 'yes' : 'no'}`
          : readinessError ? `Unavailable: ${readinessError}` : 'Checking…'}</p>
        <p><strong>Demand-history database:</strong> {forecastReadiness?.database || (readinessError ? 'Unavailable' : 'Checking…')}</p>
        <p><strong>LIVE forecast:</strong> {forecastReadiness
          ? forecastReadiness.actualForecastOperational ? 'Operational' : `Unavailable${forecastReadiness.reason ? `: ${forecastReadiness.reason}` : ''}`
          : readinessError ? `Unavailable: ${readinessError}` : 'Checking…'}</p>
        {dataMode.mode === 'LIVE' && <p><strong>AI database:</strong> {serviceStatus.aiDatabase}</p>}

        {dataMode.mode === 'DEMO' && canResetDemo ? (
          <button
            className="primary-button"
            onClick={handleResetDemoData}
          >
            <RotateCcw size={16} />
            Reset demo data
          </button>
        ) : dataMode.mode === 'LIVE' ? (
          <p>
            Demo data reset is unavailable while live backend mode is active.
          </p>
        ) : null}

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
      {hasRole('ADMIN') && <AdminUsers />}
    </div>
  );
}
