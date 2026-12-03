"use client";

import { ReactElement } from "react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { compact } from "@/lib/format";

export const grid = <CartesianGrid stroke="var(--grid)" vertical={false} />;
export const axis = { tickLine: false, axisLine: { stroke: "var(--axis)" }, minTickGap: 16 } as const;
export const yAxis = { tickLine: false, axisLine: false, width: 52 } as const;
export const tip = {
  contentStyle: { background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 10, fontSize: 12, color: "var(--ink)" },
  itemStyle: { color: "var(--ink)", padding: 0 },
  labelStyle: { color: "var(--muted)" },
  cursor: { fill: "var(--wash)", stroke: "var(--axis)" },
};
export const legend = <Legend iconType="circle" iconSize={8} />;

export function Frame({ height = 280, children }: { height?: number; children: ReactElement }) {
  return <ResponsiveContainer width="100%" height={height}>{children}</ResponsiveContainer>;
}

export type Series = { key: string; name: string; color?: string };
type Common = { data: object[]; x: string; series: Series[]; height?: number; format?: (v: number) => string; xFormat?: (v: string) => string };

export function Trend({ data, x, series, height, format = compact, xFormat, area = false, stacked = false }: Common & { area?: boolean; stacked?: boolean }) {
  const Chart = area ? AreaChart : LineChart;
  return (
    <Frame height={height}>
      <Chart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
        {grid}
        <XAxis dataKey={x} tickFormatter={xFormat} {...axis} />
        <YAxis tickFormatter={format} {...yAxis} />
        <Tooltip {...tip} formatter={(v: number) => format(v)} labelFormatter={xFormat} />
        {series.length > 1 && (stacked
          // stacked fills use a surface-coloured stroke as the spacer, so legend swatches are set explicitly
          ? <Legend iconSize={8} payload={series.map((s, i) => ({ value: s.name, type: "circle" as const, color: s.color ?? `var(--s${i + 1})` }))} />
          : legend)}
        {series.map((s, i) => {
          const color = s.color ?? `var(--s${i + 1})`;
          return area ? (
            <Area key={s.key} dataKey={s.key} name={s.name} type="monotone" stackId={stacked ? "a" : undefined}
              stroke={stacked ? "var(--surface)" : color} strokeWidth={2} fill={color} fillOpacity={stacked ? 1 : 0.1} />
          ) : (
            <Line key={s.key} dataKey={s.key} name={s.name} type="monotone" stroke={color} strokeWidth={2} dot={false} />
          );
        })}
      </Chart>
    </Frame>
  );
}

export function Columns({ data, x, series, height, format = compact, xFormat }: Common) {
  return (
    <Frame height={height}>
      <BarChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 0 }} barGap={2}>
        {grid}
        <XAxis dataKey={x} tickFormatter={xFormat} {...axis} />
        <YAxis tickFormatter={format} {...yAxis} />
        <Tooltip {...tip} formatter={(v: number) => format(v)} labelFormatter={xFormat} />
        {series.length > 1 && legend}
        {series.map((s, i) => <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color ?? `var(--s${i + 1})`} radius={[4, 4, 0, 0]} maxBarSize={24} />)}
      </BarChart>
    </Frame>
  );
}

export function Ranked({ data, x, series, height, format = compact, labelWidth = 130 }: Common & { labelWidth?: number }) {
  return (
    <Frame height={height ?? Math.max(180, data.length * 26 + 40)}>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 12, bottom: 0, left: 0 }}>
        <CartesianGrid stroke="var(--grid)" horizontal={false} />
        <XAxis type="number" tickFormatter={format} {...axis} />
        <YAxis type="category" dataKey={x} width={labelWidth} tickLine={false} axisLine={{ stroke: "var(--axis)" }} interval={0} />
        <Tooltip {...tip} formatter={(v: number) => format(v)} />
        {series.length > 1 && legend}
        {series.map((s, i) => <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color ?? `var(--s${i + 1})`} radius={[0, 4, 4, 0]} maxBarSize={18} />)}
      </BarChart>
    </Frame>
  );
}
