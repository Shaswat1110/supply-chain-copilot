import React, { useState } from "react";

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const full = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
const percent = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 1 });
const one = new Intl.NumberFormat("en", { maximumFractionDigits: 1, minimumFractionDigits: 1 });

// Olist prices are Brazilian reais. `exact` is for tables, where the digits matter.
export function format(value, kind, exact = false) {
  if (value === null || value === undefined) return "n/a";
  const n = Number(value);
  if (kind === "percent") return percent.format(n);
  if (kind === "money") return `R$ ${(exact ? full : compact).format(n)}`;
  if (kind === "one") return one.format(n);
  return full.format(n);
}

// Every chart has a table twin, for screen readers and for reading exact values.
export function DataTable({ rows, columns }) {
  return (
    <div className="table-wrap">
      <table className="nums">
        <thead><tr>{columns.map(([, title]) => <th key={title}>{title}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>{columns.map(([key, title, kind]) => (
              <td key={title}>{kind ? format(r[key], kind, true) : r[key]}</td>
            ))}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Horizontal bars: good for names of different length, such as states and categories.
export function BarChart({ rows, label, value, kind, tone = 1 }) {
  if (!rows.length) return <p className="muted">No data.</p>;
  const largest = Math.max(...rows.map((r) => Number(r[value])), 1e-9);
  return (
    <div className={`bars tone-${tone}`} role="img" aria-label={`Bar chart of ${value} by ${label}`}>
      {rows.map((r) => (
        <div className="bar-row" key={r[label]} title={`${r[label]}: ${format(r[value], kind, true)}`}>
          <span className="bar-label">{r[label]}</span>
          <span className="bar-track">
            <span className="bar-fill" style={{ width: `${(Number(r[value]) / largest) * 100}%` }} />
          </span>
          <span className="bar-value">{format(r[value], kind)}</span>
        </div>
      ))}
    </div>
  );
}

// A line over time with a soft fill and a hover readout. Plain SVG keeps the page free of a chart library.
export function LineChart({ rows, label, value, kind, tone = 1 }) {
  const [hover, setHover] = useState(null);
  if (rows.length < 2) return <p className="muted">Not enough months to draw a line.</p>;
  const W = 600, H = 220, pad = { l: 48, r: 16, t: 14, b: 28 };
  const values = rows.map((r) => Number(r[value]));
  const top = Math.max(...values) * 1.08 || 1;
  const x = (i) => pad.l + (i / (rows.length - 1)) * (W - pad.l - pad.r);
  const y = (v) => H - pad.b - (v / top) * (H - pad.t - pad.b);
  const points = values.map((v, i) => `${x(i)},${y(v)}`).join(" ");
  const area = `${x(0)},${y(0)} ${points} ${x(rows.length - 1)},${y(0)}`;
  const ticks = [0, 0.5, 1].map((t) => t * top);
  const every = Math.ceil(rows.length / 6);

  function move(event) {
    const box = event.currentTarget.getBoundingClientRect();
    const px = ((event.clientX - box.left) / box.width) * W;
    const index = Math.round(((px - pad.l) / (W - pad.l - pad.r)) * (rows.length - 1));
    setHover(Math.min(rows.length - 1, Math.max(0, index)));
  }

  const tip = hover === null ? null : {
    text: `${rows[hover][label]}  ·  ${format(values[hover], kind, true)}`,
    cx: x(hover), cy: y(values[hover]),
  };
  const tipW = tip ? tip.text.length * 6.2 + 16 : 0;
  const tipX = tip ? Math.min(Math.max(tip.cx - tipW / 2, pad.l), W - pad.r - tipW) : 0;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={`line tone-${tone}`} role="img" aria-label={`${value} by ${label}`}
      onMouseMove={move} onMouseLeave={() => setHover(null)}>
      <defs>
        <linearGradient id="area-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--mark)" stopOpacity="0.18" />
          <stop offset="100%" stopColor="var(--mark)" stopOpacity="0" />
        </linearGradient>
      </defs>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="grid" />
          <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" className="tick">{format(t, kind)}</text>
        </g>
      ))}
      <polygon points={area} fill="url(#area-fill)" />
      <polyline points={points} className="line-path" />
      {hover === null && (
        <text x={x(rows.length - 1)} y={y(values[values.length - 1]) - 10} textAnchor="end" className="end-label">
          {format(values[values.length - 1], kind)}
        </text>
      )}
      {tip && (
        <g>
          <line x1={tip.cx} x2={tip.cx} y1={pad.t} y2={H - pad.b} className="crosshair" />
          <circle cx={tip.cx} cy={tip.cy} r="4" className="dot" />
          <rect x={tipX} y={pad.t - 6} width={tipW} height="22" rx="6" className="tip-bg" />
          <text x={tipX + 8} y={pad.t + 9} className="tip-text">{tip.text}</text>
        </g>
      )}
      {rows.map((r, i) =>
        i % every === 0 ? (
          <text key={i} x={x(i)} y={H - 8} textAnchor={x(i) > W - 40 ? "end" : x(i) < 70 ? "start" : "middle"} className="tick">{r[label]}</text>
        ) : null
      )}
    </svg>
  );
}
