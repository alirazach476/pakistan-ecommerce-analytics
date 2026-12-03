"use client";

import { ReactNode, useState } from "react";
import { Area, AreaChart, ResponsiveContainer } from "recharts";

type Row = Record<string, unknown>;

export function PageHeader({ title, subtitle, children }: { title: string; subtitle: string; children?: ReactNode }) {
  return (
    <header className="hero flex flex-wrap items-end gap-4 rounded-2xl p-6 text-white">
      <div className="max-w-2xl">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-1 text-sm text-white/75">{subtitle}</p>
      </div>
      {children && <div className="ml-auto">{children}</div>}
    </header>
  );
}

export function Tabs<T extends string>({ value, options, onChange, onDark = false }: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; onDark?: boolean;
}) {
  return (
    <div className={`inline-flex flex-wrap gap-1 rounded-xl p-1 ${onDark ? "bg-white/15" : "border border-line bg-surface"}`}>
      {options.map((o) => {
        const active = o.value === value;
        const cls = onDark
          ? active ? "bg-white text-[#0b1f45]" : "text-white/85 hover:bg-white/10"
          : active ? "bg-wash font-semibold text-ink" : "text-muted hover:text-ink";
        return (
          <button key={o.value} aria-pressed={active} onClick={() => onChange(o.value)} className={`rounded-lg px-3 py-1.5 text-sm transition ${cls}`}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function toCsv(rows: Row[]) {
  const cols = Object.keys(rows[0] ?? {});
  const cell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  return [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\n");
}

export function DataTable({ rows }: { rows: Row[] }) {
  const cols = Object.keys(rows[0] ?? {}).filter((c) => typeof rows[0][c] !== "object" || rows[0][c] === null);
  const show = (v: unknown, col: string) => {
    if (typeof v !== "number") return String(v ?? "–");
    if (col.endsWith("_id") || col === "year") return String(v);
    return v.toLocaleString("en-PK", { maximumFractionDigits: Math.abs(v) >= 100 ? 0 : 4 });
  };
  return (
    <div className="max-h-80 overflow-auto">
      <table className="data">
        <thead><tr>{cols.map((c) => <th key={c}>{c.replace(/_/g, " ")}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{cols.map((c) => <td key={c}>{show(r[c], c)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export function ChartCard({ title, subtitle, rows, children, className = "" }: {
  title: string; subtitle?: string; rows?: Row[]; children: ReactNode; className?: string;
}) {
  const [table, setTable] = useState(false);
  const download = () => {
    const url = URL.createObjectURL(new Blob([toCsv(rows!)], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <section className={`card min-w-0 ${className}`}>
      <div className="mb-4 flex items-start gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
        </div>
        {rows && (
          <div className="ml-auto flex shrink-0 gap-1">
            <button className="btn" aria-pressed={table} onClick={() => setTable(!table)}>{table ? "Chart" : "Table"}</button>
            <button className="btn" onClick={download} aria-label={`Download ${title} as CSV`}>CSV</button>
          </div>
        )}
      </div>
      {table && rows ? <DataTable rows={rows} /> : children}
    </section>
  );
}

export function Stat({ label, value, delta, goodWhenUp = true, deltaLabel, points, hint }: {
  label: string; value: string; delta?: number | null; goodWhenUp?: boolean; deltaLabel?: string; points?: (number | null)[]; hint?: string;
}) {
  const good = delta != null && delta >= 0 === goodWhenUp;
  return (
    <div className="card !p-4 transition hover:-translate-y-0.5">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight">{value}</p>
      {delta != null && (
        <p className="mt-0.5 text-xs" style={{ color: good ? "var(--delta-good)" : "var(--delta-bad)" }}>
          {delta >= 0 ? "▲" : "▼"} {Math.abs(delta * 100).toFixed(1)}% <span className="text-muted">{deltaLabel}</span>
        </p>
      )}
      {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
      {points && (
        <div className="mt-2 h-9" aria-hidden>
          <ResponsiveContainer>
            <AreaChart data={points.map((v) => ({ v }))} margin={{ top: 2, bottom: 0, left: 0, right: 0 }}>
              <Area dataKey="v" type="monotone" stroke="var(--s1)" strokeWidth={2} fill="var(--s1)" fillOpacity={0.1} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

export function Insight({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-line bg-wash p-4">
      <p className="text-xs font-semibold"><span className="text-accent" aria-hidden>✦ </span>{title}</p>
      <p className="mt-1 text-sm text-muted">{children}</p>
    </div>
  );
}

const STATUS: Record<string, { color: string; icon: string }> = {
  Ready: { color: "var(--good)", icon: "●" },
  Monitor: { color: "var(--warning)", icon: "▲" },
  Rejected: { color: "var(--critical)", icon: "✕" },
  Pass: { color: "var(--good)", icon: "✓" },
  Fail: { color: "var(--critical)", icon: "✕" },
};

export function Badge({ status }: { status: string }) {
  const s = STATUS[status] ?? STATUS.Monitor;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-2 py-0.5 text-xs">
      <span style={{ color: s.color }} aria-hidden>{s.icon}</span>{status}
    </span>
  );
}
