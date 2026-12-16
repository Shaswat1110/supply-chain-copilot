import React, { useEffect, useState } from "react";
import { api } from "./api.js";
import { BarChart, format } from "./charts.jsx";

const SUGGESTIONS = [
  ["Delivery", "Which 5 states have the highest late delivery rate?"],
  ["Revenue", "What was revenue in each month?"],
  ["Sellers", "Which 5 sellers have the highest revenue?"],
  ["Policy", "What is the refund window for damaged items?"],
];
const HISTORY_KEY = "copilot-history";
const KEEP = 12;

// History lives only in this browser (local storage). The server never receives or keeps it.
export function clearHistory() {
  localStorage.removeItem(HISTORY_KEY);
  sessionStorage.removeItem(HISTORY_KEY);  // from earlier versions
}

function loadHistory() {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY)) || [];
  } catch {
    return [];
  }
}

function saveHistory(items) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(items));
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

const RATE_COLUMN = /rate|share|ratio|percent|pct/i;

// A fraction in a column called "rate" or "share" reads better as a percentage.
function isRate(name, values) {
  return RATE_COLUMN.test(name) && values.every((v) => typeof v === "number" && v >= 0 && v <= 1);
}

const KEYWORDS = /\b(SELECT|DISTINCT|AS|FROM|LEFT JOIN|INNER JOIN|JOIN|ON|WHERE|AND|OR|NOT|IS|NULL|GROUP BY|ORDER BY|HAVING|DESC|ASC|LIMIT|WITH|CASE|WHEN|THEN|ELSE|END)\b/gi;

function Sql({ text }) {
  // split() with a capturing group puts the keywords at the odd indexes.
  return <pre>{text.split(KEYWORDS).map((part, i) => (i % 2 ? <span className="kw" key={i}>{part}</span> : part))}</pre>;
}

// What actually happened to this question, built only from what the server returned.
function steps(result) {
  const lines = [];
  if (result.sources?.length > 0) {
    lines.push(["ok", "recognised a policy question"], ["ok", `searched the documents, ${result.sources.length} sections found`]);
    if (result.answer) lines.push(["ok", `answer written${result.model ? ` by ${result.model}` : ""} from those sections`]);
  } else if (result.sql) {
    lines.push(["ok", `SQL written${result.model ? ` by ${result.model}` : ""}`]);
    if (result.attempts > 1) lines.push(["ok", `took ${result.attempts} attempts`]);
    if (result.error) lines.push(["err", result.error]);
    else {
      lines.push(["ok", "safety check: single SELECT"], ["ok", "executed on read-only database"]);
      const n = result.rows.length;
      lines.push(["ok", `${n} ${n === 1 ? "row" : "rows"} returned${result.truncated ? " (truncated)" : ""}`]);
    }
  } else {
    lines.push(["--", "no query was run"]);
  }
  return lines;
}

function Log({ result }) {
  return (
    <ul className="log">
      {steps(result).map(([state, text], i) => (
        <li key={i} className={state === "err" ? "bad" : undefined}><b>{state}</b><span>{text}</span></li>
      ))}
    </ul>
  );
}

function Result({ item, open }) {
  const { result, error } = item;
  if (error) return <div className="panel"><p className="error" role="alert">{error}</p></div>;
  const columns = result.columns || [];
  const twoColumns = columns.length === 2 && result.rows.length > 1 &&
    result.rows.every((r) => r[1] !== null && !Number.isNaN(Number(r[1])));
  const rateColumns = columns.map((c, i) => isRate(c, result.rows.map((r) => r[i])));
  const stat = columns.length === 1 && result.rows.length === 1 && typeof result.rows[0][0] === "number";
  return (
    <div className="split">
      <div className="panel">
        {result.sql ? (
          <details open={open}>
            <summary>Query</summary>
            <Sql text={result.sql} />
          </details>
        ) : null}
        <Log result={result} />
      </div>
      <div className="panel">
        <h3>{result.sources?.length > 0 ? "Answer" : "Result"}</h3>
        {result.answer && <p className="answer">{result.answer}</p>}
        {result.explanation && <p className="explanation">{result.explanation}</p>}
        {result.error && <p className="error">The query failed. Try rephrasing the question with the table or measure you mean.</p>}
        {stat && (
          <p className="stat" translate="no">
            {format(result.rows[0][0], rateColumns[0] ? "percent" : "count", true)}
            {/^[a-z_ ]+$/i.test(columns[0]) && <span>{columns[0].replace(/_/g, " ")}</span>}
          </p>
        )}
        {twoColumns && (
          <BarChart rows={barRows(result.rows)} label="name" value="value" kind={rateColumns[1] ? "percent" : "count"} />
        )}
        {columns.length > 0 && !stat && (
          <div className="table-wrap">
            <table>
              <thead><tr>{columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
              <tbody>
                {result.rows.map((row, i) => (
                  <tr key={i}>{row.map((cell, j) => (
                    <td key={j} className={typeof cell === "number" ? "num" : undefined}>
                      {cell === null ? "" : typeof cell === "number" ? format(cell, rateColumns[j] ? "percent" : "count", true) : String(cell)}
                    </td>
                  ))}</tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {result.sources?.length > 0 && (
          <>
            <h3>Sources</h3>
            <ul>{result.sources.map((s) => <li key={s}>{s}</li>)}</ul>
          </>
        )}
        {result.sql && !result.error && (
          <p className="provenance">The numbers come from the database, not from the model.</p>
        )}
      </div>
    </div>
  );
}

export default function Ask({ draft }) {
  const [question, setQuestion] = useState("");
  // From the Overview page: a suggested question lands in the box, a typed one is sent straight away.
  useEffect(() => {
    if (!draft) return;
    if (draft.send && !busy) run(draft.text);
    else setQuestion(draft.text);
  }, [draft]);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState(loadHistory);

  function update(next) {
    setHistory(next);
    saveHistory(next);
  }

  function submit(event) {
    event.preventDefault();
    run(question.trim());
  }

  async function run(asked) {
    setQuestion("");
    setBusy(true);
    let item;
    try {
      item = { id: Date.now(), question: asked, result: await api("/api/ask", { method: "POST", body: { question: asked } }) };
    } catch (e) {
      item = { id: Date.now(), question: asked, error: e.message };
    }
    update([item, ...loadHistory()].slice(0, KEEP));
    setBusy(false);
  }

  return (
    <>
      <div className="page-head"><h1>Ask</h1><p className="muted">Plain-English questions, answered with SQL you can read.</p></div>
      <form onSubmit={submit} className="ask">
        <span className="prompt" aria-hidden="true">&gt;</span>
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
      {history.length === 0 && !busy && (
        <div className="suggestions">
          <p className="muted">Ask about orders, delivery, sellers or policies. Your questions and history stay in this browser. Start with one of these:</p>
          <div className="suggestion-grid">
            {SUGGESTIONS.map(([topic, text]) => (
              <button type="button" className="suggestion" key={text} onClick={() => setQuestion(text)}>
                <span>{topic}</span>
                {text}
              </button>
            ))}
          </div>
        </div>
      )}
      <div aria-live="polite">
        {busy && <p className="working" role="status">Asking the model to write SQL, then running it…</p>}
        {history.map((item, index) => (
          <section className="run" key={item.id}>
            <h2 className="asked"><b aria-hidden="true">&gt;</b>{item.question}</h2>
            <Result item={item} open={index === 0} />
          </section>
        ))}
      </div>
      {history.length > 0 && (
        <p className="history-foot">
          <button type="button" className="link" onClick={() => update([])}>Clear History</button>
          {" "}Saved in this browser only. The server keeps who asked and whether it worked, not what you asked.
        </p>
      )}
    </>
  );
}
