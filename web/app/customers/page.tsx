"use client";

import Heatmap from "@/components/Heatmap";
import { Donut, Stacked } from "@/components/more";
import { Columns, Ranked, Trend } from "@/components/charts";
import { ChartCard, Insight, PageHeader } from "@/components/ui";
import { getAnalytics, getDashboard } from "@/lib/data";
import { fmtMonth, fmtPct } from "@/lib/format";

export default function CustomersPage() {
  const a = getAnalytics();
  const d = getDashboard();
  const width = Math.max(...a.cohorts.map((c) => c.retention.length));
  const offsets = Array.from({ length: width - 1 }, (_, i) => i + 1);
  const cohorts = a.cohorts.filter((c) => c.retention.length > 1); // the latest quarter has no follow-up yet
  const values = cohorts.map((c) => offsets.map((o) => c.retention[o] ?? null));
  const peak = Math.max(...values.flat().map((v) => v ?? 0));
  const cohortRows = a.cohorts.map((c) => ({ cohort: c.cohort, size: c.size, ...Object.fromEntries(offsets.map((o) => [`Q+${o}`, c.retention[o] ?? null])) }));

  return (
    <>
      <PageHeader title="Customer Analytics" subtitle="Value concentration, RFM segments and quarterly retention." />
      <Insight title="Revenue concentration">
        The top 10% of customers produce {fmtPct(a.pareto[0].share, 0)} of net revenue; the top 30% produce {fmtPct(a.pareto[2].cumulative, 0)}.
      </Insight>
      <ChartCard title="Cohort retention" subtitle="Share of each first-order quarter that ordered again N quarters later" rows={cohortRows}>
        <Heatmap corner="Cohort (size)" rows={cohorts.map((c) => `${c.cohort} (${c.size.toLocaleString()})`)} cols={offsets.map((o) => `Q+${o}`)}
          values={values} format={(v) => fmtPct(v, 0)} intensity={(v) => v / peak} />
      </ChartCard>
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Share of revenue by customer decile" subtitle="D1 is the highest-spending 10%" rows={a.pareto}>
          <Columns data={a.pareto} x="decile" format={(v) => fmtPct(v, 0)} series={[{ key: "share", name: "Share of net revenue" }]} />
        </ChartCard>
        <ChartCard title="RFM segments" subtitle="Customers per segment (warehouse model)" rows={d.rfm}>
          <Ranked data={d.rfm} x="rfm_segment" height={280} series={[{ key: "customers", name: "Customers" }]} />
        </ChartCard>
        <ChartCard title="Customers by value segment" rows={d.segments}>
          <Columns data={d.segments} x="customer_segment" series={[{ key: "customers", name: "Customers" }]} />
        </ChartCard>
        <ChartCard title="Monthly active customers" rows={a.monthly}>
          <Trend area data={a.monthly} x="month" xFormat={fmtMonth} series={[{ key: "customers", name: "Active customers" }]} />
        </ChartCard>
      </div>
      <ChartCard title="New vs returning customers" subtitle="Active customers per month" rows={a.extra.customer_mix}>
        <Stacked data={a.extra.customer_mix} x="month" series={[{ key: "New", name: "New" }, { key: "Returning", name: "Returning" }]} />
      </ChartCard>
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Customers by gender" rows={a.extra.gender}>
          <Donut data={a.extra.gender} name="gender" value="customers" />
        </ChartCard>
        <ChartCard title="Customers by age" rows={a.extra.ages}>
          <Columns data={a.extra.ages} x="age_band" height={230} series={[{ key: "customers", name: "Customers" }]} />
        </ChartCard>
        <ChartCard title="Average lifetime spend by age" subtitle="Net revenue per customer, PKR" rows={a.extra.ages}>
          <Columns data={a.extra.ages} x="age_band" series={[{ key: "average_spend", name: "Average spend" }]} />
        </ChartCard>
        <ChartCard title="Purchase frequency" subtitle="Customers by lifetime number of orders" rows={a.extra.frequency}>
          <Columns data={a.extra.frequency} x="orders" series={[{ key: "customers", name: "Customers" }]} />
        </ChartCard>
      </div>
    </>
  );
}
