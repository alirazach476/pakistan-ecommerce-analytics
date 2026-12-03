"use client";

import Heatmap from "@/components/Heatmap";
import { Columns, Ranked, Trend } from "@/components/charts";
import { ChartCard, Insight, PageHeader, Stat } from "@/components/ui";
import { getAnalytics, getDashboard, getMl } from "@/lib/data";
import { fmtMonth, fmtNum, fmtPct } from "@/lib/format";

const SHORT: Record<string, string> = { "Khyber Pakhtunkhwa": "KP", "Islamabad Capital Territory": "ICT", "Azad Jammu and Kashmir": "AJK", "Azad Kashmir": "AJK", "Gilgit-Baltistan": "GB" };

export default function LogisticsPage() {
  const a = getAnalytics();
  const d = getDashboard();
  const l = d.logistics;
  const sim = getMl().delivery.simulator;
  const cp = a.extra.carrier_province;
  const low = Math.min(...cp.values.flat());
  const high = Math.max(...cp.values.flat());
  const carrierRows = cp.rows.map((r, i) => ({ carrier: r, ...Object.fromEntries(cp.cols.map((c, j) => [c, cp.values[i][j]])) }));

  return (
    <>
      <PageHeader title="Logistics" subtitle="Delivery speed, carrier performance and promise accuracy." />
      <div className="grid gap-3 md:grid-cols-3">
        <Stat label="Average delivery days" value={Number(l.avg_days).toFixed(1)} />
        <Stat label="On-time rate" value={fmtPct(l.on_time_rate)} />
        <Stat label="Delayed orders" value={fmtNum(l.delayed_orders)} />
      </div>
      <Insight title="The promise window drives lateness">
        A uniform 7-day promise would have been met by {fmtPct(sim.find((s) => s.window === 7)!.on_time_rate, 0)} of past deliveries,
        compared with {fmtPct(l.on_time_rate, 0)} on time under current promises. Try other windows in the AI / ML Lab.
      </Insight>
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Delivery time distribution" subtitle="Shipments by days from order to delivery" rows={a.delivery_hist}>
          <Columns data={a.delivery_hist} x="days" series={[{ key: "shipments", name: "Shipments" }]} />
        </ChartCard>
        <ChartCard title="On-time rate over time" rows={a.monthly}>
          <Trend data={a.monthly} x="month" xFormat={fmtMonth} format={(v) => fmtPct(v, 0)} series={[{ key: "on_time_rate", name: "On-time rate" }]} />
        </ChartCard>
        <ChartCard title="Carrier on-time rate" rows={a.carriers}>
          <Ranked data={a.carriers} x="carrier" format={(v) => fmtPct(v)} height={420} series={[{ key: "on_time_rate", name: "On-time rate" }]} />
        </ChartCard>
        <ChartCard title="Slowest cities" subtitle="Average delivery days" rows={d.delivery_cities}>
          <Ranked data={d.delivery_cities} x="city" format={(v) => v.toFixed(2)} height={420} series={[{ key: "avg_delivery_days", name: "Average days" }]} />
        </ChartCard>
      </div>
      <ChartCard title="Carrier × province" subtitle="On-time rate. Shade spans the lowest to highest value." rows={carrierRows}>
        <Heatmap corner="Carrier" rows={cp.rows} cols={cp.cols.map((c) => SHORT[c] ?? c)} values={cp.values} format={(v) => fmtPct(v)}
          intensity={(v) => (v - low) / (high - low)} />
      </ChartCard>
      <ChartCard title="Shipments by carrier" rows={a.extra.carrier_volume}>
        <Ranked data={a.extra.carrier_volume} x="carrier" series={[{ key: "shipments", name: "Shipments" }]} />
      </ChartCard>
    </>
  );
}
