"use client";

import { useState } from "react";
import { fmtNum, fmtPct, fmtPkr } from "@/lib/format";

type City = { city: string; province: string; latitude: number; longitude: number; revenue: number; orders: number; return_rate: number | null; on_time_rate: number | null };

const LEFT = new Set(["Peshawar", "Faisalabad"]); // label on the left to avoid collisions
const W = 520;
const H = 460;
const LABELLED = new Set(["Karachi", "Lahore", "Faisalabad", "Islamabad", "Peshawar", "Quetta", "Multan", "Hyderabad"]);

/** Bubble map: cities placed by latitude/longitude, bubble area proportional to net revenue. */
export default function CityMap({ cities }: { cities: City[] }) {
  const [hover, setHover] = useState<string | null>(null);
  const k = Math.cos((30 * Math.PI) / 180);
  const xs = cities.map((c) => c.longitude * k);
  const ys = cities.map((c) => c.latitude);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const s = Math.min((W - 110) / (x1 - x0), (H - 80) / (y1 - y0));
  const px = (c: City) => 50 + (c.longitude * k - x0) * s;
  const py = (c: City) => H - 40 - (c.latitude - y0) * s;
  const max = Math.max(...cities.map((c) => c.revenue));
  const r = (c: City) => 4 + 26 * Math.sqrt(c.revenue / max);
  const sorted = [...cities].sort((a, b) => b.revenue - a.revenue);
  const shown = cities.find((c) => c.city === hover) ?? sorted[0];

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Net revenue by city, placed geographically">
        {sorted.map((c) => (
          <g key={c.city} onMouseEnter={() => setHover(c.city)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(c.city)} tabIndex={0} aria-label={`${c.city}: ${fmtPkr(c.revenue)}`}>
            <circle cx={px(c)} cy={py(c)} r={Math.max(r(c), 12)} fill="transparent" />
            <circle cx={px(c)} cy={py(c)} r={r(c)} fill="var(--s1)" fillOpacity={hover === c.city ? 0.95 : 0.6} stroke="var(--surface)" strokeWidth={2} />
          </g>
        ))}
        {cities.filter((c) => LABELLED.has(c.city)).map((c) => (
          <text key={c.city} x={px(c) + (LEFT.has(c.city) ? -r(c) - 6 : r(c) + 4)} textAnchor={LEFT.has(c.city) ? "end" : "start"} y={py(c) + 4} fontSize={12} fill="var(--muted)" pointerEvents="none">{c.city}</text>
        ))}
      </svg>
      <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 rounded-xl border border-line p-3 text-xs sm:grid-cols-5">
        <p><span className="text-muted">City</span><br /><b>{shown.city}</b></p>
        <p><span className="text-muted">Net revenue</span><br />{fmtPkr(shown.revenue)}</p>
        <p><span className="text-muted">Orders</span><br />{fmtNum(shown.orders)}</p>
        <p><span className="text-muted">Return rate</span><br />{fmtPct(shown.return_rate)}</p>
        <p><span className="text-muted">On time</span><br />{fmtPct(shown.on_time_rate)}</p>
      </div>
    </div>
  );
}
