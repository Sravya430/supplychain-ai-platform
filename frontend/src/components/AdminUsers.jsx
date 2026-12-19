import { useEffect, useState } from 'react';
import {
  createApplicationUser, getApplicationUsers,
  setApplicationUserEnabled, updateApplicationUserRoles,
} from '../services/api';

const ROLES = ['ADMIN', 'INVENTORY_MANAGER', 'OPERATIONS_MANAGER', 'VIEWER'];

export default function AdminUsers() {
  const [users, setUsers] = useState([]);
  const [draftRoles, setDraftRoles] = useState({});
  const [form, setForm] = useState({ subject: '', displayName: '', email: '', role: 'VIEWER' });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function refresh() {
    try {
      const list = await getApplicationUsers();
      setUsers(list);
      setDraftRoles(Object.fromEntries(list.map((user) => [user.id, [...(user.roles || [])]])));
    } catch (requestError) {
      setError(requestError.message || 'Unable to load application users.');
    }
  }

  useEffect(() => {
    getApplicationUsers()
      .then((list) => {
        setUsers(list);
        setDraftRoles(Object.fromEntries(list.map((user) => [user.id, [...(user.roles || [])]])));
      })
      .catch((requestError) => {
        setError(requestError.message || 'Unable to load application users.');
      });
  }, []);

  async function addUser(event) {
    event.preventDefault();
    try {
      await createApplicationUser({ ...form, roles: [form.role] });
      setForm({ subject: '', displayName: '', email: '', role: 'VIEWER' });
      setError('');
      setNotice('Identity mapping created.');
      await refresh();
    } catch (requestError) {
      setNotice('');
      setError(requestError.message || 'Unable to add user.');
    }
  }

  function toggleDraftRole(userId, role) {
    setDraftRoles((current) => {
      const existing = current[userId] || [];
      const next = existing.includes(role)
        ? existing.filter((value) => value !== role)
        : [...existing, role];
      return { ...current, [userId]: next };
    });
  }

  async function saveRoles(user) {
    const selected = draftRoles[user.id] || [];
    if (selected.length === 0) {
      setNotice('');
      setError('Select at least one role before saving.');
      return;
    }
    try {
      await updateApplicationUserRoles(user.id, selected);
      setError('');
      setNotice(`Roles updated for ${user.displayName || user.subject}.`);
      await refresh();
    } catch (requestError) {
      setNotice('');
      setError(requestError.message || 'Unable to change role.');
    }
  }

  async function toggleEnabled(user) {
    try {
      await setApplicationUserEnabled(user.id, !user.enabled);
      setError('');
      setNotice(`${user.displayName || user.subject} ${user.enabled ? 'disabled' : 'enabled'}.`);
      await refresh();
    } catch (requestError) {
      setNotice('');
      setError(requestError.message || 'Unable to change account access.');
    }
  }

  return (
    <section className="panel admin-users-panel">
      <h3>Application access</h3>
      <p>Map an existing identity-provider subject to Nitisara permissions. This does not create an identity-provider account.</p>
      {error && <div className="resource-error" role="alert">{error}</div>}
      {notice && <div className="inventory-success" role="status">{notice}</div>}
      <form className="resource-form-grid" onSubmit={addUser}>
        <label className="resource-form-field"><span>OIDC subject *</span><input required maxLength={255} value={form.subject} onChange={(event) => setForm({ ...form, subject: event.target.value })} /></label>
        <label className="resource-form-field"><span>Display name</span><input maxLength={200} value={form.displayName} onChange={(event) => setForm({ ...form, displayName: event.target.value })} /></label>
        <label className="resource-form-field"><span>Email</span><input type="email" maxLength={320} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
        <label className="resource-form-field"><span>Role</span><select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}>{ROLES.map((role) => <option key={role}>{role}</option>)}</select></label>
        <button className="primary-button" type="submit">Add identity mapping</button>
      </form>
      <div className="resource-table-scroll">
        <table className="resource-data-table">
          <thead><tr><th>Identity subject</th><th>Name</th><th>Roles</th><th>Access</th></tr></thead>
          <tbody>
            {users.map((user) => {
              const selected = draftRoles[user.id] || user.roles || [];
              return (
                <tr key={user.id}>
                  <td>{user.subject}</td>
                  <td>{user.displayName || user.email || '—'}</td>
                  <td>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                      {ROLES.map((role) => (
                        <label key={role} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.78rem' }}>
                          <input
                            type="checkbox"
                            checked={selected.includes(role)}
                            onChange={() => toggleDraftRole(user.id, role)}
                          />
                          {role}
                        </label>
                      ))}
                      <button type="button" className="secondary-button" onClick={() => saveRoles(user)}>
                        Save roles
                      </button>
                    </div>
                  </td>
                  <td>
                    <button type="button" className="secondary-button" onClick={() => toggleEnabled(user)}>
                      {user.enabled ? 'Disable' : 'Enable'}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
