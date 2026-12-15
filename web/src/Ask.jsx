import React, { useState } from "react";
import { api } from "./api.js";
import { BarChart, format } from "./charts.jsx";

const EXAMPLES = [
  "Which 5 states have the highest late delivery rate?",
  "What was revenue by month?",
  "What is the refund window for damaged items?",
];
const HISTORY_KEY = "copilot-history";
const KEEP = 12;

export function clearHistory() {
  sessionStorage.removeItem(HISTORY_KEY);
}

function loadHistory() {
  try {
    return JSON.parse(sessionStorage.getItem(HISTORY_KEY)) || [];
  } catch {
    return [];
  }
}

function saveHistory(items) {
  try {
    sessionStorage.setItem(HISTORY_KEY, JSON.stringify(items));
  } catch {
    // Storage full or blocked: history just lasts until the next reload.
  }
}

// Rank unordered categories by size; keep dates and scores in the order the query gave.
function barRows(rows) {
  const items = rows.map((r) => ({ name: String(r[0]), value: Number(r[1]) }));
  const ordered = items.every((i) => /^\d{4}(-\d{2})?/.test(i.name) || /^\d+$/.test(i.name));
  return ordered ? items : [...items].sort((a, b) => b.value - a.value);
}

function Result({ item, open }) {
  const { result, error } = item;
  if (error) return <p className="error" role="alert">{error}</p>;
  const twoColumns = result.columns?.length === 2 && result.rows.length > 1 &&
    result.rows.every((r) => r[1] !== null && !Number.isNaN(Number(r[1])));
  const by = result.model ? ` by ${result.model}` : "";
  return (
    <>
      {result.answer && <p className="answer">{result.answer}</p>}
      {result.explanation && <p>{result.explanation}</p>}
      {result.error && (
        <p className="error">The query failed: {result.error}. Try rephrasing the question with the table or measure you mean.</p>
      )}
      {result.sql && (
        <details open={open}>
          <summary>SQL</summary>
          <pre>{result.sql}</pre>
        </details>
      )}
      {twoColumns && (
        <BarChart rows={barRows(result.rows)} label="name" value="value" kind="count" />
      )}
      {result.columns?.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead><tr>{result.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
            <tbody>
              {result.rows.map((row, i) => (
                <tr key={i}>{row.map((cell, j) => (
                  <td key={j} className={typeof cell === "number" ? "num" : undefined}>
                    {cell === null ? "" : typeof cell === "number" ? format(cell, "count", true) : String(cell)}
                  </td>
                ))}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {result.truncated && <p className="muted">Only the first rows are shown.</p>}
      {result.sources?.length > 0 && (
        <>
          <h3>Sources</h3>
          <ul>{result.sources.map((s) => <li key={s}>{s}</li>)}</ul>
        </>
      )}
      <p className="provenance">
        {result.sql && `SQL written${by}, then run read-only on the database. The numbers come from the database, not from the model.`}
        {result.sources?.length > 0 && `Answer written${by} from the cited sections only.`}
      </p>
    </>
  );
}

export default function Ask() {
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState(loadHistory);

  function update(next) {
    setHistory(next);
    saveHistory(next);
  }

  async function submit(event) {
    event.preventDefault();
    const asked = question.trim();
    setBusy(true);
    let item;
    try {
      item = { id: Date.now(), question: asked, result: await api("/api/ask", { method: "POST", body: { question: asked } }) };
    } catch (e) {
      item = { id: Date.now(), question: asked, error: e.message };
    }
    update([item, ...history].slice(0, KEEP));
    setQuestion("");
    setBusy(false);
  }

  return (
    <>
      <form onSubmit={submit} className="ask">
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="e.g. Which 5 states have the most late orders…"
          maxLength={500}
          name="question"
          autoComplete="off"
          aria-label="Question"
        />
        <button disabled={busy || question.trim().length < 3}>{busy ? "Working…" : "Ask"}</button>
      </form>
      <p className="muted examples">
        Try:{" "}
        {EXAMPLES.map((text) => (
          <button type="button" className="link" key={text} onClick={() => setQuestion(text)}>{text}</button>
        ))}
      </p>
      <div aria-live="polite">
        {busy && <p className="muted" role="status">Asking the model to write SQL, then running it…</p>}
        {history.map((item, index) => (
          <section className="panel" key={item.id}>
            <h2 className="asked">{item.question}</h2>
            <Result item={item} open={index === 0} />
          </section>
        ))}
      </div>
      {history.length > 0 && (
        <p className="muted"><button type="button" className="link" onClick={() => update([])}>Clear History</button></p>
      )}
    </>
  );
}
