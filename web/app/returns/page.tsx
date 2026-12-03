"use client";

import Heatmap from "@/components/Heatmap";
import { Columns, Ranked, Trend } from "@/components/charts";
import { Donut, Stacked } from "@/components/more";
import { ChartCard, PageHeader } from "@/components/ui";
import { getAnalytics, getDashboard } from "@/lib/data";
import { fmtMonth, fmtPct } from "@/lib/format";

export default function ReturnsPage() {
  const a = getAnalytics();
  const d = getDashboard();
  const pay = a.slices.all.payments;
  const rm = a.extra.return_matrix;
  const matrixRows = rm.rows.map((r, i) => ({ category: r, ...Object.fromEntries(rm.cols.map((c, j) => [c, rm.values[i][j]])) }));

  return (
    <>
      <PageHeader title="Returns & Payments" subtitle="Why orders come back and how customers pay." />
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Returns by reason" rows={d.returns}>
          <Ranked data={d.returns} x="return_reason" series={[{ key: "returns", name: "Returns" }]} />
        </ChartCard>
        <ChartCard title="Refund amount by reason" subtitle="PKR" rows={d.returns}>
          <Ranked data={d.returns} x="return_reason" series={[{ key: "refund_amount", name: "Refunds" }]} />
        </ChartCard>
      </div>
      <ChartCard title="Payment method mix over time" subtitle="Orders per month, stacked" rows={a.payment_trend.rows}>
        <Trend area stacked data={a.payment_trend.rows} x="month" xFormat={fmtMonth} height={320}
          series={a.payment_trend.methods.map((m) => ({ key: m, name: m }))} />
      </ChartCard>
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Orders by payment method" rows={pay}>
          <Ranked data={pay} x="payment_method" series={[{ key: "transactions", name: "Orders" }]} />
        </ChartCard>
        <ChartCard title="Share marked paid" subtitle="By payment method" rows={pay}>
          <Ranked data={pay} x="payment_method" format={(v) => fmtPct(v, 0)} series={[{ key: "success_rate", name: "Paid share" }]} />
        </ChartCard>
        <ChartCard title="Return rate over time" rows={a.monthly}>
          <Trend data={a.monthly} x="month" xFormat={fmtMonth} format={(v) => fmtPct(v)} series={[{ key: "return_rate", name: "Return rate" }]} />
        </ChartCard>
        <ChartCard title="Monthly refunds" subtitle="PKR, by order month" rows={a.monthly}>
          <Trend area data={a.monthly} x="month" xFormat={fmtMonth} series={[{ key: "refunds", name: "Refunds" }]} />
        </ChartCard>
      </div>
      <ChartCard title="Return reasons by category" subtitle="Number of returns. Shade uses a square-root scale." rows={matrixRows}>
        <Heatmap corner="Category" rows={rm.rows} cols={rm.cols} values={rm.values} format={(v) => v.toLocaleString()} />
      </ChartCard>
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Return status" rows={a.extra.return_status}>
          <Donut data={a.extra.return_status} name="status" value="returns" />
        </ChartCard>
        <ChartCard title="Days from delivery to return" rows={a.extra.return_lag}>
          <Columns data={a.extra.return_lag} x="days" height={230} series={[{ key: "returns", name: "Returns" }]} />
        </ChartCard>
      </div>
      <ChartCard title="Payment status by method" subtitle="Share of orders" rows={a.extra.payment_status.rows}>
        <Stacked horizontal data={a.extra.payment_status.rows} x="payment_method" format={(v) => fmtPct(v, 0)}
          series={a.extra.payment_status.statuses.map((s) => ({ key: s, name: s }))} />
      </ChartCard>
    </>
  );
}
