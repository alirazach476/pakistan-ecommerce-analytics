"use client";

import { Ranked, Trend } from "@/components/charts";
import { ChartCard, PageHeader } from "@/components/ui";
import { getAnalytics, getDashboard } from "@/lib/data";
import { fmtMonth, fmtPct } from "@/lib/format";

export default function ReturnsPage() {
  const a = getAnalytics();
  const d = getDashboard();
  const pay = a.slices.all.payments;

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
    </>
  );
}
