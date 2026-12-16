import React, { useEffect, useState } from "react";
import { api } from "./api.js";
import { BarChart, DataTable, LineChart, format } from "./charts.jsx";

const CARDS = [
  ["orders", "Orders", "count", "All orders in the dataset", 1],
  ["revenue", "Revenue", "money", "Item prices, without freight or canceled orders", 2],
  ["late_delivery_rate", "Late deliveries", "percent", "Delivered after the estimated day", 3],
  ["delivery_days", "Days to deliver", "one", "Average from purchase to delivery", 1],
  ["review_score", "Review score", "one", "Average, from 1 to 5", 1],
];

const month = new Intl.DateTimeFormat("en", { month: "short", year: "numeric", timeZone: "UTC" });

const STEPS = [
  ["You ask", "Type a question like you would ask a colleague."],
  ["AI writes SQL", "A language model turns it into a database query."],
  ["The app checks it", "Only a read-only SELECT is allowed to run."],
  ["You get the answer", "Numbers, a chart, and the query so you can verify it."],
];
const TRY = [
  "Which 5 states have the highest late delivery rate?",
  "Which 5 sellers have the highest revenue?",
  "What is the refund window for damaged items?",
];

function AskBox({ onAsk }) {
  const [text, setText] = useState("");
  function submit(event) {
    event.preventDefault();
    onAsk(text.trim(), true);
    setText("");
  }
  return (
    <form className="ask askbox" onSubmit={submit}>
      <span className="prompt" aria-hidden="true">&gt;</span>
      <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} name="dashboard-question"
        autoComplete="off" aria-label="Ask a question" placeholder="Ask a question about the data…" />
      <button disabled={text.trim().length < 3}>ask</button>
    </form>
  );
}

function Intro({ orders, onAsk }) {
  return (
    <section className="intro" aria-labelledby="intro-title">
      <p className="eyebrow">Supply Chain Copilot</p>
      <h2 id="intro-title">Ask an online store's data anything, in plain English. <em>No SQL needed.</em></h2>
      <p className="lede">
        This app is connected to {format(orders, "count")} real orders from Olist, a Brazilian online marketplace:
        what people bought, what they paid, whether it arrived on time and how they rated it.
      </p>
      {onAsk && <AskBox onAsk={onAsk} />}
      <ol className="how">
        {STEPS.map(([title, text], i) => (
          <li key={title}><span>0{i + 1}</span><strong>{title}</strong><p>{text}</p></li>
        ))}
      </ol>
      {onAsk ? (
        <div className="try">
          <p className="eyebrow">Try one</p>
          {TRY.map((q) => (
            <button type="button" key={q} onClick={() => onAsk(q)}><b aria-hidden="true">&gt;</b>{q}</button>
          ))}
        </div>
      ) : (
        <p className="muted small">You are on a view-only account. Log in as an analyst to ask questions.</p>
      )}
    </section>
  );
}

function Panel({ title, note, rows, columns, children }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>{title}</h2>
        <button type="button" className="link" aria-pressed={asTable} onClick={() => setAsTable(!asTable)}>
          {asTable ? "Chart" : "Table"}
        </button>
      </div>
      {asTable ? <DataTable rows={rows} columns={columns} /> : children}
      {note && !asTable && <p className="provenance">{note}</p>}
    </section>
  );
}

function Skeleton() {
  return (
    <div aria-busy="true" aria-label="Loading dashboard">
      <div className="cards">{CARDS.map(([key]) => <div className="card skeleton" key={key} />)}</div>
      <div className="grid2">{[0, 1, 2, 3].map((i) => <div className="panel skeleton tall" key={i} />)}</div>
    </div>
  );
}

export default function Dashboard({ onAsk }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api("/api/dashboard").then(setData).catch((e) => setError(e.message));
  }, []);

  if (error) return <p className="error" role="alert">{error}</p>;
  if (!data) return <Skeleton />;
  const { first_order: first, last_order: last } = data.kpis;
  return (
    <>
      <Intro orders={data.kpis.orders} onAsk={onAsk} />
      <div className="page-head">
        <h1>The data at a glance</h1>
        {first && last && (
          <p className="muted">Orders from {month.format(new Date(first))} to {month.format(new Date(last))}</p>
        )}
      </div>
      <section className="cards">
        {CARDS.map(([key, title, kind, hint, tone]) => (
          <div className={tone === 3 ? "card alarm" : "card"} key={key}>
            <div className="card-title">{title}</div>
            <div className="card-value" translate="no">{format(data.kpis[key], kind)}</div>
            <div className="card-hint">{hint}</div>
          </div>
        ))}
      </section>
      <div className="grid2">
        <Panel title="Revenue by month" rows={data.monthly_revenue}
          note="Months with fewer than 50 orders are left out; the data starts and ends with almost empty months."
          columns={[["month", "Month"], ["revenue", "Revenue", "money"]]}>
          <LineChart rows={data.monthly_revenue} label="month" value="revenue" kind="money" tone={1} />
        </Panel>
        <Panel title="Late delivery rate by state" rows={data.late_by_state}
          note="Ten slowest states with at least 5 deliveries."
          columns={[["state", "State"], ["late_rate", "Late rate", "percent"]]}>
          <BarChart rows={data.late_by_state} label="state" value="late_rate" kind="percent" tone={3} />
        </Panel>
        <Panel title="Top categories by revenue" rows={data.top_categories}
          columns={[["category", "Category"], ["revenue", "Revenue", "money"]]}>
          <BarChart rows={data.top_categories} label="category" value="revenue" kind="money" tone={2} />
        </Panel>
        <Panel title="Review scores" rows={data.review_scores}
          columns={[["score", "Score"], ["reviews", "Reviews", "count"]]}>
          <BarChart rows={data.review_scores} label="score" value="reviews" kind="count" tone={1} />
        </Panel>
      </div>
    </>
  );
}
