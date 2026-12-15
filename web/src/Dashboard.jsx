import React, { useEffect, useState } from "react";
import { api } from "./api.js";
import { BarChart, DataTable, LineChart, format } from "./charts.jsx";

const CARDS = [
  ["orders", "Orders", "count"],
  ["revenue", "Revenue", "money"],
  ["late_delivery_rate", "Late deliveries", "percent"],
  ["delivery_days", "Avg days to deliver", "one"],
  ["review_score", "Avg review (1-5)", "one"],
];

function Panel({ title, rows, columns, children }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <div className="panel">
      <div className="panel-head">
        <h2>{title}</h2>
        <button type="button" className="link" aria-pressed={asTable} onClick={() => setAsTable(!asTable)}>
          {asTable ? "Show Chart" : "Show Table"}
        </button>
      </div>
      {asTable ? <DataTable rows={rows} columns={columns} /> : children}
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
  if (!data) return <p className="muted" role="status">Loading…</p>;
  return (
    <>
      <section className="cards">
        {CARDS.map(([key, title, kind]) => (
          <div className="card" key={key}>
            <div className="card-title">{title}</div>
            <div className="card-value" translate="no">{format(data.kpis[key], kind)}</div>
          </div>
        ))}
      </section>
      <section className="grid2">
        <Panel title="Revenue by Month" rows={data.monthly_revenue}
          columns={[["month", "Month"], ["revenue", "Revenue", "money"]]}>
          <LineChart rows={data.monthly_revenue} label="month" value="revenue" kind="money" />
          <p className="provenance">Months with fewer than 50 orders are left out; the data starts and ends with almost empty months.</p>
        </Panel>
        <Panel title="Top Categories by Revenue" rows={data.top_categories}
          columns={[["category", "Category"], ["revenue", "Revenue", "money"]]}>
          <BarChart rows={data.top_categories} label="category" value="revenue" kind="money" />
        </Panel>
        <Panel title="Late Delivery Rate by State" rows={data.late_by_state}
          columns={[["state", "State"], ["late_rate", "Late rate", "percent"]]}>
          <BarChart rows={data.late_by_state} label="state" value="late_rate" kind="percent" />
        </Panel>
        <Panel title="Review Scores" rows={data.review_scores}
          columns={[["score", "Score"], ["reviews", "Reviews", "count"]]}>
          <BarChart rows={data.review_scores} label="score" value="reviews" kind="count" />
        </Panel>
      </section>
    </>
  );
}
