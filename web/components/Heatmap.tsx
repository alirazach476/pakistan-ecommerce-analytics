"use client";

/** Sequential single-hue heatmap; low values recede into the surface in both themes. */
export default function Heatmap({ rows, cols, values, format, intensity, corner = "" }: {
  rows: string[]; cols: string[]; values: (number | null)[][];
  format: (v: number) => string; intensity?: (v: number) => number; corner?: string;
}) {
  const max = Math.max(...values.flat().map((v) => v ?? 0));
  const scale = intensity ?? ((v: number) => Math.sqrt(v / max));
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-0.5 text-[11px] tabular-nums">
        <thead>
          <tr>
            <th className="px-2 py-1 text-left font-medium text-muted">{corner}</th>
            {cols.map((c) => <th key={c} className="px-1 py-1 text-center font-medium text-muted">{c}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r}>
              <th className="whitespace-nowrap px-2 py-1 text-left font-normal text-muted">{r}</th>
              {cols.map((c, j) => {
                const v = values[i][j];
                if (v == null) return <td key={c} />;
                const t = Math.min(Math.max(scale(v), 0), 1);
                return (
                  <td key={c} title={`${r} · ${c}: ${format(v)}`} className="rounded px-1.5 py-1.5 text-center"
                    style={{ background: `color-mix(in oklab, var(--heat) ${Math.round(6 + t * 94)}%, var(--surface))`, color: t > 0.5 ? "var(--heat-ink)" : "var(--ink)" }}>
                    {format(v)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
