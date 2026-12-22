"use client";

import { fmtMoney } from "@/lib/api";

/** Dependency-free SVG bar chart. Heights are only visual; labels show the exact decimal strings. */
export function BarChart({ points }: { points: { label: string; value: string }[] }) {
  const nums = points.map((p) => Number(p.value));
  const max = Math.max(...nums, 1);
  const slots = Math.max(points.length, 14); // keep bars a sensible width when there are only a few days
  const w = 100 / slots;
  return (
    <figure>
      <svg viewBox="0 0 100 48" role="img" aria-label="Bar chart of daily revenue" className="h-48 w-full" preserveAspectRatio="none">
        {points.map((p, i) => {
          const h = (nums[i] / max) * 40;
          return <rect key={p.label} x={i * w + w * 0.15} y={44 - h} width={w * 0.7} height={Math.max(h, 0.4)} rx="0.8" className="fill-indigo-500"><title>{`${p.label}: ${fmtMoney(p.value)}`}</title></rect>;
        })}
      </svg>
      <figcaption className="mt-1 flex justify-between text-[11px] text-slate-500"><span>{points[0]?.label}</span><span>{points[points.length - 1]?.label}</span></figcaption>
    </figure>
  );
}
