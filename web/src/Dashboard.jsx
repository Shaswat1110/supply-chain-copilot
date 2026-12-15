import React, { useEffect, useState } from "react";
import { api } from "./api.js";
import { BarChart, DataTable, LineChart, format } from "./charts.jsx";

const CARDS = [
  ["orders", "Orders", "count", "All orders in the dataset", 1],
  ["revenue", "Revenue", "money", "Item prices, without freight or canceled orders", 2],
  ["late_delivery_rate", "Late deliveries", "percent", "Delivered after the estimated day", 3],
  ["delivery_days", "Days to deliver", "one", "Average from purchase to delivery", 3],
  ["review_score", "Review score", "one", "Average, from 1 to 5", 1],
];

const month = new Intl.DateTimeFormat("en", { month: "short", year: "numeric", timeZone: "UTC" });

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

export default function Dashboard() {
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
      <div className="page-head">
        <h1>Overview</h1>
        {first && last && (
          <p className="muted">Orders from {month.format(new Date(first))} to {month.format(new Date(last))}</p>
        )}
      </div>
      <section className="cards">
        {CARDS.map(([key, title, kind, hint, tone]) => (
          <div className={`card tone-${tone}`} key={key}>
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
        <Panel title="Top categories by revenue" rows={data.top_categories}
          columns={[["category", "Category"], ["revenue", "Revenue", "money"]]}>
          <BarChart rows={data.top_categories} label="category" value="revenue" kind="money" tone={2} />
        </Panel>
        <Panel title="Late delivery rate by state" rows={data.late_by_state}
          note="Ten slowest states with at least 5 deliveries."
          columns={[["state", "State"], ["late_rate", "Late rate", "percent"]]}>
          <BarChart rows={data.late_by_state} label="state" value="late_rate" kind="percent" tone={3} />
        </Panel>
        <Panel title="Review scores" rows={data.review_scores}
          columns={[["score", "Score"], ["reviews", "Reviews", "count"]]}>
          <BarChart rows={data.review_scores} label="score" value="reviews" kind="count" tone={1} />
        </Panel>
      </div>
    </>
  );
}
