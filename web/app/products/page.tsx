"use client";

import { CartesianGrid, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from "recharts";
import { axis, Frame, Ranked, tip, yAxis } from "@/components/charts";
import { ChartCard, DataTable, PageHeader } from "@/components/ui";
import { getAnalytics, getDashboard } from "@/lib/data";
import { compact, fmtPct } from "@/lib/format";

export default function ProductsPage() {
  const a = getAnalytics();
  const d = getDashboard();
  const cats = a.slices.all.categories;
  const byMargin = [...cats].sort((x, y) => y.margin - x.margin);
  const byRate = [...cats].sort((x, y) => y.margin_pct - x.margin_pct);

  return (
    <>
      <PageHeader title="Products & Sellers" subtitle="Profitability by category, top products and seller quality." />
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Gross margin by category" subtitle="Net revenue after refunds minus cost of goods, PKR" rows={byMargin}>
          <Ranked data={byMargin} x="category_name" series={[{ key: "margin", name: "Margin" }]} />
        </ChartCard>
        <ChartCard title="Margin rate by category" subtitle="Margin as a share of net revenue" rows={byRate}>
          <Ranked data={byRate} x="category_name" format={(v) => fmtPct(v, 0)} series={[{ key: "margin_pct", name: "Margin rate" }]} />
        </ChartCard>
      </div>
      <ChartCard title="Seller revenue vs return rate" subtitle="Top 20 sellers" rows={d.sellers}>
        <Frame height={340}>
          <ScatterChart margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--grid)" />
            <XAxis type="number" dataKey="seller_revenue" name="Revenue" domain={["auto", "auto"]} tickFormatter={compact} {...axis} />
            <YAxis type="number" dataKey="seller_return_rate" name="Return rate" domain={["auto", "auto"]} tickFormatter={(v) => fmtPct(v)} {...yAxis} />
            <Tooltip {...tip} content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const p = payload[0].payload as (typeof d.sellers)[number];
              return (
                <div className="rounded-lg border border-line bg-surface p-2 text-xs">
                  <b>{p.seller_name}</b><br />Revenue {compact(p.seller_revenue)}<br />Return rate {fmtPct(p.seller_return_rate)}<br />Tier {p.seller_tier}
                </div>
              );
            }} />
            <Scatter data={d.sellers} fill="var(--s1)" stroke="var(--surface)" strokeWidth={2} />
          </ScatterChart>
        </Frame>
      </ChartCard>
      <ChartCard title="Top products">
        <DataTable rows={d.top_products} />
      </ChartCard>
    </>
  );
}
