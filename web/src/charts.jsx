import React from "react";

const money = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

export function format(value, kind) {
  if (value === null || value === undefined) return "n/a";
  const n = Number(value);
  if (kind === "percent") return `${(n * 100).toFixed(1)}%`;
  if (kind === "money") return money.format(n);
  if (kind === "one") return n.toFixed(1);
  return n.toLocaleString("en");
}

// Horizontal bars: good for names of different length, such as states and categories.
export function BarChart({ rows, label, value, kind }) {
  if (!rows.length) return <p className="muted">No data.</p>;
  const largest = Math.max(...rows.map((r) => Number(r[value])), 1e-9);
  return (
    <div className="bars" role="img" aria-label={`Bar chart of ${value} by ${label}`}>
      {rows.map((r) => (
        <div className="bar-row" key={r[label]}>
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

// A line over time. Plain SVG keeps the page free of a chart library.
export function LineChart({ rows, label, value, kind }) {
  if (rows.length < 2) return <p className="muted">Not enough months to draw a line.</p>;
  const W = 560, H = 200, pad = { l: 44, r: 12, t: 12, b: 26 };
  const values = rows.map((r) => Number(r[value]));
  const top = Math.max(...values) * 1.05 || 1;
  const x = (i) => pad.l + (i / (rows.length - 1)) * (W - pad.l - pad.r);
  const y = (v) => H - pad.b - (v / top) * (H - pad.t - pad.b);
  const points = values.map((v, i) => `${x(i)},${y(v)}`).join(" ");
  const ticks = [0, 0.5, 1].map((t) => t * top);
  const every = Math.ceil(rows.length / 6);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="line" role="img" aria-label={`${value} by ${label}`}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="grid" />
          <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" className="tick">{format(t, kind)}</text>
        </g>
      ))}
      <polyline points={points} className="line-path" />
      {values.map((v, i) => (
        <circle key={i} cx={x(i)} cy={y(v)} r="3" className="dot">
          <title>{`${rows[i][label]}: ${format(v, kind)}`}</title>
        </circle>
      ))}
      {rows.map((r, i) =>
        i % every === 0 ? (
          <text key={i} x={x(i)} y={H - 8} textAnchor="middle" className="tick">{r[label]}</text>
        ) : null
      )}
    </svg>
  );
}
