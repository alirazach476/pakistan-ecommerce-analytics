"use client";

import {
  Bar, BarChart, Cell, Pie, PieChart, PolarAngleAxis, RadialBar, RadialBarChart, Tooltip, XAxis, YAxis,
} from "recharts";
import { axis, Frame, grid, legend, Series, tip, yAxis } from "@/components/charts";
import { compact, fmtPct } from "@/lib/format";

const color = (i: number, name?: string) => (name === "Other" ? "var(--muted)" : `var(--s${(i % 5) + 1})`);

/** Part-to-whole for up to five categories; values and shares are listed beside the ring. */
export function Donut({ data, name, value, format = compact }: {
  data: object[]; name: string; value: string; format?: (v: number) => string;
}) {
  const rows = data as Record<string, string | number>[];
  const total = rows.reduce((s, r) => s + Number(r[value]), 0);
  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="relative h-52 min-w-44 flex-1">
        <Frame height={208}>
          <PieChart>
            <Pie data={rows} dataKey={value} nameKey={name} innerRadius={62} outerRadius={92} stroke="var(--surface)" strokeWidth={2}>
              {rows.map((r, i) => <Cell key={String(r[name])} fill={color(i, String(r[name]))} />)}
            </Pie>
            <Tooltip {...tip} formatter={(v: number) => format(v)} />
          </PieChart>
        </Frame>
        <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
          <p className="text-lg font-semibold">{format(total)}</p>
          <p className="text-xs text-muted">total</p>
        </div>
      </div>
      <ul className="min-w-40 space-y-1.5 text-xs">
        {rows.map((r, i) => (
          <li key={String(r[name])} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: color(i, String(r[name])) }} />
            <span className="text-muted">{r[name]}</span>
            <span className="ml-auto pl-3 tabular-nums">{fmtPct(Number(r[value]) / total)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Gauge({ label, value, caption }: { label: string; value: number; caption: string }) {
  return (
    <div className="card !p-4 text-center">
      <p className="text-xs text-muted">{label}</p>
      <div className="relative mx-auto h-28 max-w-52">
        <Frame height={112}>
          <RadialBarChart data={[{ value }]} startAngle={180} endAngle={0} cy="80%" innerRadius="105%" outerRadius="140%">
            <PolarAngleAxis type="number" domain={[0, 1]} tick={false} />
            <RadialBar dataKey="value" cornerRadius={6} fill="var(--s1)" background={{ fill: "var(--wash)" }} />
          </RadialBarChart>
        </Frame>
        <p className="absolute inset-x-0 bottom-3 text-xl font-semibold">{fmtPct(value)}</p>
      </div>
      <p className="text-xs text-muted">{caption}</p>
    </div>
  );
}

export function Waterfall({ data }: { data: { step: string; low: number; value: number; kind: string }[] }) {
  return (
    <Frame height={300}>
      <BarChart data={data}>
        {grid}
        <XAxis dataKey="step" {...axis} minTickGap={0} />
        <YAxis tickFormatter={compact} {...yAxis} />
        <Tooltip {...tip} content={({ active, payload }) => {
          if (!active || !payload?.length) return null;
          const p = payload[0].payload as (typeof data)[number];
          return (
            <div className="rounded-lg border border-line bg-surface p-2 text-xs">
              <b>{p.step}</b><br />{p.kind === "minus" ? "−" : ""}PKR {compact(p.value)}
            </div>
          );
        }} />
        <Bar dataKey="low" stackId="w" fill="transparent" isAnimationActive={false} />
        <Bar dataKey="value" stackId="w" radius={[4, 4, 0, 0]} maxBarSize={48}>
          {data.map((d) => <Cell key={d.step} fill={d.kind === "minus" ? "var(--s2)" : "var(--s1)"} />)}
        </Bar>
      </BarChart>
    </Frame>
  );
}

export function Stacked({ data, x, series, height = 300, format = compact, horizontal = false, labelWidth = 130 }: {
  data: object[]; x: string; series: Series[]; height?: number; format?: (v: number) => string; horizontal?: boolean; labelWidth?: number;
}) {
  return (
    <Frame height={height}>
      <BarChart data={data} layout={horizontal ? "vertical" : "horizontal"}>
        {grid}
        {horizontal ? (
          <>
            <XAxis type="number" domain={[0, 1]} tickFormatter={format} {...axis} />
            <YAxis type="category" dataKey={x} width={labelWidth} tickLine={false} interval={0} />
          </>
        ) : (
          <>
            <XAxis dataKey={x} {...axis} />
            <YAxis tickFormatter={format} {...yAxis} />
          </>
        )}
        <Tooltip {...tip} formatter={(v: number) => format(v)} />
        {legend}
        {series.map((s, i) => (
          <Bar key={s.key} dataKey={s.key} name={s.name} stackId="s" fill={s.color ?? color(i, s.name)} stroke="var(--surface)" strokeWidth={1} maxBarSize={28} />
        ))}
      </BarChart>
    </Frame>
  );
}
