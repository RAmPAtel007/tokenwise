"use client";

import { Check, ChevronDown, Plus, Sparkles } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AnimatedNumber } from "@/components/animated-number";
import { ProviderDot, SpeedGlyph } from "@/components/ui";
import { cn } from "@/lib/cn";
import { WORKLOAD_PRESETS } from "@/lib/cost";
import { formatTokens, formatUsd } from "@/lib/format";
import { CRITERIA, CRITERION_LABELS, PICK_PRESETS, type Criterion, type Weights } from "@/lib/smart-pick";
import { applyPreset, duelStore, toggleDuel, ui, workloadStore } from "@/lib/stores";
import { CAPABILITIES, CAPABILITY_LABELS, type Capability, type SpeedTier } from "@/lib/types";

interface PickRow {
  rank: number;
  modelId: string;
  name: string;
  provider: string;
  providerId: string;
  score: number;
  contributions: Record<Criterion, number>;
  monthlyCostUsd: number;
  intelligenceIndex: number | null;
  contextWindow: number;
  speedTier: SpeedTier;
  reasons: string[];
}

/** One color per criterion so the stacked score bars read at a glance. */
const CRITERION_COLOR: Record<Criterion, string> = {
  cost: "var(--good)",
  intelligence: "var(--accent)",
  context: "var(--ink)",
  speed: "#6b7bd6",
};
const WEIGHT_WORDS = ["Ignore", "Low", "Some", "Medium", "High", "Critical"];

export function SmartPick({ initialWeights, initialCaps }: { initialWeights: Weights; initialCaps: Capability[] }) {
  const w = workloadStore.use();
  const duel = duelStore.use();
  const [weights, setWeights] = useState<Weights>(initialWeights);
  const [caps, setCaps] = useState<Capability[]>(initialCaps);
  const [rows, setRows] = useState<PickRow[] | null>(null);
  const [excluded, setExcluded] = useState<{ modelId: string; name: string; missing: Capability[] }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const ctrl = useRef<AbortController | null>(null);

  const activePreset = PICK_PRESETS.find((p) => CRITERIA.every((c) => p.weights[c] === weights[c]))?.id;

  useEffect(() => {
    const qs = `w=${CRITERIA.map((c) => weights[c]).join(",")}${caps.length ? `&caps=${caps.join(",")}` : ""}`;
    window.history.replaceState(null, "", `/pick?${qs}`);
  }, [weights, caps]);

  useEffect(() => {
    const t = setTimeout(() => {
      ctrl.current?.abort();
      const c = new AbortController();
      ctrl.current = c;
      setLoading(true);
      fetch("/api/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ weights, requiredCapabilities: caps, workload: { inputTokens: w.inputTokens, outputTokens: w.outputTokens, cachedInputRatio: w.cachedInputRatio } }),
        signal: c.signal,
      })
        .then(async (r) => {
          const b = await r.json();
          if (!r.ok) throw new Error(b.error?.fields?.weights ?? b.error?.message ?? "Request failed");
          setRows(b.data);
          setExcluded(b.meta.excluded);
          setError(null);
        })
        .catch((e: Error) => e.name !== "AbortError" && setError(e.message))
        .finally(() => ctrl.current === c && setLoading(false));
    }, 120);
    return () => clearTimeout(t);
  }, [weights, caps, w.inputTokens, w.outputTokens, w.cachedInputRatio]);

  const top = rows?.slice(0, 3) ?? [];
  const rest = rows?.slice(3) ?? [];

  return (
    <div className="grid gap-8 lg:grid-cols-[360px_1fr]">
      {/* Controls */}
      <section aria-label="Your priorities" className="space-y-6 lg:sticky lg:top-24 lg:self-start">
        <div>
          <h2 className="mb-3 text-[11px] font-semibold tracking-[0.14em] text-ink-3 uppercase">Start from a profile</h2>
          <div className="flex flex-wrap gap-1.5">
            {PICK_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"

                aria-pressed={activePreset === p.id}
                onClick={() => setWeights(p.weights)}
                className={cn("rounded-full border px-3 py-1.5 text-[13px] transition active:scale-95", activePreset === p.id ? "border-ink bg-ink text-bg" : "border-line bg-surface text-ink-2 hover:text-ink")}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-5 rounded-2xl border border-line bg-surface p-5">
          <h2 className="text-[11px] font-semibold tracking-[0.14em] text-ink-3 uppercase">How much does it matter?</h2>
          {CRITERIA.map((c) => (
            <label key={c} className="block">
              <span className="flex items-baseline justify-between text-sm">
                <span className="flex items-center gap-2">
                  <span className="size-2.5 rounded-full" style={{ background: CRITERION_COLOR[c] }} />
                  {CRITERION_LABELS[c]}
                </span>
                <span className="text-xs text-ink-2">{WEIGHT_WORDS[weights[c]]}</span>
              </span>
              <input
                type="range"
                min={0}
                max={5}
                step={1}
                value={weights[c]}
                onChange={(e) => setWeights({ ...weights, [c]: Number(e.target.value) })}
                style={{ "--fill": `${weights[c] * 20}%` } as React.CSSProperties}
                className="mt-2.5 w-full"
                aria-valuetext={WEIGHT_WORDS[weights[c]]}
              />
            </label>
          ))}
        </div>

        <fieldset>
          <legend className="mb-2 text-[11px] font-semibold tracking-[0.14em] text-ink-3 uppercase">Must have</legend>
          <div className="flex flex-wrap gap-1.5">
            {CAPABILITIES.map((c) => {
              const on = caps.includes(c);
              return (
                <button key={c} type="button" aria-pressed={on} onClick={() => setCaps(on ? caps.filter((x) => x !== c) : [...caps, c])}
                  className={cn("rounded-full border px-3 py-1.5 text-[13px] transition", on ? "border-ink bg-ink text-bg" : "border-line bg-surface text-ink-2 hover:text-ink")}>
                  {CAPABILITY_LABELS[c]}
                </button>
              );
            })}
          </div>
        </fieldset>

        <div>
          <h2 className="mb-2 text-[11px] font-semibold tracking-[0.14em] text-ink-3 uppercase">Costed for workload</h2>
          <div className="flex flex-wrap gap-1.5">
            {WORKLOAD_PRESETS.map((p) => (
              <button key={p.id} type="button" aria-pressed={w.presetId === p.id} onClick={() => applyPreset(p.id)}
                title={`${formatTokens(p.inputTokens)} in / ${formatTokens(p.outputTokens)} out per month`}
                className={cn("rounded-full border px-2.5 py-1 text-xs transition", w.presetId === p.id ? "border-accent bg-accent-soft" : "border-line text-ink-2 hover:text-ink")}>
                {p.label}
              </button>
            ))}
            {w.presetId === null && <span className="rounded-full border border-accent bg-accent-soft px-2.5 py-1 text-xs">Custom</span>}
          </div>
        </div>
      </section>

      {/* Results */}
      <section aria-label="Recommendations" aria-busy={loading} className={cn("min-w-0 space-y-6 transition-opacity", loading && rows && "opacity-60")}>
        {error && <p role="alert" className="rounded-xl bg-bad-soft px-4 py-3 text-sm text-bad">{error}</p>}
        {!rows && !error && <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-64" />)}</div>}
        {rows?.length === 0 && (
          <div className="rounded-2xl border border-dashed border-line-strong bg-surface px-6 py-12 text-center">
            <p className="font-display text-2xl">No model has every must-have</p>
            <button type="button" onClick={() => setCaps([])} className="mt-4 rounded-full bg-ink px-4 py-2 text-sm text-bg">Clear must-haves</button>
          </div>
        )}

        {top.length > 0 && (
          <ol className="grid gap-3 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
            {top.map((r) => (
              <li key={r.modelId} className={cn("rise relative flex flex-col rounded-2xl border p-5", r.rank === 1 ? "border-ink bg-ink text-bg" : "border-line bg-surface")}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className={cn("flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.14em] uppercase", r.rank === 1 ? "text-accent-on-ink" : "text-ink-3")}>
                      {r.rank === 1 && <Sparkles className="size-3.5" />} #{r.rank} match
                    </div>
                    <Link href={`/models/${r.modelId}`} className="mt-1 block font-display text-[26px] leading-[1.05] hover:underline hover:decoration-accent">{r.name}</Link>
                    <div className={cn("mt-0.5 flex items-center gap-1.5 text-xs", r.rank === 1 ? "text-bg/60" : "text-ink-3")}>
                      <ProviderDot id={r.providerId} /> {r.provider}
                    </div>
                  </div>
                  <ScoreRing score={r.score} inverted={r.rank === 1} />
                </div>
                <ul className={cn("mt-4 flex-1 space-y-1.5 text-[13px]", r.rank === 1 ? "text-bg/85" : "text-ink-2")}>
                  {r.reasons.map((reason) => (
                    <li key={reason} className="flex gap-2">
                      <span className={reason.startsWith("Trade-off") || reason.startsWith("Not ") ? "text-ink-3" : "text-good"}>{reason.startsWith("Trade-off") || reason.startsWith("Not ") ? "–" : "✓"}</span>
                      {reason}
                    </li>
                  ))}
                </ul>
                <div className="mt-4 flex items-end justify-between gap-2">
                  <div>
                    <AnimatedNumber value={r.monthlyCostUsd} format={(n) => formatUsd(n)} className="num text-xl font-semibold" />
                    <span className={cn("ml-1 text-xs", r.rank === 1 ? "text-bg/60" : "text-ink-3")}>/mo</span>
                  </div>
                  <PinButton id={r.modelId} name={r.name} pinned={duel.includes(r.modelId)} inverted={r.rank === 1} />
                </div>
                <ContributionBar contributions={r.contributions} className="mt-4" />
              </li>
            ))}
          </ol>
        )}

        {rest.length > 0 && (
          <div className="overflow-hidden rounded-2xl border border-line bg-surface">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3 text-xs text-ink-3">
              <span>Score breakdown · how each priority contributed</span>
              <span className="flex flex-wrap gap-3">
                {CRITERIA.map((c) => (
                  <span key={c} className="flex items-center gap-1"><span className="size-2 rounded-full" style={{ background: CRITERION_COLOR[c] }} />{CRITERION_LABELS[c]}</span>
                ))}
              </span>
            </div>
            <ol>
              {rest.map((r) => (
                <li key={r.modelId} className="grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-b border-line px-5 py-3 last:border-0 sm:grid-cols-[28px_220px_1fr_88px_90px]">
                  <span className="num text-xs text-ink-3">{r.rank}</span>
                  <Link href={`/models/${r.modelId}`} className="flex min-w-0 items-center gap-2 text-sm hover:underline">
                    <ProviderDot id={r.providerId} /><span className="truncate">{r.name}</span><SpeedGlyph tier={r.speedTier} />
                  </Link>
                  <ContributionBar contributions={r.contributions} className="col-span-3 sm:col-span-1" />
                  <span className="num text-right text-sm font-semibold max-sm:row-start-1 max-sm:col-start-3">{r.score.toFixed(0)}</span>
                  <span className="num hidden text-right text-xs text-ink-2 sm:block">{formatUsd(r.monthlyCostUsd)}/mo</span>
                </li>
              ))}
            </ol>
          </div>
        )}

        {excluded.length > 0 && (
          <details className="group rounded-2xl border border-line bg-surface px-5 py-3 text-sm">
            <summary className="flex cursor-pointer list-none items-center justify-between text-ink-2">
              {excluded.length} model{excluded.length > 1 ? "s" : ""} excluded by your must-haves
              <ChevronDown className="size-4 transition group-open:rotate-180" />
            </summary>
            <ul className="mt-3 grid gap-1 text-xs text-ink-3 sm:grid-cols-2">
              {excluded.map((e) => (
                <li key={e.modelId}>{e.name} — missing {e.missing.map((c) => CAPABILITY_LABELS[c]).join(", ")}</li>
              ))}
            </ul>
          </details>
        )}
      </section>
    </div>
  );
}

function ScoreRing({ score, inverted }: { score: number; inverted?: boolean }) {
  const r = 22, c = 2 * Math.PI * r;
  return (
    <span className="relative grid size-14 shrink-0 place-items-center" aria-label={`Match score ${score.toFixed(0)} out of 100`}>
      <svg viewBox="0 0 56 56" className="absolute inset-0 -rotate-90">
        <circle cx="28" cy="28" r={r} fill="none" stroke={inverted ? "rgba(255,255,255,.15)" : "var(--line)"} strokeWidth="5" />
        <circle cx="28" cy="28" r={r} fill="none" stroke="var(--accent)" strokeWidth="5" strokeLinecap="round"
          strokeDasharray={`${((score / 100) * c).toFixed(2)} ${c.toFixed(2)}`} style={{ transition: "stroke-dasharray .5s ease-out" }} />
      </svg>
      <AnimatedNumber value={score} format={(n) => n.toFixed(0)} className="num relative text-base font-semibold" />
    </span>
  );
}

function ContributionBar({ contributions, className }: { contributions: Record<Criterion, number>; className?: string }) {
  return (
    <span className={cn("flex h-2.5 overflow-hidden rounded-full bg-surface-2", className)} title={CRITERIA.map((c) => `${CRITERION_LABELS[c]} ${contributions[c].toFixed(0)} pts`).join(" · ")}>
      {CRITERIA.map((c) => (
        <span key={c} className="h-full transition-[width] duration-500" style={{ width: `${contributions[c].toFixed(2)}%`, background: CRITERION_COLOR[c] }} />
      ))}
    </span>
  );
}

function PinButton({ id, name, pinned, inverted }: { id: string; name: string; pinned: boolean; inverted?: boolean }) {
  return (
    <button
      type="button"
      onClick={() => {
        const r = toggleDuel(id);
        ui.toast(r === "full" ? "Duel holds 3 models — remove one first" : r === "added" ? `${name} pinned to Duel` : `${name} removed from Duel`);
      }}
      aria-pressed={pinned}
      aria-label={pinned ? `Unpin ${name} from Duel` : `Pin ${name} to Duel`}
      className={cn(
        "grid size-9 place-items-center rounded-full border transition",
        pinned ? "border-accent bg-accent text-accent-ink" : inverted ? "border-bg/30 text-bg hover:border-bg" : "border-line hover:border-ink",
      )}
    >
      {pinned ? <Check className="size-4" /> : <Plus className="size-4" />}
    </button>
  );
}
