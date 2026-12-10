"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { formatPrice, providerColor } from "@/lib/format";
import type { ModelView } from "@/lib/types";

const W = 960, H = 520, PAD = { l: 56, r: 24, t: 24, b: 52 };

/** Models where nothing else is both cheaper AND smarter. */
function paretoFrontier(points: ModelView[]) {
  const sorted = [...points].sort((a, b) => a.blendedPrice - b.blendedPrice || (b.intelligenceIndex ?? 0) - (a.intelligenceIndex ?? 0));
  const out: ModelView[] = [];
  let best = -Infinity;
  for (const p of sorted) {
    if ((p.intelligenceIndex ?? -1) > best) {
      out.push(p);
      best = p.intelligenceIndex ?? -1;
    }
  }
  return out;
}

/**
 * Price vs. intelligence on a log price axis, drawn in plain SVG (no chart
 * library). The orange line is the value frontier.
 */
export function ValueMap({ models }: { models: ModelView[] }) {
  const router = useRouter();
  const [hover, setHover] = useState<ModelView | null>(null);
  const [openOnly, setOpenOnly] = useState(false);

  const points = useMemo(
    () => models.filter((m) => m.intelligenceIndex != null && m.blendedPrice > 0 && (!openOnly || m.capabilities.open_weights)),
    [models, openOnly],
  );
  const frontier = useMemo(() => paretoFrontier(points), [points]);
  const frontierIds = new Set(frontier.map((p) => p.id));

  const xs = points.map((p) => Math.log10(p.blendedPrice));
  const xMin = Math.floor(Math.min(...xs, -1) * 2) / 2, xMax = Math.ceil(Math.max(...xs, 1) * 2) / 2;
  const yMax = Math.ceil(Math.max(...points.map((p) => p.intelligenceIndex ?? 0), 50) / 10) * 10;
  // Rounded so server- and client-rendered SVG attributes match exactly (no hydration warnings).
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const x = (price: number) => r2(PAD.l + ((Math.log10(price) - xMin) / (xMax - xMin)) * (W - PAD.l - PAD.r));
  const y = (iq: number) => r2(H - PAD.b - (iq / yMax) * (H - PAD.t - PAD.b));
  const xTicks = [0.05, 0.1, 0.3, 1, 3, 10, 30].filter((t) => Math.log10(t) >= xMin && Math.log10(t) <= xMax);
  const yTicks = Array.from({ length: yMax / 10 + 1 }, (_, i) => i * 10);

  return (
    <div className="rounded-2xl border border-line bg-surface p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 text-xs text-ink-2">
        <span className="flex items-center gap-4">
          <span className="flex items-center gap-1.5"><span className="h-0.5 w-5 bg-accent" /> Value frontier — nothing is both cheaper and smarter</span>
        </span>
        <label className="flex cursor-pointer items-center gap-2">
          <input type="checkbox" checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)} className="size-4 accent-[var(--accent)]" />
          Open weights only
        </label>
      </div>

      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="group" aria-label="Scatter plot of blended price versus intelligence index">
          {yTicks.map((t) => (
            <g key={`y${t}`}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeDasharray={t ? "3 4" : undefined} />
              <text x={PAD.l - 10} y={y(t) + 4} textAnchor="end" className="num" fontSize="11" fill="var(--ink-3)">{t}</text>
            </g>
          ))}
          {xTicks.map((t) => (
            <g key={`x${t}`}>
              <line x1={x(t)} x2={x(t)} y1={PAD.t} y2={H - PAD.b} stroke="var(--line)" strokeDasharray="3 4" />
              <text x={x(t)} y={H - PAD.b + 18} textAnchor="middle" className="num" fontSize="11" fill="var(--ink-3)">${t}</text>
            </g>
          ))}
          <text x={(W + PAD.l) / 2} y={H - 8} textAnchor="middle" fontSize="12" fill="var(--ink-2)">Blended price per 1M tokens (log scale) →</text>
          <text x={14} y={(H - PAD.b) / 2} textAnchor="middle" fontSize="12" fill="var(--ink-2)" transform={`rotate(-90 14 ${(H - PAD.b) / 2})`}>Intelligence index →</text>

          <polyline
            points={frontier.map((p) => `${x(p.blendedPrice)},${y(p.intelligenceIndex!)}`).join(" ")}
            fill="none"
            stroke="var(--accent)"
            strokeWidth="2"
            strokeLinejoin="round"
          />

          {points.map((p) => {
            const on = frontierIds.has(p.id);
            const isHover = hover?.id === p.id;
            return (
              <g
                key={p.id}
                tabIndex={0}
                role="link"
                aria-label={`${p.name}: ${formatPrice(p.blendedPrice)} per million, intelligence ${p.intelligenceIndex}`}
                onMouseEnter={() => setHover(p)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(p)}
                onBlur={() => setHover(null)}
                onClick={() => router.push(`/models/${p.id}`)}
                onKeyDown={(e) => e.key === "Enter" && router.push(`/models/${p.id}`)}
                className="cursor-pointer outline-none"
              >
                <circle cx={x(p.blendedPrice)} cy={y(p.intelligenceIndex!)} r={isHover ? 9 : on ? 7 : 5.5} fill={providerColor(p.providerId)} stroke={on ? "var(--accent)" : "var(--surface)"} strokeWidth={on ? 2.5 : 1.5} style={{ transition: "r .15s" }} />
                {(on || isHover) && (
                  <text x={x(p.blendedPrice) + 11} y={y(p.intelligenceIndex!) + 4} fontSize="12" fill="var(--ink)" fontWeight={on ? 600 : 400} paintOrder="stroke" stroke="var(--surface)" strokeWidth="4">
                    {p.name}
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        {hover && (
          <div
            className="pointer-events-none absolute z-10 w-56 rounded-xl border border-line bg-bg p-3 text-xs shadow-card"
            style={{ left: `min(calc(${(x(hover.blendedPrice) / W) * 100}% + 14px), calc(100% - 230px))`, top: `${(y(hover.intelligenceIndex!) / H) * 100}%` }}
          >
            <div className="font-medium">{hover.name}</div>
            <div className="text-ink-3">{hover.provider}</div>
            <div className="num mt-2 grid grid-cols-2 gap-1">
              <span className="text-ink-2">Blended</span><span className="text-right">{formatPrice(hover.blendedPrice)}</span>
              <span className="text-ink-2">Intelligence</span><span className="text-right">{hover.intelligenceIndex}</span>
            </div>
            <div className={cn("mt-2 font-medium", frontierIds.has(hover.id) ? "text-accent-text" : "text-ink-3")}>
              {frontierIds.has(hover.id) ? "On the value frontier" : "A cheaper or smarter option exists"}
            </div>
          </div>
        )}
      </div>

      <ol className="mt-6 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {frontier.map((p, i) => (
          <li key={p.id} className="flex items-center gap-3 rounded-xl bg-surface-2 px-3 py-2 text-sm">
            <span className="num text-xs text-ink-3">{i + 1}</span>
            <span className="flex-1 truncate">{p.name}</span>
            <span className="num text-xs text-ink-2">{formatPrice(p.blendedPrice)} · {p.intelligenceIndex}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
