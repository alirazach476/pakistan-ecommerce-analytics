"use client";

import Heatmap from "@/components/Heatmap";
import { Stacked } from "@/components/more";
import { Columns, Ranked, Trend } from "@/components/charts";
import { ChartCard, PageHeader } from "@/components/ui";
import { getAnalytics, getDashboard } from "@/lib/data";
import { compact, fmtMonth, fmtPct } from "@/lib/format";

const SHORT: Record<string, string> = { "Khyber Pakhtunkhwa": "KP", "Islamabad Capital Territory": "ICT", "Azad Jammu and Kashmir": "AJK", "Azad Kashmir": "AJK", "Gilgit-Baltistan": "GB" };

export default function SalesPage() {
  const a = getAnalytics();
  const d = getDashboard();
  const growth = a.monthly.map((m, i) => ({ month: m.month, growth: i ? m.net / a.monthly[i - 1].net - 1 : null }));
  const heatRows = a.heatmap.rows.map((r, i) => ({ category: r, ...Object.fromEntries(a.heatmap.cols.map((c, j) => [c, a.heatmap.values[i][j]])) }));

  return (
    <>
      <PageHeader title="Sales Analytics" subtitle="Revenue momentum, order mix and where each category sells." />
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Year over year" subtitle="Net revenue by calendar month, PKR" rows={a.extra.yoy}>
          <Trend data={a.extra.yoy} x="month" series={a.extra.years.map((y) => ({ key: y, name: y }))} />
        </ChartCard>
        <ChartCard title="Cumulative revenue" subtitle="Running net revenue within each year, PKR" rows={a.extra.cumulative}>
          <Trend data={a.extra.cumulative} x="month" series={a.extra.years.map((y) => ({ key: y, name: y }))} />
        </ChartCard>
        <ChartCard title="Quarterly revenue by category" subtitle="Four largest categories and the rest, gross PKR" rows={a.extra.quarterly.rows}>
          <Stacked data={a.extra.quarterly.rows} x="quarter" series={a.extra.quarterly.groups.map((g) => ({ key: g, name: g }))} />
        </ChartCard>
        <ChartCard title="Orders by weekday" rows={a.extra.weekday}>
          <Columns data={a.extra.weekday} x="day" height={300} series={[{ key: "orders", name: "Orders" }]} />
        </ChartCard>
        <ChartCard title="Monthly orders" rows={a.monthly}>
          <Columns data={a.monthly} x="month" xFormat={fmtMonth} series={[{ key: "orders", name: "Orders" }]} />
        </ChartCard>
        <ChartCard title="Average order value" subtitle="PKR per order" rows={a.monthly}>
          <Trend data={a.monthly} x="month" xFormat={fmtMonth} series={[{ key: "aov", name: "AOV" }]} />
        </ChartCard>
        <ChartCard title="Net revenue growth" subtitle="Month over month, from April 2023 (earlier months start from a very small base)" rows={growth}>
          <Columns data={growth.slice(3)} x="month" xFormat={fmtMonth} format={(v) => fmtPct(v, 0)} series={[{ key: "growth", name: "MoM growth" }]} />
        </ChartCard>
        <ChartCard title="Order value distribution" subtitle="Orders per PKR band" rows={a.order_value_hist}>
          <Columns data={a.order_value_hist} x="band" series={[{ key: "orders", name: "Orders" }]} />
        </ChartCard>
      </div>
      <ChartCard title="Category × province" subtitle="Net line revenue before refunds, PKR. Shade uses a square-root scale." rows={heatRows}>
        <Heatmap corner="Category" rows={a.heatmap.rows} cols={a.heatmap.cols.map((c) => SHORT[c] ?? c)} values={a.heatmap.values} format={compact} />
      </ChartCard>
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Top 15 products" subtitle="Gross revenue, PKR" rows={d.top_products}>
          <Ranked data={d.top_products} x="product_name" labelWidth={180} series={[{ key: "revenue", name: "Revenue" }]} />
        </ChartCard>
        <ChartCard title="Basket size" subtitle="Orders by number of line items" rows={a.basket}>
          <Columns data={a.basket} x="items" height={430} series={[{ key: "orders", name: "Orders" }]} />
        </ChartCard>
      </div>
    </>
  );
}
