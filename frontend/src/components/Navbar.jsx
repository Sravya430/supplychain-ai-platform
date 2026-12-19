import { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, Search, X } from 'lucide-react';
import { getInventory, getShipments, getSuppliers } from '../services/api';

export default function Navbar({ activePage = 'Overview', user, onLogout, onNavigate }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [index, setIndex] = useState(null);
  const containerRef = useRef(null);

  useEffect(() => {
    function handlePointerDown(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, []);

  async function ensureIndex() {
    if (index || loading) return;
    setLoading(true);
    try {
      const [inventory, shipments, suppliers] = await Promise.all([
        getInventory(),
        getShipments(),
        getSuppliers(),
      ]);
      setIndex({ inventory, shipments, suppliers });
    } catch {
      setIndex({ inventory: [], shipments: [], suppliers: [], error: true });
    } finally {
      setLoading(false);
    }
  }

  const results = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed || !index) return [];
    const matches = [];
    for (const item of index.inventory) {
      const text = `${item.sku} ${item.product_name} ${item.warehouse} ${item.category}`.toLowerCase();
      if (text.includes(trimmed)) {
        matches.push({ key: `inv-${item.id}`, page: 'Inventory', label: item.product_name, meta: `${item.sku} · ${item.warehouse || 'No warehouse'}` });
      }
    }
    for (const item of index.shipments) {
      const text = `${item.tracking_number} ${item.sku} ${item.product_name} ${item.origin} ${item.destination} ${item.carrier}`.toLowerCase();
      if (text.includes(trimmed)) {
        matches.push({ key: `shp-${item.id}`, page: 'Shipments', label: item.tracking_number, meta: `${item.product_name} · ${item.status}` });
      }
    }
    for (const item of index.suppliers) {
      const text = `${item.supplier_code} ${item.supplier_name} ${item.contact_person} ${item.city} ${item.category}`.toLowerCase();
      if (text.includes(trimmed)) {
        matches.push({ key: `sup-${item.id}`, page: 'Suppliers', label: item.supplier_name, meta: `${item.supplier_code} · ${item.status}` });
      }
    }
    return matches.slice(0, 8);
  }, [query, index]);

  function handleSelect(page) {
    onNavigate?.(page);
    setOpen(false);
    setQuery('');
  }

  return (
    <header className="navbar">
      <div>
        <span className="breadcrumb">Workspace /</span>
        <strong>{activePage}</strong>
      </div>

      <div className="navbar-right">
        <div className="search-box" ref={containerRef} style={{ position: 'relative' }}>
          <Search size={17} />
          <input
            aria-label="Global workspace search"
            placeholder="Search inventory, shipments, suppliers..."
            value={query}
            onFocus={() => {
              setOpen(true);
              ensureIndex();
            }}
            onChange={(event) => {
              setQuery(event.target.value);
              setOpen(true);
              if (!index) ensureIndex();
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                setOpen(false);
                setQuery('');
              } else if (event.key === 'Enter' && results.length > 0) {
                handleSelect(results[0].page);
              }
            }}
          />
          {query && (
            <button
              type="button"
              className="icon-button"
              aria-label="Clear search"
              onClick={() => { setQuery(''); setOpen(false); }}
            >
              <X size={14} />
            </button>
          )}
          {open && query.trim() && (
            <div
              role="listbox"
              aria-label="Search results"
              style={{
                position: 'absolute',
                top: '110%',
                left: 0,
                right: 0,
                minWidth: '280px',
                background: '#211e2b',
                border: '1px solid #393444',
                borderRadius: '10px',
                padding: '6px',
                zIndex: 40,
                boxShadow: '0 12px 30px rgba(0,0,0,0.4)',
              }}
            >
              {loading ? (
                <div style={{ padding: '10px', fontSize: '0.85rem', color: '#a49caf' }}>Searching…</div>
              ) : index?.error ? (
                <div style={{ padding: '10px', fontSize: '0.85rem', color: '#e9aebb' }}>Search index unavailable.</div>
              ) : results.length === 0 ? (
                <div style={{ padding: '10px', fontSize: '0.85rem', color: '#a49caf' }}>No matching records.</div>
              ) : (
                results.map((result) => (
                  <button
                    key={result.key}
                    type="button"
                    role="option"
                    onClick={() => handleSelect(result.page)}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      width: '100%',
                      padding: '8px 10px',
                      background: 'transparent',
                      border: 'none',
                      borderRadius: '6px',
                      color: '#f2effa',
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    <span>
                      <strong style={{ display: 'block', fontSize: '0.85rem' }}>{result.label}</strong>
                      <small style={{ color: '#a49caf', fontSize: '0.75rem' }}>{result.meta}</small>
                    </span>
                    <small style={{ color: '#b9a7e8', fontSize: '0.72rem' }}>{result.page}</small>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        <button className="icon-button" aria-label="Notifications unavailable" disabled title="Notifications are not connected">
          <Bell size={19} />
        </button>

        <div className="profile">
          <div className="avatar">{(user?.displayName || user?.email || 'U').slice(0, 2).toUpperCase()}</div>

          <div className="profile-info">
            <strong>{user?.displayName || user?.email || 'Nitisara user'}</strong>
            <span>{user?.roles?.join(' · ') || 'No assigned role'}</span>
          </div>
          <button className="logout-button" onClick={onLogout} aria-label="Sign out">Sign out</button>
        </div>
      </div>
    </header>
  );
}
