import React, { useState } from "react";
import { api } from "./api.js";
import { BarChart, format } from "./charts.jsx";

const EXAMPLES = [
  "Which 5 states have the highest late delivery rate?",
  "What was revenue by month?",
  "What is the refund window for damaged items?",
];

export default function Ask() {
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setResult(null);
    try {
      setResult(await api("/api/ask", { method: "POST", body: { question } }));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const twoColumns = result?.columns?.length === 2 && result.rows.length > 1 &&
    result.rows.every((r) => r[1] !== null && !Number.isNaN(Number(r[1])));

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
        <button disabled={busy || question.trim().length < 3}>{busy ? "Writing SQL and running it…" : "Ask"}</button>
      </form>
      <p className="muted">
        Try:{" "}
        {EXAMPLES.map((text) => (
          <button type="button" className="link" key={text} onClick={() => setQuestion(text)}>{text}</button>
        ))}
      </p>
      {error && <p className="error" role="alert">{error}</p>}
      <div aria-live="polite">
      {result && (
        <div className="panel">
          {result.answer && <p className="answer">{result.answer}</p>}
          {result.explanation && <p>{result.explanation}</p>}
          {result.error && <p className="error">The query failed: {result.error}. Try rephrasing the question with the table or measure you mean.</p>}
          {result.sql && <pre>{result.sql}</pre>}
          {twoColumns && (
            <BarChart
              rows={result.rows.map((r) => ({ name: String(r[0]), value: Number(r[1]) }))}
              label="name"
              value="value"
              kind="count"
            />
          )}
          {result.columns?.length > 0 && (
            <div className="table-wrap">
              <table>
                <thead><tr>{result.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
                <tbody>
                  {result.rows.map((row, i) => (
                    <tr key={i}>{row.map((cell, j) => (
                      <td key={j} className={typeof cell === "number" ? "num" : undefined}>{cell === null ? "" : typeof cell === "number" ? format(cell, "count", true) : String(cell)}</td>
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
        </div>
      )}
      </div>
    </>
  );
}
