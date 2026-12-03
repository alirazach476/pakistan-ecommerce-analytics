"use client";

import { useState } from "react";

type Node = { id: string; name: string; layer: string; tests: number; passed: number; depends_on: string[] };

const LAYERS = [["source", "Raw sources"], ["staging", "Staging"], ["intermediate", "Intermediate"], ["mart", "Marts"]] as const;
const COL = 250;
const BOX = 180;
const ROW = 30;

export default function Lineage({ nodes }: { nodes: Node[] }) {
  const [focus, setFocus] = useState<string | null>(null);
  const columns = LAYERS.map(([key]) => nodes.filter((n) => n.layer === key).sort((a, b) => a.name.localeCompare(b.name)));
  const height = Math.max(...columns.map((c) => c.length)) * ROW + 36;
  const pos = new Map<string, { x: number; y: number }>();
  columns.forEach((col, i) => {
    const offset = (height - 36 - col.length * ROW) / 2;
    col.forEach((n, j) => pos.set(n.id, { x: i * COL, y: 32 + offset + j * ROW }));
  });

  // Everything upstream and downstream of the focused node
  const related = new Set<string>();
  if (focus) {
    const walk = (id: string, next: (id: string) => string[]) =>
      next(id).forEach((n) => { if (!related.has(n)) { related.add(n); walk(n, next); } });
    walk(focus, (id) => nodes.find((n) => n.id === id)?.depends_on ?? []);
    walk(focus, (id) => nodes.filter((n) => n.depends_on.includes(id)).map((n) => n.id));
    related.add(focus);
  }
  const selected = nodes.find((n) => n.id === focus);

  return (
    <div>
      <div className="overflow-x-auto">
        <svg width={COL * 3 + BOX + 40} height={height} className="mx-auto" role="img" aria-label="dbt model lineage">
          {LAYERS.map(([key, label], i) => <text key={key} x={i * COL + 2} y={16} fontSize={12} fontWeight={600} fill="var(--ink)">{label}</text>)}
          {nodes.flatMap((n) => n.depends_on.map((d) => {
            const a = pos.get(d), b = pos.get(n.id);
            if (!a || !b) return null;
            const hot = !!focus && related.has(d) && related.has(n.id);
            const same = a.x === b.x;
            const x1 = a.x + BOX, y1 = a.y + 11, x2 = same ? b.x + BOX : b.x, y2 = b.y + 11;
            const c1 = same ? x1 + 36 : (x1 + x2) / 2;
            return <path key={`${d}>${n.id}`} d={`M${x1},${y1} C${c1},${y1} ${c1},${y2} ${x2},${y2}`} fill="none"
              stroke={hot ? "var(--s1)" : "var(--axis)"} strokeWidth={hot ? 2 : 1} opacity={focus ? (hot ? 1 : 0.12) : 0.55} />;
          }))}
          {nodes.map((n) => {
            const p = pos.get(n.id)!;
            return (
              <g key={n.id} tabIndex={0} onMouseEnter={() => setFocus(n.id)} onMouseLeave={() => setFocus(null)} onFocus={() => setFocus(n.id)}
                opacity={!focus || related.has(n.id) ? 1 : 0.3} style={{ cursor: "pointer" }}>
                <rect x={p.x + 1} y={p.y} width={BOX - 2} height={22} rx={6} fill="var(--surface)" stroke={focus === n.id ? "var(--s1)" : "var(--axis)"} strokeWidth={focus === n.id ? 2 : 1} />
                <text x={p.x + 10} y={p.y + 15} fontSize={11} fill="var(--ink)">{n.name}</text>
              </g>
            );
          })}
        </svg>
      </div>
      <p className="mt-2 text-xs text-muted">
        {selected ? `${selected.name}: ${selected.passed}/${selected.tests} tests passed · ${related.size - 1} related nodes` : "Hover or tab to a node to trace its upstream and downstream lineage."}
      </p>
    </div>
  );
}
