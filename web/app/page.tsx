"use client";

import Link from "next/link";
import { useState } from "react";
import { Tooltip, Treemap } from "recharts";
import CityMap from "@/components/CityMap";
import { Donut, Gauge, Waterfall } from "@/components/more";
import { Frame, Ranked, tip, Trend } from "@/components/charts";
import { Badge, ChartCard, Insight, PageHeader, Stat, Tabs } from "@/components/ui";
import { getAnalytics, getMl, Slice } from "@/lib/data";
import { compact, fmtMonth, fmtNum, fmtPct, fmtPkr } from "@/lib/format";

function Tile(props: { x?: number; y?: number; width?: number; height?: number; name?: string; value?: number; depth?: number }) {
  const { x = 0, y = 0, width = 0, height = 0, name = "", value = 0, depth } = props;
  if (depth !== 1) return <g />;
  const fits = width > name.length * 6.6 + 14 && height > 36;
  return (
    <g>
      <rect x={x} y={y} width={width} height={height} rx={4} fill="var(--s1)" stroke="var(--surface)" strokeWidth={2} />
      {fits && (
        <>
          <text x={x + 8} y={y + 17} fontSize={11} fill="#fff" fontWeight={600}>{name}</text>
          <text x={x + 8} y={y + 31} fontSize={11} fill="#fff">{compact(value)}</text>
        </>
      )}
    </g>
  );
}

export default function OverviewPage() {
  const a = getAnalytics();
  const ml = getMl();
  const slices = a.slices as unknown as Record<string, Slice>;
  const years = Object.keys(slices).filter((k) => k !== "all").sort();
  const [year, setYear] = useState("all");

  const s = slices[year];
  const k = s.kpis;
  const prev = year !== "all" ? slices[String(Number(year) - 1)]?.kpis : undefined;
  const monthly = a.monthly.filter((m) => year === "all" || m.month.startsWith(year));
  const change = (key: keyof typeof k) => (prev ? k[key] / prev[key] - 1 : null);
  const spark = (key: keyof (typeof monthly)[number]) => monthly.map((m) => m[key] as number | null);
  const deltaLabel = prev ? `vs ${Number(year) - 1}` : undefined;

  const topCategory = s.categories[0];
  const topCity = s.cities[0];
  const cod = s.payments.find((p) => p.payment_method === "Cash on Delivery")!;

  return (
    <>
      <PageHeader title="Executive Overview" subtitle="Marketplace performance across Pakistan, with model signals from the AI / ML Lab.">
        <Tabs onDark value={year} onChange={setYear} options={[{ value: "all", label: "All time" }, ...years.map((y) => ({ value: y, label: y }))]} />
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Net revenue" value={fmtPkr(k.net_revenue)} delta={change("net_revenue")} deltaLabel={deltaLabel} points={spark("net")} />
        <Stat label="Orders" value={fmtNum(k.total_orders)} delta={change("total_orders")} deltaLabel={deltaLabel} points={spark("orders")} />
        <Stat label="Active customers" value={fmtNum(k.total_customers)} delta={change("total_customers")} deltaLabel={deltaLabel} points={spark("customers")} />
        <Stat label="Average order value" value={fmtPkr(k.aov)} delta={change("aov")} deltaLabel={deltaLabel} points={spark("aov")} />
        <Stat label="Gross revenue" value={fmtPkr(k.gross_revenue)} delta={change("gross_revenue")} deltaLabel={deltaLabel} points={spark("gross")} />
        <Stat label="On-time delivery" value={fmtPct(k.on_time_rate)} delta={change("on_time_rate")} deltaLabel={deltaLabel} points={spark("on_time_rate")} />
        <Stat label="Return rate" value={fmtPct(k.return_rate)} delta={change("return_rate")} goodWhenUp={false} deltaLabel={deltaLabel} points={spark("return_rate")} />
        <Stat label="Cancellation rate" value={fmtPct(k.cancellation_rate)} delta={change("cancellation_rate")} goodWhenUp={false} deltaLabel={deltaLabel} points={spark("cancel_rate")} />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Gauge label="On-time delivery" value={k.on_time_rate} caption="Delivered by the promised date" />
        <Gauge label="Return rate" value={k.return_rate} caption="Share of orders returned" />
        <Gauge label="Cancellation rate" value={k.cancellation_rate} caption="Share of orders cancelled" />
        <Gauge label="Cash-on-delivery share" value={cod.transactions / k.total_orders} caption="Share of orders paid by COD" />
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <Insight title="Category concentration">
          {topCategory.category_name} generates {fmtPct(topCategory.revenue / k.gross_revenue, 0)} of gross revenue.
        </Insight>
        <Insight title="Geographic concentration">
          {topCity.city} leads with {fmtPkr(topCity.revenue)} net revenue, {fmtPct(topCity.revenue / k.net_revenue, 0)} of the total.
        </Insight>
        <Insight title="Cash on delivery">
          COD is {fmtPct(cod.transactions / k.total_orders, 0)} of orders, with {fmtPct(cod.success_rate, 0)} marked paid.
        </Insight>
      </div>

      <ChartCard title="Revenue trend" subtitle="Monthly gross and net revenue, PKR" rows={monthly}>
        <Trend area data={monthly} x="month" xFormat={fmtMonth} height={300} series={[{ key: "gross", name: "Gross" }, { key: "net", name: "Net" }]} />
      </ChartCard>

      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard title="Revenue bridge (all time)" subtitle="From gross revenue to margin after cost of goods, PKR" rows={a.extra.bridge}>
          <Waterfall data={a.extra.bridge} />
        </ChartCard>
        <ChartCard title="Payment methods" subtitle="Share of orders in the selected period" rows={s.payments}>
          <Donut data={s.payments} name="payment_method" value="transactions" />
        </ChartCard>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard title="Revenue by city" subtitle="Bubble area is net revenue. Hover or tab to a city." rows={s.cities}>
          <CityMap cities={s.cities} />
        </ChartCard>
        <div className="min-w-0 space-y-4">
          <ChartCard title="Category mix" subtitle="Tile area is gross revenue" rows={s.categories}>
            <Frame height={260}>
              <Treemap data={s.categories.map((c) => ({ name: c.category_name, value: c.revenue }))} dataKey="value" content={<Tile />} isAnimationActive={false}>
                <Tooltip {...tip} formatter={(v: number) => fmtPkr(v)} />
              </Treemap>
            </Frame>
          </ChartCard>
          <ChartCard title="Order status" subtitle="Orders by current status" rows={s.status}>
            <Ranked data={s.status} x="status" series={[{ key: "orders", name: "Orders" }]} labelWidth={80} />
          </ChartCard>
        </div>
      </div>

      <ChartCard title="Model signals" subtitle="Latest training run">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {ml.registry.map((m) => (
            <Link key={m.name} href="/ai" className="rounded-xl border border-line p-3 transition hover:bg-wash">
              <p className="text-xs text-muted">{m.name}</p>
              <p className="my-1 text-lg font-semibold">{m.metric === "MAPE" ? fmtPct(m.value) : m.value.toFixed(2)}
                <span className="ml-1 text-xs font-normal text-muted">{m.metric}</span></p>
              <Badge status={m.status} />
            </Link>
          ))}
        </div>
      </ChartCard>
    </>
  );
}
