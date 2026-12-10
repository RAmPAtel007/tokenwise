import Link from "next/link";
import { formatDate, formatPrice } from "@/lib/format";
import type { PricePoint } from "@/lib/types";

const W = 640, H = 160, PAD = { l: 8, r: 8, t: 16, b: 24 };

/**
 * Step chart of input/output price over time (server-rendered SVG — no JS).
 * Prices only change when a moderator accepts a community report.
 */
export function PriceHistory({ points }: { points: PricePoint[] }) {
  if (points.length < 2) {
    const p = points[0];
    return (
      <p className="text-sm text-ink-2">
        No changes since the {p ? formatDate(p.at.slice(0, 10)) : ""} catalog snapshot. Accepted community reports will appear here as a timeline.
      </p>
    );
  }

  const t0 = Date.parse(points[0].at);
  // Extend the last step a little past the final change so the current price
  // reads as a flat line (deterministic: no Date.now() during render).
  const tLast = Date.parse(points.at(-1)!.at);
  const t1 = tLast + Math.max((tLast - t0) * 0.25, 86_400_000);
  const maxPrice = Math.max(...points.flatMap((p) => [p.input, p.output])) * 1.15 || 1;
  const x = (t: number) => Math.round((PAD.l + ((t - t0) / (t1 - t0)) * (W - PAD.l - PAD.r)) * 10) / 10;
  const y = (v: number) => Math.round((H - PAD.b - (v / maxPrice) * (H - PAD.t - PAD.b)) * 10) / 10;
  const step = (key: "input" | "output") =>
    points
      .map((p, i) => {
        const tx = x(Date.parse(p.at));
        const next = points[i + 1] ? x(Date.parse(points[i + 1].at)) : x(t1);
        return `${i === 0 ? "M" : "L"}${tx},${y(p[key])} L${next},${y(p[key])}`;
      })
      .join(" ");

  const changes = points.slice(1).map((p, i) => ({ p, prev: points[i] }));

  return (
    <div className="space-y-4">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Price history step chart">
        <line x1={PAD.l} x2={W - PAD.r} y1={H - PAD.b} y2={H - PAD.b} stroke="var(--line)" />
        <path d={step("output")} fill="none" stroke="var(--ink)" strokeWidth="2" />
        <path d={step("input")} fill="none" stroke="var(--accent)" strokeWidth="2" />
        {points.slice(1).map((p) => (
          <circle key={p.at} cx={x(Date.parse(p.at))} cy={y(p.input)} r="4" fill="var(--accent)" stroke="var(--surface)" strokeWidth="2" />
        ))}
        <text x={PAD.l} y={H - 6} fontSize="11" fill="var(--ink-3)">{formatDate(points[0].at.slice(0, 10))}</text>
        <text x={W - PAD.r} y={H - 6} fontSize="11" fill="var(--ink-3)" textAnchor="end">Latest</text>
      </svg>
      <div className="flex gap-4 text-xs text-ink-2">
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 bg-accent" /> Input</span>
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 bg-ink" /> Output</span>
      </div>
      <ol className="space-y-2 text-sm">
        {changes.reverse().map(({ p, prev }) => {
          const pct = prev.input > 0 ? ((p.input - prev.input) / prev.input) * 100 : 0;
          return (
            <li key={p.at} className="num flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-2 last:border-0">
              <span>
                {formatPrice(prev.input)} → <b>{formatPrice(p.input)}</b> in · {formatPrice(prev.output)} → <b>{formatPrice(p.output)}</b> out
                {pct !== 0 && <span className={pct < 0 ? "ml-2 text-good" : "ml-2 text-bad"}>{pct > 0 ? "+" : "−"}{Math.abs(pct).toFixed(0)}%</span>}
              </span>
              <span className="text-xs text-ink-3">
                {formatDate(p.at.slice(0, 10))}
                {p.submissionId && <> · via <Link href="/submissions?status=accepted" className="underline">report #{p.submissionId}</Link></>}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
