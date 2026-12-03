"use client";

import Lineage from "@/components/Lineage";
import { Columns, Ranked } from "@/components/charts";
import { Badge, ChartCard, DataTable, Insight, PageHeader, Stat } from "@/components/ui";
import { getEngineering } from "@/lib/data";
import { fmtNum, fmtPct } from "@/lib/format";

export default function EngineeringPage() {
  const e = getEngineering();
  const rows = e.tables.reduce((s, t) => s + t.rows, 0);
  const size = e.tables.reduce((s, t) => s + t.size_mb, 0);
  const passed = e.checks.filter((c) => c.failed === 0).length;
  const run = (label: string) => e.stages.find((s) => s.stage === label)?.seconds;
  const dag: { name: string; tool: string; detail: string; seconds?: number }[] = [
    { name: "Generate", tool: "Python · NumPy", detail: "Synthetic CSVs", seconds: run("Generate") },
    { name: "Validate", tool: "Custom rules", detail: "Schema and value checks", seconds: run("Validate") },
    { name: "Load", tool: "PostgreSQL", detail: "raw schema", seconds: run("Load") },
    { name: "Transform", tool: "dbt", detail: `${e.dbt.models} models` },
    { name: "Test", tool: "dbt test", detail: `${e.dbt.tests_passed}/${e.dbt.tests_total} passed`, seconds: e.dbt.test_seconds },
    { name: "Serve", tool: "ML + Next.js", detail: "JSON exports" },
  ];
  const tables = e.tables.map(({ nullable_columns, ...t }) => t);
  const nulls = e.tables
    .flatMap((t) => (t.nullable_columns as { column: string; null_rate: number }[]).map((c) => ({ column: `${t.table}.${c.column}`, null_rate: c.null_rate })))
    .sort((a, b) => b.null_rate - a.null_rate);
  const layers = ["source", "staging", "intermediate", "mart"].map((l) => ({ layer: l, tests: e.dbt.lineage.filter((n) => n.layer === l).reduce((s, n) => s + n.tests, 0) }));

  return (
    <>
      <PageHeader title="Data Engineering" subtitle={`Pipeline, lineage and data quality. Snapshot of the run from ${e.data_generated_at.slice(0, 10)}.`} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Raw rows" value={fmtNum(rows)} hint={`${e.tables.length} tables`} />
        <Stat label="Raw volume" value={`${size.toFixed(0)} MB`} hint={`${e.date_range.start} to ${e.date_range.end}`} />
        <Stat label="dbt tests passed" value={`${e.dbt.tests_passed}/${e.dbt.tests_total}`} hint={`${e.dbt.models} models`} />
        <Stat label="Quality checks passed" value={`${passed}/${e.checks.length}`} hint="Recomputed from raw files" />
      </div>

      <ChartCard title="Pipeline" subtitle="Durations come from the recorded local run. This is a snapshot, not live monitoring.">
        <ol className="grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {dag.map((s, i) => (
            <li key={s.name} className="rounded-xl border border-line p-3">
              <p className="text-[11px] text-muted">Step {i + 1}{i < dag.length - 1 ? " →" : ""}</p>
              <p className="text-sm font-semibold">{s.name}</p>
              <p className="text-xs text-muted">{s.tool}</p>
              <p className="mt-2 text-xs">{s.detail}</p>
              {s.seconds != null && <p className="mt-1 text-xs text-accent">{s.seconds < 10 ? s.seconds.toFixed(1) : Math.round(s.seconds)} s</p>}
            </li>
          ))}
        </ol>
      </ChartCard>

      <ChartCard title="Model lineage" subtitle="Built from the dbt manifest">
        <Lineage nodes={e.dbt.lineage as Parameters<typeof Lineage>[0]["nodes"]} />
      </ChartCard>

      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Rows per raw table" rows={tables}>
          <Ranked data={e.tables} x="table" labelWidth={90} series={[{ key: "rows", name: "Rows" }]} />
        </ChartCard>
        <ChartCard title="dbt tests by layer" rows={layers}>
          <Columns data={layers} x="layer" series={[{ key: "tests", name: "Tests" }]} />
        </ChartCard>
        <ChartCard title="Columns containing nulls" subtitle="Share of rows that are empty" rows={nulls}>
          <Ranked data={nulls} x="column" labelWidth={210} format={(v) => fmtPct(v, 0)} series={[{ key: "null_rate", name: "Null rate" }]} />
        </ChartCard>
        <ChartCard title="Table profile"><DataTable rows={tables} /></ChartCard>
      </div>

      <ChartCard title="Data quality checks">
        <div className="max-h-96 overflow-auto">
          <table className="data">
            <thead><tr><th>Dimension</th><th>Table</th><th>Check</th><th>Rows checked</th><th>Failed</th><th>Result</th></tr></thead>
            <tbody>
              {e.checks.map((c) => (
                <tr key={`${c.table}-${c.check}`}><td>{c.dimension}</td><td>{c.table}</td><td>{c.check}</td><td>{fmtNum(c.total)}</td><td>{fmtNum(c.failed)}</td>
                  <td><Badge status={c.failed ? "Fail" : "Pass"} /></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </ChartCard>
      <Insight title="Orchestration">The pipeline stages are also modelled as an Airflow DAG in airflow/dags/pakistan_ecommerce_pipeline.py.</Insight>
    </>
  );
}
