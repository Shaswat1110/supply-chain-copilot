import React, { useState } from "react";
import { api, getSession, saveSession } from "./api.js";
import Dashboard from "./Dashboard.jsx";
import Ask from "./Ask.jsx";
import Admin from "./Admin.jsx";

const RANK = { viewer: 0, analyst: 1, admin: 2 };

function Login({ onLogin }) {
  const [form, setForm] = useState({ username: "", password: "" });
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    setError("");
    try {
      onLogin(await api("/api/login", { method: "POST", body: form }));
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <form className="login panel" onSubmit={submit}>
      <h1>Supply Chain Copilot</h1>
      <label>Username
        <input value={form.username} autoComplete="username"
          onChange={(e) => setForm({ ...form, username: e.target.value })} />
      </label>
      <label>Password
        <input type="password" value={form.password} autoComplete="current-password"
          onChange={(e) => setForm({ ...form, password: e.target.value })} />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button>Log in</button>
    </form>
  );
}

export default function App() {
  const [session, setSession] = useState(getSession());
  const [tab, setTab] = useState("dashboard");

  function login(next) {
    saveSession(next);
    setSession(next);
    setTab("dashboard");
  }
  function logout() {
    saveSession(null);
    setSession(null);
  }

  if (!session) return <Login onLogin={login} />;
  const tabs = [
    ["dashboard", "Dashboard", "viewer"],
    ["ask", "Ask", "analyst"],
    ["admin", "Admin", "admin"],
  ].filter(([, , role]) => RANK[session.role] >= RANK[role]);

  return (
    <div className="shell">
      <header>
        <strong>Supply Chain Copilot</strong>
        <nav>
          {tabs.map(([id, title]) => (
            <button key={id} className={tab === id ? "tab active" : "tab"} onClick={() => setTab(id)}>
              {title}
            </button>
          ))}
        </nav>
        <span className="who">{session.username} ({session.role})</span>
        <button className="link" onClick={logout}>Log out</button>
      </header>
      <main>
        {tab === "dashboard" && <Dashboard />}
        {tab === "ask" && <Ask />}
        {tab === "admin" && <Admin me={session} />}
      </main>
    </div>
  );
}
