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

function Login({ onLogin, notice, theme, onToggleTheme }) {
  const [form, setForm] = useState({ username: "", password: "" });
  const [error, setError] = useState("");
  const [demo, setDemo] = useState(false);

  // The button only shows when this server has a public demo viewer account.
  useEffect(() => {
    api("/api/health").then((h) => setDemo(Boolean(h.demo))).catch(() => {});
  }, []);

  async function tryDemo() {
    setError("");
    try {
      onLogin(await api("/api/demo-login", { method: "POST" }));
    } catch (e) {
      setError(e.message);
    }
  }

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
    <>
      <form className="login" onSubmit={submit}>
        <h1 className="brand">SCC//OLIST</h1>
        <div className="body">
          <p className="muted">Supply Chain Copilot. Ask questions about orders and deliveries in plain English.</p>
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
          <button>Log in</button>
          {demo && (
            <>
              <div className="or" aria-hidden="true"><span>or</span></div>
              <button type="button" className="ghost" onClick={tryDemo}>Try the demo (no login)</button>
              <p className="muted small">Opens the dashboard and the Ask page, limited to a few questions an hour. Your history stays in this browser.</p>
            </>
          )}
        </div>
      </form>
      <button type="button" className="themebtn" onClick={onToggleTheme}>
        {theme === "dark" ? "light mode" : "dark mode"}
      </button>
    </>
  );
}

export default function App() {
  const [session, setSession] = useState(getSession());
  const [tab, setTab] = useState(tabFromHash());
  const [notice, setNotice] = useState("");
  const [theme, setTheme] = useState(currentTheme());
  const [draft, setDraft] = useState(null);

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

  if (!session) return <Login onLogin={login} notice={notice} theme={theme} onToggleTheme={toggleTheme} />;
  const tabs = TABS.filter(([, , role]) => RANK[session.role] >= RANK[role]);
  const current = tabs.some(([id]) => id === tab) ? tab : "dashboard";

  const canAsk = RANK[session.role] >= RANK.analyst;
  return (
    <div className="shell">
      <a className="skip" href="#main">Skip to Content</a>
      <div className="frame">
      <header className="topbar">
        <div className="brand">SCC//OLIST</div>
        {canAsk && current !== "ask" ? (
          <a className="cmdlink" href="#ask"><b aria-hidden="true">&gt;</b>ask anything about orders, sellers, delivery_</a>
        ) : <span className="spacer" />}
        <nav aria-label="Main">
          {tabs.map(([id, title]) => (
            <a key={id} href={`#${id}`} className={current === id ? "tab active" : "tab"}
              aria-current={current === id ? "page" : undefined}>
              {title}
            </a>
          ))}
        </nav>
        <div className="who">
          <strong translate="no">{session.username}</strong>
          <span>{session.username.startsWith("demo-") ? "Demo visitor" : ROLE_NAMES[session.role] || session.role}</span>
        </div>
        <button type="button" className="barbtn" onClick={toggleTheme}>{theme === "dark" ? "Light" : "Dark"}</button>
        <button type="button" className="barbtn" onClick={logout}>Log out</button>
      </header>
      <main id="main" tabIndex={-1}>
        <div hidden={current !== "dashboard"}>
          <Dashboard onAsk={canAsk ? (text, send = false) => { setDraft({ text, send }); window.location.hash = "ask"; } : null} />
        </div>
        {canAsk && <div hidden={current !== "ask"}><Ask draft={draft} /></div>}
        {current === "admin" && <Admin me={session} />}
      </main>
      </div>
    </div>
  );
}
