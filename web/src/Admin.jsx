import React, { useEffect, useState } from "react";
import { api } from "./api.js";

export default function Admin({ me }) {
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [entries, setEntries] = useState([]);
  const [form, setForm] = useState({ username: "", password: "", role: "viewer" });
  const [error, setError] = useState("");

  async function load() {
    try {
      const [u, l] = await Promise.all([api("/api/users"), api("/api/log")]);
      setUsers(u.users);
      setRoles(u.roles);
      setEntries(l.entries);
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => { load(); }, []);

  async function add(event) {
    event.preventDefault();
    setError("");
    try {
      await api("/api/users", { method: "POST", body: form });
      setForm({ username: "", password: "", role: "viewer" });
      load();
    } catch (e) {
      setError(e.message);
    }
  }

  async function remove(username) {
    if (!window.confirm(`Delete ${username}? They lose access immediately.`)) return;
    setError("");
    try {
      await api(`/api/users/${encodeURIComponent(username)}`, { method: "DELETE" });
      load();
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <>
      <div className="page-head"><h1>Admin</h1><p className="muted">Manage who can sign in, and see recent activity.</p></div>
      <div className="stack">
      {error && <p className="error" role="alert">{error}</p>}
      <div className="panel">
        <h2>Users</h2>
        <table>
          <thead><tr><th>Username</th><th>Role</th><th /></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.username}>
                <td>{u.username}</td>
                <td>{u.role}</td>
                <td>{u.username !== me.username && (
                  <button className="link" onClick={() => remove(u.username)}>Delete</button>
                )}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <form onSubmit={add} className="inline-form">
          <input name="new-username" placeholder="Username" value={form.username} aria-label="Username" autoComplete="off" spellCheck={false}
            onChange={(e) => setForm({ ...form, username: e.target.value })} />
          <input name="new-password" type="password" placeholder="8+ characters…" value={form.password}
            aria-label="Password" autoComplete="new-password"
            onChange={(e) => setForm({ ...form, password: e.target.value })} />
          <select value={form.role} aria-label="Role"
            onChange={(e) => setForm({ ...form, role: e.target.value })}>
            {roles.map((r) => <option key={r}>{r}</option>)}
          </select>
          <button>Add User</button>
        </form>
      </div>
      <div className="panel">
        <h2>Recent activity</h2>
        <p className="muted small">Question text is not stored on the server. Each person's history stays in their own browser.</p>
        {entries.length === 0 ? <p className="muted">No questions asked yet.</p> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>When</th><th>User</th><th>Result</th></tr></thead>
              <tbody>
                {entries.map((e, i) => (
                  <tr key={i}>
                    <td>{new Date(e.at * 1000).toLocaleString()}</td>
                    <td>{e.username}</td>
                    <td>{e.ok ? "ok" : "failed"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      </div>
    </>
  );
}
