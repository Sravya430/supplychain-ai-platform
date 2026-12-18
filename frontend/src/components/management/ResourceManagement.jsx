
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus, Search, Pencil, Trash2, RefreshCw,
  X, AlertTriangle, ChevronRight
} from 'lucide-react';

export default function ResourceManagement({ config, api, canMutate = true }) {
  const [records, setRecords] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({});
  const isMounted = useRef(false);

  const emptyForm = useMemo(
    () => Object.fromEntries(
      config.fields.map(field => [
        field.name,
        field.defaultValue ?? ''
      ])
    ),
    [config]
  );

  async function loadRecords() {
    try {
      setLoading(true);
      setError('');
      const data = await api.getAll();
      if (isMounted.current) setRecords(data);
    } catch (err) {
      if (isMounted.current) {
        setError(err.message || 'Unable to load records.');
      }
    } finally {
      if (isMounted.current) setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    isMounted.current = true;

    Promise.resolve()
      .then(() => api.getAll())
      .then((data) => {
        if (active) setRecords(data);
      })
      .catch((err) => {
        if (active) setError(err.message || 'Unable to load records.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      isMounted.current = false;
    };
  }, [api]);

  const filteredRecords = records.filter(record => {
    const query = search.toLowerCase();

    const matchesSearch = config.searchKeys.some(key =>
      String(record[key] ?? '').toLowerCase().includes(query)
    );

    const matchesStatus =
      statusFilter === 'ALL' ||
      record[config.statusKey] === statusFilter;

    return matchesSearch && matchesStatus;
  });

  function openAddForm() {
    setEditingId(null);
    setForm({ ...emptyForm });
    setError('');
    setShowForm(true);
  }

  function openEditForm(record) {
    const values = {};

    config.fields.forEach(field => {
      const value = record[field.key];
      values[field.name] =
        value == null ? '' : String(value);
    });

    setEditingId(record.id);
    setForm(values);
    setError('');
    setShowForm(true);
  }

  function handleChange(event) {
    const { name, value } = event.target;
    setForm(previous => ({ ...previous, [name]: value }));
  }

  function buildPayload() {
    const payload = {};

    config.fields.forEach(field => {
      const value = form[field.name];

      payload[field.name] =
        field.type === 'number'
          ? value === '' ? null : Number(value)
          : value === '' ? null : value;
    });

    return payload;
  }

  async function handleSubmit(event) {
    event.preventDefault();

    try {
      setSaving(true);
      setError('');

      const payload = buildPayload();

      for (const field of config.fields) {
        const value = payload[field.name];

        if (field.required && (value === null || value === '')) {
          throw new Error(`${field.label} is required.`);
        }

        if (field.type === 'number' && value !== null) {
          if (
            !Number.isFinite(value) ||
            (field.min !== undefined && value < field.min) ||
            (field.max !== undefined && value > field.max)
          ) {
            throw new Error(`Enter a valid ${field.label}.`);
          }
        }
      }

      if (editingId !== null) {
        await api.update(editingId, payload);
      } else {
        await api.create(payload);
      }

      if (!isMounted.current) return;
      setShowForm(false);
      setEditingId(null);
      setForm({ ...emptyForm });
      await loadRecords();
    } catch (err) {
      if (isMounted.current) {
        setError(err.message || 'Unable to save record.');
      }
    } finally {
      if (isMounted.current) setSaving(false);
    }
  }

  async function handleDelete(record) {
    const confirmed = window.confirm(
      `Delete this ${config.singular.toLowerCase()}? This action cannot be undone.`
    );

    if (!confirmed) return;

    try {
      setError('');
      await api.remove(record.id);
      if (!isMounted.current) return;
      await loadRecords();
    } catch (err) {
      if (isMounted.current) {
        setError(err.message || 'Unable to delete record.');
      }
    }
  }

  const summaryCards = config.summaryCards.map(card => ({
    ...card,
    value: card.calculate(records)
  }));

  return (
    <div className="dashboard-content resource-page">

      <div className="resource-breadcrumb">
        <span>Workspace</span>
        <ChevronRight size={14} />
        <strong>{config.title}</strong>
      </div>

      <div className="resource-heading">
        <div>
          <div className="resource-eyebrow">OPERATIONS MANAGEMENT</div>
          <h1>{config.title}</h1>
          <p>{config.description}</p>
        </div>

        {canMutate && <button className="primary-button" onClick={openAddForm}>
          <Plus size={17} />
          Add {config.singular}
        </button>}
      </div>

      {error && (
        <div className="resource-error">
          <AlertTriangle size={17} />
          <span>{error}</span>
          <button onClick={() => setError('')} aria-label="Dismiss error">
            <X size={16} />
          </button>
        </div>
      )}

      <section className="resource-metrics">
        {summaryCards.map((card, index) => {
          const Icon = card.icon;

          return (
            <article className={`resource-metric metric-${index + 1}`} key={card.label}>
              <div className="metric-top">
                <span>{card.label}</span>
                <div className="metric-icon">
                  <Icon size={19} />
                </div>
              </div>
              <strong>{card.value}</strong>
              <span className="metric-caption">
                Current operational records
              </span>
            </article>
          );
        })}
      </section>

      <section className="resource-table-panel">

        <div className="resource-table-heading">
          <div>
            <h2>{config.tableTitle}</h2>
            <p>View and manage your supply chain records.</p>
          </div>
          <span className="record-count">
            {filteredRecords.length} records
          </span>
        </div>

        <div className="resource-toolbar">
          <div className="resource-search">
            <Search size={17} />
            <input
              value={search}
              onChange={event => setSearch(event.target.value)}
              placeholder={`Search ${config.title.toLowerCase()}...`}
            />
            {search && (
              <button onClick={() => setSearch('')} aria-label="Clear search">
                <X size={15} />
              </button>
            )}
          </div>

          {config.statusOptions?.length > 0 && (
            <select
              className="resource-filter"
              value={statusFilter}
              onChange={event => setStatusFilter(event.target.value)}
            >
              <option value="ALL">All statuses</option>
              {config.statusOptions.map(option => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          )}

          <button
            className="refresh-button"
            onClick={loadRecords}
            disabled={loading}
            title="Refresh records"
          >
            <RefreshCw size={16} className={loading ? 'refresh-spin' : ''} />
            Refresh
          </button>
        </div>

        {loading ? (
          <div className="resource-empty">
            <RefreshCw size={22} className="refresh-spin" />
            <p>Loading records...</p>
          </div>
        ) : filteredRecords.length === 0 ? (
          <div className="resource-empty">
            <Search size={25} />
            <strong>No matching records</strong>
            <p>Try changing your search or filters.</p>
          </div>
        ) : (
          <div className="resource-table-scroll">
            <table className="resource-data-table">
              <thead>
                <tr>
                  {config.columns.map(column => (
                    <th key={column.key + column.label}>
                      {column.label}
                    </th>
                  ))}
                  {canMutate && <th className="actions-heading">ACTIONS</th>}
                </tr>
              </thead>

              <tbody>
                {filteredRecords.map(record => (
                  <tr key={record.id}>
                    {config.columns.map(column => {
                      const rawValue = record[column.key];
                      const formatted = column.format
                        ? column.format(rawValue, record)
                        : rawValue ?? '—';

                      if (column.status) {
                        const label = column.options?.find(
                          option => option.value === rawValue
                        )?.label || formatted;

                        return (
                          <td key={column.key + column.label}>
                            <span className={`status-pill ${String(rawValue || '').toLowerCase().replaceAll('_', '-')}`}>
                              <span className="status-dot" />
                              {label}
                            </span>
                          </td>
                        );
                      }

                      return (
                        <td
                          key={column.key + column.label}
                          className={column.primary ? 'resource-primary-cell' : ''}
                        >
                          {formatted}
                        </td>
                      );
                    })}

                    {canMutate && <td>
                      <div className="resource-row-actions">
                        <button
                          className="row-edit"
                          onClick={() => openEditForm(record)}
                          title="Edit record"
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          className="row-delete"
                          onClick={() => handleDelete(record)}
                          title="Delete record"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="resource-table-footer">
          Showing {filteredRecords.length} of {records.length} records
        </div>
      </section>

      {showForm && (
        <div className="resource-modal-overlay">
          <div className="resource-modal">

            <div className="resource-modal-header">
              <div>
                <span>RECORD DETAILS</span>
                <h2>
                  {editingId !== null
                    ? `Edit ${config.singular}`
                    : `Add ${config.singular}`}
                </h2>
                <p>{config.formDescription}</p>
              </div>

              <button
                className="modal-close"
                onClick={() => setShowForm(false)}
                disabled={saving}
                aria-label="Close form"
              >
                <X size={19} />
              </button>
            </div>

            <form onSubmit={handleSubmit}>
              <div className="resource-form-grid">
                {config.fields.map(field => (
                  <label className="resource-form-field" key={field.name}>
                    <span>
                      {field.label}
                      {field.required && <i>*</i>}
                    </span>

                    {field.type === 'select' ? (
                      <select
                        name={field.name}
                        value={form[field.name] ?? ''}
                        onChange={handleChange}
                        required={field.required}
                      >
                        <option value="">Select {field.label}</option>
                        {field.options.map(option => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type={field.type || 'text'}
                        name={field.name}
                        value={form[field.name] ?? ''}
                        onChange={handleChange}
                        placeholder={field.placeholder || `Enter ${field.label.toLowerCase()}`}
                        required={field.required}
                        min={field.min}
                        max={field.max}
                        step={field.step}
                      />
                    )}
                  </label>
                ))}
              </div>

              <div className="resource-modal-footer">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setShowForm(false)}
                  disabled={saving}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="primary-button"
                  disabled={saving}
                >
                  {saving ? 'Saving...' : editingId !== null ? 'Save Changes' : `Create ${config.singular}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
