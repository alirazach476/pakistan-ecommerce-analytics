export function compact(value: number | null | undefined): string {
  if (value == null || Number.isNaN(Number(value))) return "–";
  const v = Number(value);
  const a = Math.abs(v);
  if (a >= 1e9) return `${(v / 1e9).toFixed(a >= 1e11 ? 0 : 1)}B`;
  if (a >= 1e6) return `${(v / 1e6).toFixed(a >= 1e8 ? 0 : 1)}M`;
  if (a >= 1e4) return `${(v / 1e3).toFixed(a >= 1e5 ? 0 : 1)}K`;
  return v.toLocaleString("en-PK", { maximumFractionDigits: 2 });
}

export const fmtPkr = (v: number | null | undefined) => (v == null ? "–" : `PKR ${compact(v)}`);

export const fmtPct = (v: number | null | undefined, digits = 1) =>
  v == null ? "–" : `${(Number(v) * 100).toFixed(digits)}%`;

export const fmtNum = (v: number | null | undefined) => (v == null ? "–" : Number(v).toLocaleString("en-PK"));

/** "2025-03" -> "Mar 25" */
export function fmtMonth(m: string): string {
  const [y, mm] = m.split("-").map(Number);
  return `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][mm - 1]} ${String(y).slice(2)}`;
}
