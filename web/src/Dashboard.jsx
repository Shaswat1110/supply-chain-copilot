import React, { useEffect, useState } from "react";
import { api } from "./api.js";
import { BarChart, LineChart, format } from "./charts.jsx";

const CARDS = [
  ["orders", "Orders", "count"],
  ["revenue", "Revenue", "money"],
  ["late_delivery_rate", "Late deliveries", "percent"],
  ["delivery_days", "Avg days to deliver", "one"],
  ["review_score", "Avg review (1-5)", "one"],
];

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api("/api/dashboard").then(setData).catch((e) => setError(e.message));
  }, []);

  if (error) return <p className="error" role="alert">{error}</p>;
  if (!data) return <p className="muted">Loading…</p>;
  return (
    <>
      <section className="cards">
        {CARDS.map(([key, title, kind]) => (
          <div className="card" key={key}>
            <div className="card-title">{title}</div>
            <div className="card-value">{format(data.kpis[key], kind)}</div>
          </div>
        ))}
      </section>
      <section className="grid2">
        <div className="panel">
          <h2>Revenue by month</h2>
          <LineChart rows={data.monthly_revenue} label="month" value="revenue" kind="money" />
        </div>
        <div className="panel">
          <h2>Top categories by revenue</h2>
          <BarChart rows={data.top_categories} label="category" value="revenue" kind="money" />
        </div>
        <div className="panel">
          <h2>Late delivery rate by state</h2>
          <BarChart rows={data.late_by_state} label="state" value="late_rate" kind="percent" />
        </div>
        <div className="panel">
          <h2>Review scores</h2>
          <BarChart rows={data.review_scores} label="score" value="reviews" kind="count" />
        </div>
      </section>
    </>
  );
}
