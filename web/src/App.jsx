import React, { useEffect, useState } from "react";
import { api, getSession, saveSession } from "./api.js";
import Dashboard from "./Dashboard.jsx";
import Ask, { clearHistory } from "./Ask.jsx";
import { chooseTheme, currentTheme } from "./theme.js";
import Admin from "./Admin.jsx";

const RANK = { viewer: 0, analyst: 1, admin: 2 };
const ROLE_NAMES = { viewer: "Viewer", analyst: "Analyst", admin: "Administrator" };
const TABS = [
  ["dashboard", "Dashboard", "viewer"],
  ["ask", "Ask", "analyst"],
  ["admin", "Admin", "admin"],
];

function tabFromHash() {
  return window.location.hash.slice(1) || "dashboard";
}

function Login({ onLogin, notice }) {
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
      <h1 className="brand"><span className="mark" aria-hidden="true" />Supply Chain Copilot</h1>
      <p className="muted">Ask questions about orders and deliveries in plain English.</p>
      <label>Username
        <input name="username" value={form.username} autoComplete="username" spellCheck={false} required
          onChange={(e) => setForm({ ...form, username: e.target.value })} />
      </label>
      <label>Password
        <input name="password" type="password" value={form.password} autoComplete="current-password" required
          onChange={(e) => setForm({ ...form, password: e.target.value })} />
      </label>
      {notice && <p className="muted" role="status">{notice}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <button>Log In</button>
    </form>
  );
}

export default function App() {
  const [session, setSession] = useState(getSession());
  const [tab, setTab] = useState(tabFromHash());
  const [notice, setNotice] = useState("");
  const [theme, setTheme] = useState(currentTheme());

  // The tab lives in the URL, so reloads and shared links open the same page.
  useEffect(() => {
    const onHash = () => setTab(tabFromHash());
    const onEnded = () => {
      clearHistory();
      setSession(null);
      setNotice("Your session ended. Log in again to continue.");
    };
    window.addEventListener("hashchange", onHash);
    window.addEventListener("session-ended", onEnded);
    return () => {
      window.removeEventListener("hashchange", onHash);
      window.removeEventListener("session-ended", onEnded);
    };
  }, []);

  function login(next) {
    saveSession(next);
    setSession(next);
    setNotice("");
  }
  function logout() {
    clearHistory();
    saveSession(null);
    setSession(null);
  }

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    chooseTheme(next);
    setTheme(next);
  }

  if (!session) return <Login onLogin={login} notice={notice} />;
  const tabs = TABS.filter(([, , role]) => RANK[session.role] >= RANK[role]);
  const current = tabs.some(([id]) => id === tab) ? tab : "dashboard";

  return (
    <div className="shell">
      <a className="skip" href="#main">Skip to Content</a>
      <aside className="sidebar">
        <div className="brand"><span className="mark" aria-hidden="true" />Supply Chain Copilot</div>
        <nav aria-label="Main">
          {tabs.map(([id, title]) => (
            <a key={id} href={`#${id}`} className={current === id ? "tab active" : "tab"}
              aria-current={current === id ? "page" : undefined}>
              {title}
            </a>
          ))}
        </nav>
        <div className="side-foot">
          <div className="user-chip">
            <span className="avatar" aria-hidden="true">{session.username.slice(0, 1).toUpperCase()}</span>
            <span className="user-text">
              <strong translate="no">{session.username}</strong>
              <span className="role">{ROLE_NAMES[session.role] || session.role}</span>
            </span>
          </div>
          <div className="foot-actions">
            <button type="button" className="btn" onClick={toggleTheme} aria-pressed={theme === "dark"}>
              <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                {theme === "dark" ? (
                  <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>
                ) : (
                  <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
                )}
              </svg>
              {theme === "dark" ? "Light Mode" : "Dark Mode"}
            </button>
            <button type="button" className="btn" onClick={logout}>
              <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
              </svg>
              Log Out
            </button>
          </div>
        </div>
      </aside>
      <main id="main" tabIndex={-1}>
        <div hidden={current !== "dashboard"}><Dashboard /></div>
        {RANK[session.role] >= RANK.analyst && <div hidden={current !== "ask"}><Ask /></div>}
        {current === "admin" && <Admin me={session} />}
      </main>
    </div>
  );
}
