import React, { useEffect, useState } from "react";
import { api, getSession, saveSession } from "./api.js";
import Dashboard from "./Dashboard.jsx";
import Ask, { clearHistory } from "./Ask.jsx";
import { chooseTheme, currentTheme } from "./theme.js";
import Admin from "./Admin.jsx";

const RANK = { viewer: 0, analyst: 1, admin: 2 };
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
          <span className="who">{session.username} <em>{session.role}</em></span>
          <button className="link" onClick={toggleTheme} aria-pressed={theme === "dark"}>
            {theme === "dark" ? "Light Mode" : "Dark Mode"}
          </button>
          <button className="link" onClick={logout}>Log Out</button>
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
