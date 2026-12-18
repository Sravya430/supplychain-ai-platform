import { useEffect, useState } from 'react';
import {
  createApplicationUser, getApplicationUsers,
  setApplicationUserEnabled, updateApplicationUserRoles,
} from '../services/api';

const ROLES = ['ADMIN', 'INVENTORY_MANAGER', 'OPERATIONS_MANAGER', 'VIEWER'];

export default function AdminUsers() {
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState({ subject: '', displayName: '', email: '', role: 'VIEWER' });
  const [error, setError] = useState('');

  async function refresh() {
    try { setUsers(await getApplicationUsers()); } catch (requestError) {
      setError(requestError.message || 'Unable to load application users.');
    }
  }

  useEffect(() => {
    getApplicationUsers().then(setUsers).catch((requestError) => {
      setError(requestError.message || 'Unable to load application users.');
    });
  }, []);

  async function addUser(event) {
    event.preventDefault();
    try {
      await createApplicationUser({ ...form, roles: [form.role] });
      setForm({ subject: '', displayName: '', email: '', role: 'VIEWER' });
      setError('');
      await refresh();
    } catch (requestError) { setError(requestError.message || 'Unable to add user.'); }
  }

  async function changeRole(user, roles) {
    try { await updateApplicationUserRoles(user.id, roles); setError(''); await refresh(); }
    catch (requestError) { setError(requestError.message || 'Unable to change role.'); }
  }

  async function toggleEnabled(user) {
    try { await setApplicationUserEnabled(user.id, !user.enabled); setError(''); await refresh(); }
    catch (requestError) { setError(requestError.message || 'Unable to change account access.'); }
  }

  return <section className="panel admin-users-panel">
    <h3>Application access</h3>
    <p>Map an existing identity-provider subject to Nitisara permissions. This does not create an identity-provider account.</p>
    {error && <div className="resource-error" role="alert">{error}</div>}
    <form className="resource-form-grid" onSubmit={addUser}>
      <label className="resource-form-field"><span>OIDC subject *</span><input required value={form.subject} onChange={(event) => setForm({ ...form, subject: event.target.value })} /></label>
      <label className="resource-form-field"><span>Display name</span><input value={form.displayName} onChange={(event) => setForm({ ...form, displayName: event.target.value })} /></label>
      <label className="resource-form-field"><span>Email</span><input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
      <label className="resource-form-field"><span>Role</span><select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}>{ROLES.map((role) => <option key={role}>{role}</option>)}</select></label>
      <button className="primary-button" type="submit">Add identity mapping</button>
    </form>
    <div className="resource-table-scroll"><table className="resource-data-table">
      <thead><tr><th>Identity subject</th><th>Name</th><th>Role</th><th>Access</th></tr></thead>
      <tbody>{users.map((user) => <tr key={user.id}>
        <td>{user.subject}</td><td>{user.displayName || user.email || '—'}</td>
        <td><select multiple aria-label={`Roles for ${user.subject}`} value={user.roles} onChange={(event) => changeRole(user, Array.from(event.target.selectedOptions, (option) => option.value))}>{ROLES.map((role) => <option key={role} value={role}>{role}</option>)}</select></td>
        <td><button className="secondary-button" onClick={() => toggleEnabled(user)}>{user.enabled ? 'Disable' : 'Enable'}</button></td>
      </tr>)}</tbody>
    </table></div>
  </section>;
}
