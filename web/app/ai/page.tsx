"use client";

import { useState } from "react";
import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from "recharts";
import { axis, Columns, Frame, grid, legend, Ranked, tip, Trend, yAxis } from "@/components/charts";
import { Badge, ChartCard, DataTable, Insight, PageHeader, Stat, Tabs } from "@/components/ui";
import { getMl } from "@/lib/data";
import { compact, fmtMonth, fmtNum, fmtPct, fmtPkr } from "@/lib/format";

type Tab = "registry" | "forecast" | "churn" | "segments" | "anomaly" | "delivery";
const ml = getMl();

function Roc({ points }: { points: { fpr: number; tpr: number }[] }) {
  const data = points.map((p) => ({ ...p, chance: p.fpr }));
  return (
    <Trend data={data} x="fpr" xFormat={(v) => fmtPct(Number(v), 0)} format={(v) => fmtPct(v, 0)}
      series={[{ key: "tpr", name: "Model (true positive rate)" }, { key: "chance", name: "Random guess", color: "var(--muted)" }]} />
  );
}

function Registry() {
  return (
    <>
      <ChartCard title="Model registry" subtitle="Classifiers: Ready at AUC ≥ 0.75, Rejected below 0.60. Forecast: Ready at MAPE ≤ 10%.">
        <div className="overflow-x-auto">
          <table className="data">
            <thead><tr><th>Model</th><th>Algorithm</th><th>Metric</th><th>Value</th><th>Status</th></tr></thead>
            <tbody>
              {ml.registry.map((m) => (
                <tr key={m.name}><td>{m.name}</td><td>{m.algorithm}</td><td>{m.metric}</td>
                  <td>{m.metric === "MAPE" ? fmtPct(m.value) : m.value.toFixed(3)}</td><td><Badge status={m.status} /></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </ChartCard>
      <div className="grid gap-3 md:grid-cols-2">
        <Insight title="Why return risk is rejected">
          Its holdout AUC is {ml.returns.auc.toFixed(2)}, no better than a coin flip. Order attributes carry no return signal in this synthetic data, so it should not drive decisions.
        </Insight>
        <Insight title="How these were evaluated">
          Churn and delivery models are scored on later time periods than they learned from. The forecast uses a rolling-origin backtest.
        </Insight>
      </div>
    </>
  );
}

function Forecast() {
  const f = ml.forecast;
  const data = [
    ...f.history.map((h, i) => ({
      month: h.month, actual: h.actual as number | null, backtest: h.backtest as number | null,
      forecast: (i === f.history.length - 1 ? h.actual : null) as number | null,
      band: null as number[] | null,
    })),
    ...f.forecast.map((p) => ({ month: p.month, actual: null, backtest: null, forecast: p.forecast, band: [p.lower, p.upper] })),
  ];
  const best = f.leaderboard[0];
  const rows = data.map(({ band, ...d }) => ({ ...d, lower: band?.[0] ?? null, upper: band?.[1] ?? null }));
  return (
    <>
      <div className="grid gap-3 md:grid-cols-3">
        <Stat label={`Forecast for ${fmtMonth(f.forecast[0].month)}`} value={fmtPkr(f.forecast[0].forecast)} hint={`80% range ${compact(f.forecast[0].lower)} to ${compact(f.forecast[0].upper)}`} />
        <Stat label="Selected model" value={best.model.replace(" (log)", "")} hint={best.model.includes("(log)") ? "Fitted on log revenue" : undefined} />
        <Stat label="Backtest error (MAPE)" value={fmtPct(best.mape)} hint={`Naive baseline ${fmtPct(f.leaderboard.find((m) => m.model.startsWith("Naive"))!.mape)}`} />
      </div>
      <Insight title="Read this before using the forecast">{f.caveat} The best model also beats the naive baseline only narrowly.</Insight>
      <ChartCard title="Net revenue forecast" subtitle={`${f.backtest}. Shaded area is the 80% interval.`} rows={rows}>
        <Frame height={340}>
          <ComposedChart data={data}>
            {grid}
            <XAxis dataKey="month" tickFormatter={fmtMonth} {...axis} />
            <YAxis tickFormatter={compact} {...yAxis} />
            <Tooltip {...tip} labelFormatter={fmtMonth} formatter={(v: number | number[]) => (Array.isArray(v) ? v.map(compact).join(" to ") : compact(v))} />
            {legend}
            <Area dataKey="band" name="80% interval" stroke="none" fill="var(--s2)" fillOpacity={0.18} />
            <Line dataKey="actual" name="Actual" stroke="var(--s1)" strokeWidth={2} dot={false} />
            <Line dataKey="forecast" name="Forecast" stroke="var(--s2)" strokeWidth={2} dot={{ r: 4, fill: "var(--s2)" }} />
            <Line dataKey="backtest" name="1-month backtest" stroke="var(--s3)" strokeWidth={2} dot={false} />
          </ComposedChart>
        </Frame>
      </ChartCard>
      <ChartCard title="Forecast model comparison" subtitle="Lower is better">
        <DataTable rows={f.leaderboard} />
      </ChartCard>
    </>
  );
}

function Churn() {
  const c = ml.churn;
  const [i, setI] = useState(9);
  const t = c.thresholds[i];
  const cells = [
    { label: "Churners caught", value: t.tp }, { label: "False alarms", value: t.fp },
    { label: "Churners missed", value: t.fn }, { label: "Correctly left alone", value: t.tn },
  ];
  return (
    <>
      <Insight title={c.definition}>
        Trained on {fmtNum(c.train.customers)} customers at {c.train.snapshot}, tested on {fmtNum(c.test.customers)} at {c.test.snapshot}.
        Test-period churn is {fmtPct(c.test.churn_rate)}. The three algorithms perform almost identically, and lifetime order count carries most of the signal.
      </Insight>
      <div className="grid gap-3 md:grid-cols-3">
        {c.risk_bands.map((b) => (
          <Stat key={b.band} label={`${b.band} risk customers`} value={fmtNum(b.customers)} hint={`${fmtPkr(b.spend)} lifetime spend · scored ${c.scored_at}`} />
        ))}
      </div>
      <ChartCard title="Decision threshold simulator" subtitle="Move the threshold to trade outreach cost against missed churners (test snapshot)">
        <label className="flex flex-wrap items-center gap-3 text-sm">
          Flag customers with risk ≥ <b className="w-12">{fmtPct(t.threshold, 0)}</b>
          <input type="range" min={0} max={c.thresholds.length - 1} value={i} onChange={(e) => setI(Number(e.target.value))} className="min-w-52 flex-1 accent-[var(--s1)]" />
        </label>
        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-3">
          <Stat label="Precision" value={fmtPct(t.precision)} />
          <Stat label="Recall" value={fmtPct(t.recall)} />
          {cells.map((x) => <Stat key={x.label} label={x.label} value={fmtNum(x.value)} />)}
        </div>
      </ChartCard>
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="ROC curve" subtitle={`${c.best_model}, out-of-time test`} rows={c.roc}><Roc points={c.roc} /></ChartCard>
        <ChartCard title="What drives churn predictions" subtitle="Drop in AUC when a feature is shuffled" rows={c.importance}>
          <Ranked data={c.importance} x="feature" labelWidth={160} format={(v) => v.toFixed(3)} series={[{ key: "importance", name: "Importance" }]} />
        </ChartCard>
        <ChartCard title="Churn rate by risk decile" subtitle="D1 is the highest predicted risk" rows={c.lift}>
          <Columns data={c.lift} x="decile" format={(v) => fmtPct(v, 0)} series={[{ key: "churn_rate", name: "Observed churn" }]} />
        </ChartCard>
        <ChartCard title="Calibration" subtitle="Predicted vs observed churn. The test period churned more than the training period." rows={c.calibration}>
          <Trend data={c.calibration.map((p) => ({ ...p, ideal: p.predicted }))} x="predicted" xFormat={(v) => fmtPct(Number(v), 0)} format={(v) => fmtPct(v, 0)}
            series={[{ key: "observed", name: "Observed" }, { key: "ideal", name: "Perfect calibration", color: "var(--muted)" }]} />
        </ChartCard>
        <ChartCard title="Current risk distribution" subtitle="Customers by predicted churn probability" rows={c.risk_hist}>
          <Columns data={c.risk_hist} x="risk" series={[{ key: "customers", name: "Customers" }]} />
        </ChartCard>
        <ChartCard title="Model comparison" subtitle="The winner is chosen on validation AUC, not test">
          <DataTable rows={c.leaderboard} />
        </ChartCard>
      </div>
      <ChartCard title="Retention watchlist" subtitle="High-risk customers with the largest lifetime spend (synthetic IDs)" rows={c.watchlist}>
        <DataTable rows={c.watchlist} />
      </ChartCard>
    </>
  );
}

function Segments() {
  const s = ml.segments;
  return (
    <>
      <div className="grid gap-3 md:grid-cols-3">
        {s.profiles.map((p, i) => (
          <div key={p.segment} className="card">
            <p className="flex items-center gap-2 text-sm font-semibold"><span className="h-2.5 w-2.5 rounded-full" style={{ background: `var(--s${i + 1})` }} />{p.segment}</p>
            <p className="mt-2 text-2xl font-semibold">{fmtNum(p.customers)}</p>
            <p className="text-xs text-muted">{fmtPct(p.customer_share, 0)} of customers · {fmtPct(p.spend_share, p.spend_share < 0.01 ? 1 : 0)} of spend</p>
            <p className="mt-2 text-xs text-muted">Median {Math.round(p.recency_days)} days since last order · {p.frequency.toFixed(1)} orders on average · median spend {fmtPkr(p.monetary)}</p>
          </div>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Customer clusters" subtitle={`K-Means on recency, frequency and spend. The PCA view keeps ${fmtPct(s.explained_variance, 0)} of variance.`} rows={s.scatter}>
          <Frame height={340}>
            <ScatterChart margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="var(--grid)" />
              <XAxis type="number" dataKey="x" name="Component 1" domain={["auto", "auto"]} tickFormatter={(v) => v.toFixed(0)} {...axis} />
              <YAxis type="number" dataKey="y" name="Component 2" domain={["auto", "auto"]} tickFormatter={(v) => v.toFixed(0)} {...yAxis} />
              <ZAxis range={[28, 28]} />
              <Tooltip {...tip} formatter={(v: number) => v.toFixed(2)} />
              {legend}
              {s.profiles.map((p, i) => <Scatter key={p.segment} name={p.segment} data={s.scatter.filter((q) => q.c === i)} fill={`var(--s${i + 1})`} fillOpacity={0.75} />)}
            </ScatterChart>
          </Frame>
        </ChartCard>
        <ChartCard title="Choosing the number of clusters" subtitle={`Silhouette score. k=${s.k} is the best of k ≥ 3; two clusters were too coarse to act on.`} rows={s.search}>
          <Columns data={s.search} x="k" height={340} format={(v) => v.toFixed(2)} series={[{ key: "silhouette", name: "Silhouette" }]} />
        </ChartCard>
      </div>
    </>
  );
}

function Anomalies() {
  const a = ml.anomalies;
  const data = a.series.map((d) => ({ ...d, flagged: d.anomaly ? d.revenue : null }));
  return (
    <>
      <Insight title={`${a.count} unusual days out of ${fmtNum(a.days)}`}>
        A day is flagged when its distance from the 29-day median exceeds a robust z-score of {a.threshold}, scaled to the volatility of the surrounding quarter.
      </Insight>
      <ChartCard title="Daily net revenue with anomalies" subtitle="PKR" rows={a.series}>
        <Frame height={340}>
          <ComposedChart data={data}>
            {grid}
            <XAxis dataKey="date" {...axis} minTickGap={60} />
            <YAxis tickFormatter={compact} {...yAxis} />
            <Tooltip {...tip} formatter={(v: number) => compact(v)} />
            {legend}
            <Line dataKey="revenue" name="Daily revenue" stroke="var(--s1)" strokeWidth={1} dot={false} isAnimationActive={false} />
            <Line dataKey="baseline" name="Baseline" stroke="var(--s3)" strokeWidth={2} dot={false} isAnimationActive={false} />
            <Line dataKey="flagged" name="Anomaly" stroke="var(--s2)" strokeWidth={0} dot={{ r: 5, fill: "var(--s2)", stroke: "var(--surface)", strokeWidth: 2 }} isAnimationActive={false} legendType="circle" />
          </ComposedChart>
        </Frame>
      </ChartCard>
      <ChartCard title="Flagged days" rows={a.top}><DataTable rows={a.top} /></ChartCard>
    </>
  );
}

function Delivery() {
  const d = ml.delivery;
  const [w, setW] = useState(7);
  const rate = d.simulator.find((s) => s.window === w)!.on_time_rate;
  return (
    <>
      <div className="grid gap-3 md:grid-cols-3">
        <Stat label="Holdout ROC AUC" value={d.auc.toFixed(2)} hint={`${fmtNum(d.test_rows)} later shipments`} />
        <Stat label="Late rate in holdout" value={fmtPct(d.base_late_rate)} />
        <Stat label="Strongest driver" value={d.importance[0].feature} />
      </div>
      <ChartCard title="Delivery promise simulator" subtitle="Share of past deliveries that would have met a uniform promise. Effects of longer promises on conversion are not modelled.">
        <label className="flex flex-wrap items-center gap-3 text-sm">
          Promise delivery within <b className="w-16">{w} days</b>
          <input type="range" min={2} max={14} value={w} onChange={(e) => setW(Number(e.target.value))} className="min-w-52 flex-1 accent-[var(--s1)]" />
        </label>
        <div className="my-4 grid gap-3 sm:grid-cols-2">
          <Stat label="Simulated on-time rate" value={fmtPct(rate)} delta={rate / d.current_on_time_rate - 1} deltaLabel="relative to current" />
          <Stat label="Current on-time rate" value={fmtPct(d.current_on_time_rate)} />
        </div>
        <Frame height={240}>
          <ComposedChart data={d.simulator}>
            {grid}
            <XAxis dataKey="window" {...axis} />
            <YAxis tickFormatter={(v) => fmtPct(v, 0)} {...yAxis} />
            <Tooltip {...tip} formatter={(v: number) => fmtPct(v)} labelFormatter={(v) => `${v}-day promise`} />
            <ReferenceLine x={w} stroke="var(--muted)" />
            <Area dataKey="on_time_rate" name="On-time rate" stroke="var(--s1)" strokeWidth={2} fill="var(--s1)" fillOpacity={0.1} />
          </ComposedChart>
        </Frame>
      </ChartCard>
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Late-delivery drivers" subtitle="Drop in AUC when a feature is shuffled" rows={d.importance}>
          <Ranked data={d.importance} x="feature" format={(v) => v.toFixed(3)} series={[{ key: "importance", name: "Importance" }]} />
        </ChartCard>
        <ChartCard title="Late rate by promised window" subtitle="Days promised at order time" rows={d.by_window}>
          <Columns data={d.by_window} x="promise_days" format={(v) => fmtPct(v, 0)} series={[{ key: "late_rate", name: "Late rate" }]} />
        </ChartCard>
        <ChartCard title="ROC curve" rows={d.roc} className="lg:col-span-2"><Roc points={d.roc} /></ChartCard>
      </div>
    </>
  );
}

const views = { registry: Registry, forecast: Forecast, churn: Churn, segments: Segments, anomaly: Anomalies, delivery: Delivery };

export default function AiPage() {
  const [tab, setTab] = useState<Tab>("registry");
  const View = views[tab];
  return (
    <>
      <PageHeader title="AI / ML Lab" subtitle={`Forecasting, churn, segmentation, anomaly detection and delivery risk. Trained ${ml.generated_at.slice(0, 10)}.`} />
      <Tabs<Tab> value={tab} onChange={setTab} options={[
        { value: "registry", label: "Registry" }, { value: "forecast", label: "Forecast" }, { value: "churn", label: "Churn" },
        { value: "segments", label: "Segments" }, { value: "anomaly", label: "Anomalies" }, { value: "delivery", label: "Delivery risk" },
      ]} />
      <div key={tab} className="fade-in space-y-5"><View /></div>
    </>
  );
}
