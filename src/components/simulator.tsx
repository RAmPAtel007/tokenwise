"use client";

import { Trophy } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatedNumber } from "@/components/animated-number";
import { ProviderDot } from "@/components/ui";
import { cn } from "@/lib/cn";
import { WORKLOAD_PRESETS } from "@/lib/cost";
import { formatTokens, formatUsd } from "@/lib/format";
import { applyPreset, workloadStore } from "@/lib/stores";
import { CAPABILITIES, CAPABILITY_LABELS, type Capability, type ModelView } from "@/lib/types";

interface EstimateRow {
  rank: number;
  modelId: string;
  name: string;
  provider: string;
  inputUsd: number;
  cachedInputUsd: number;
  outputUsd: number;
  totalUsd: number;
  multipleOfCheapest: number | null;
}

/* Token sliders use a log scale from 1M to 10B tokens / month. */
const T_MIN = 1e6, T_MAX = 1e10;
const toSlider = (t: number) => Math.round((Math.log10(Math.max(T_MIN, t)) - 6) * 250); // 0…1000
const fromSlider = (v: number) => {
  const raw = Math.pow(10, 6 + v / 250);
  const mag = Math.pow(10, Math.floor(Math.log10(raw)) - 1); // round to 2 significant digits
  return Math.round(raw / mag) * mag;
};

interface BudgetPick {
  modelId: string;
  name: string;
  provider: string;
  totalUsd: number;
  intelligenceIndex: number | null;
}

export function Simulator({ catalog, initialCaps, initialBudget }: { catalog: ModelView[]; initialCaps: Capability[]; initialBudget?: number }) {
  const w = workloadStore.use();
  const [caps, setCaps] = useState<Capability[]>(initialCaps);
  const [rows, setRows] = useState<EstimateRow[] | null>(null);
  const [budgetText, setBudgetText] = useState(initialBudget !== undefined ? String(initialBudget) : "");
  const budget = budgetText.trim() === "" || !Number.isFinite(Number(budgetText)) || Number(budgetText) < 0 ? undefined : Number(budgetText);
  const [pick, setPick] = useState<{ best: BudgetPick | null; within: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const ctrl = useRef<AbortController | null>(null);
  const byId = useMemo(() => new Map(catalog.map((m) => [m.id, m])), [catalog]);

  // Keep the URL shareable: /simulate?in=…&out=…&cache=…&caps=…
  useEffect(() => {
    const p = new URLSearchParams({ in: String(w.inputTokens), out: String(w.outputTokens), cache: String(w.cachedInputRatio) });
    if (caps.length) p.set("caps", caps.join(","));
    if (budget !== undefined) p.set("budget", String(budget));
    window.history.replaceState(null, "", `/simulate?${p}`);
  }, [w, caps, budget]);

  // Debounced server ranking via POST /api/estimate.
  useEffect(() => {
    const t = setTimeout(() => {
      ctrl.current?.abort();
      const c = new AbortController();
      ctrl.current = c;
      setLoading(true);
      fetch("/api/estimate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inputTokens: w.inputTokens, outputTokens: w.outputTokens, cachedInputRatio: w.cachedInputRatio, requiredCapabilities: caps, budgetUsd: budget }),
        signal: c.signal,
      })
        .then((r) => r.json())
        .then((b) => {
          setRows(b.data);
          setPick(budget === undefined ? null : { best: b.meta.bestWithinBudget, within: b.meta.withinBudget });
        })
        .catch(() => {})
        .finally(() => ctrl.current === c && setLoading(false));
    }, 120);
    return () => clearTimeout(t);
  }, [w.inputTokens, w.outputTokens, w.cachedInputRatio, caps, budget]);

  const setTokens = (k: "inputTokens" | "outputTokens", v: number) => workloadStore.set({ ...w, presetId: null, [k]: v });
  const priced = (rows ?? []).filter((r) => r.totalUsd > 0);
  const best = priced[0];
  const worst = priced.at(-1);
  const max = worst?.totalUsd ?? 1;

  return (
    <div className="grid gap-8 lg:grid-cols-[380px_1fr]">
      {/* Controls */}
      <section aria-label="Workload" className="space-y-6 lg:sticky lg:top-24 lg:self-start">
        <div>
          <h2 className="mb-3 text-[11px] font-semibold tracking-[0.14em] text-ink-3 uppercase">Start from a workload</h2>
          <div className="grid gap-2">
            {WORKLOAD_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id)}
                aria-pressed={w.presetId === p.id}
                className={cn(
                  "rounded-xl border px-4 py-3 text-left transition active:scale-[0.99]",
                  w.presetId === p.id ? "border-ink bg-ink text-bg" : "border-line bg-surface hover:border-line-strong",
                )}
              >
                <span className="flex items-baseline justify-between gap-2">
                  <span className="font-medium">{p.label}</span>
                  <span className={cn("num text-xs", w.presetId === p.id ? "text-bg/70" : "text-ink-3")}>
                    {formatTokens(p.inputTokens)} / {formatTokens(p.outputTokens)}
                  </span>
                </span>
                <span className={cn("mt-0.5 block text-xs", w.presetId === p.id ? "text-bg/70" : "text-ink-3")}>{p.hint}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-5 rounded-2xl border border-line bg-surface p-5">
          <Slider label="Input tokens / month" value={w.inputTokens} onChange={(v) => setTokens("inputTokens", v)} />
          <Slider label="Output tokens / month" value={w.outputTokens} onChange={(v) => setTokens("outputTokens", v)} />
          <label className="block">
            <span className="flex items-baseline justify-between text-xs text-ink-2">
              Prompt-cache hit rate
              <span className="num text-sm font-semibold text-ink">{Math.round(w.cachedInputRatio * 100)}%</span>
            </span>
            <input
              type="range"
              min={0}
              max={95}
              step={5}
              value={Math.round(w.cachedInputRatio * 100)}
              onChange={(e) => workloadStore.set({ ...w, presetId: null, cachedInputRatio: Number(e.target.value) / 100 })}
              style={{ "--fill": `${(w.cachedInputRatio * 100) / 0.95}%` } as React.CSSProperties}
              className="mt-3 w-full"
            />
            <span className="mt-1 block text-[11px] text-ink-3">Repeated system prompts & documents billed at the cached rate (where offered).</span>
          </label>
        </div>

        <fieldset>
          <legend className="mb-2 text-[11px] font-semibold tracking-[0.14em] text-ink-3 uppercase">Must support</legend>
          <div className="flex flex-wrap gap-1.5">
            {CAPABILITIES.map((c) => {
              const on = caps.includes(c);
              return (
                <button
                  key={c}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setCaps(on ? caps.filter((x) => x !== c) : [...caps, c])}
                  className={cn("rounded-full border px-3 py-1.5 text-[13px] transition", on ? "border-ink bg-ink text-bg" : "border-line bg-surface text-ink-2 hover:text-ink")}
                >
                  {CAPABILITY_LABELS[c]}
                </button>
              );
            })}
          </div>
        </fieldset>

        <label className="block rounded-2xl border border-line bg-surface p-5">
          <span className="text-[11px] font-semibold tracking-[0.14em] text-ink-3 uppercase">Budget mode</span>
          <span className="mt-1 block text-xs text-ink-2">Set a monthly budget to find the smartest model that fits it.</span>
          <span className="mt-3 flex items-center rounded-xl border border-line bg-bg focus-within:border-ink">
            <span className="num pl-3 text-ink-3">$</span>
            <input
              inputMode="decimal"
              value={budgetText}
              onChange={(e) => setBudgetText(e.target.value.replace(/[^0-9.]/g, ""))}
              placeholder="e.g. 50"
              aria-label="Monthly budget in US dollars"
              className="num h-10 flex-1 bg-transparent px-2 text-sm outline-none"
            />
            <span className="pr-3 text-xs text-ink-3">/ month</span>
            {budgetText && (
              <button type="button" onClick={() => setBudgetText("")} className="mr-2 rounded-md px-2 py-1 text-xs text-ink-3 hover:bg-surface-2 hover:text-ink">Clear</button>
            )}
          </span>
        </label>
      </section>

      {/* Results */}
      <section aria-label="Ranked monthly cost" aria-busy={loading} className="min-w-0 space-y-5">
        {budget !== undefined && pick ? (
          <BudgetHero budget={budget} pick={pick} cheapest={best} />
        ) : best && worst ? (
          <div className="rise grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-[1.4fr_1fr]">
            <div className="bg-ink p-6 text-bg">
              <div className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.14em] text-bg/60 uppercase">
                <Trophy className="size-3.5 text-accent" /> Cheapest that qualifies
              </div>
              <Link href={`/models/${best.modelId}`} className="mt-2 block font-display text-4xl leading-tight hover:underline hover:decoration-accent">
                {best.name}
              </Link>
              <div className="mt-1 text-sm text-bg/60">{best.provider}</div>
              <AnimatedNumber value={best.totalUsd} format={(n) => formatUsd(n)} className="num mt-4 block text-5xl font-semibold tracking-tight" />
              <div className="text-sm text-bg/60">per month</div>
            </div>
            <div className="flex flex-col justify-between gap-4 bg-surface p-6">
              <div>
                <div className="text-[11px] font-semibold tracking-[0.14em] text-ink-3 uppercase">Most expensive option</div>
                <div className="mt-1 font-medium">{worst.name}</div>
                <AnimatedNumber value={worst.totalUsd} format={(n) => formatUsd(n)} className="num text-2xl font-semibold" />
              </div>
              <p className="text-sm text-ink-2">
                Picking well saves <b className="num text-ink">{formatUsd(worst.totalUsd - best.totalUsd)}</b> a month —{" "}
                <b className="num text-accent-text">{worst.multipleOfCheapest}×</b> the price for the same workload.
              </p>
            </div>
          </div>
        ) : (
          <div className="skeleton h-48" />
        )}

        <div className="flex items-center justify-between text-xs text-ink-3">
          <span>
            <span className="num font-semibold text-ink">{rows?.length ?? "…"}</span> qualifying models · ranked by <code className="num">POST /api/estimate</code>
          </span>
          <span className="flex items-center gap-3">
            <Legend className="bg-accent" label="Input" />
            <Legend className="bg-accent/40" label="Cached" />
            <Legend className="bg-ink" label="Output" />
          </span>
        </div>

        {rows?.length === 0 && (
          <div className="rounded-2xl border border-dashed border-line-strong bg-surface px-6 py-12 text-center">
            <p className="font-display text-2xl">No model has all of those capabilities</p>
            <button type="button" onClick={() => setCaps([])} className="mt-4 rounded-full bg-ink px-4 py-2 text-sm text-bg">Clear requirements</button>
          </div>
        )}

        <ol className={cn("space-y-1.5 transition-opacity", loading && "opacity-60")}>
          {rows?.map((r) => {
            const m = byId.get(r.modelId);
            const pct = (v: number) => (max > 0 ? (v / max) * 100 : 0);
            return (
              <li
                key={r.modelId}
                className={cn(
                  "rise grid grid-cols-[28px_minmax(0,1fr)_96px] items-center gap-3 rounded-xl border border-transparent bg-surface px-3 py-2.5 transition hover:border-line sm:grid-cols-[28px_200px_1fr_110px]",
                  budget !== undefined && r.totalUsd > budget && "opacity-40",
                  pick?.best?.modelId === r.modelId && "border-accent",
                )}
              >
                <span className="num text-xs text-ink-3">{r.rank}</span>
                <Link href={`/models/${r.modelId}`} className="flex min-w-0 items-center gap-2 text-sm hover:underline">
                  {m && <ProviderDot id={m.providerId} />}
                  <span className="truncate">{r.name}</span>
                </Link>
                <span className="col-span-3 order-last flex h-2.5 overflow-hidden rounded-full bg-surface-2 sm:order-none sm:col-span-1" title={`Input ${formatUsd(r.inputUsd)} · Cached ${formatUsd(r.cachedInputUsd)} · Output ${formatUsd(r.outputUsd)}`}>
                  <span className="h-full bg-accent transition-[width] duration-500" style={{ width: `${pct(r.inputUsd).toFixed(2)}%` }} />
                  <span className="h-full bg-accent/40 transition-[width] duration-500" style={{ width: `${pct(r.cachedInputUsd).toFixed(2)}%` }} />
                  <span className="h-full bg-ink transition-[width] duration-500" style={{ width: `${pct(r.outputUsd).toFixed(2)}%` }} />
                </span>
                <span className="text-right">
                  <AnimatedNumber value={r.totalUsd} format={(n) => formatUsd(n)} className="num text-sm font-semibold" />
                  {r.multipleOfCheapest && r.multipleOfCheapest > 1 && <span className="num ml-1.5 text-[11px] text-ink-3">{r.multipleOfCheapest}×</span>}
                  {budget !== undefined && r.totalUsd > budget && <span className="block text-[10px] text-ink-3">over budget</span>}
                </span>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}

function BudgetHero({ budget, pick, cheapest }: { budget: number; pick: { best: BudgetPick | null; within: number }; cheapest?: EstimateRow }) {
  if (!pick.best) {
    return (
      <div className="rise rounded-2xl border border-dashed border-line-strong bg-surface p-6">
        <div className="text-[11px] font-semibold tracking-[0.14em] text-ink-3 uppercase">Budget mode · {formatUsd(budget)}/mo</div>
        <p className="mt-2 font-display text-3xl">Nothing fits that budget</p>
        {cheapest && (
          <p className="mt-2 text-sm text-ink-2">
            The cheapest qualifying option is <b>{cheapest.name}</b> at <b className="num">{formatUsd(cheapest.totalUsd)}</b>/month.
          </p>
        )}
      </div>
    );
  }
  const b = pick.best;
  const headroom = budget - b.totalUsd;
  return (
    <div className="rise grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-[1.4fr_1fr]">
      <div className="bg-ink p-6 text-bg">
        <div className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.14em] text-bg/60 uppercase">
          <Trophy className="size-3.5 text-accent" /> Smartest within {formatUsd(budget)}/mo
        </div>
        <Link href={`/models/${b.modelId}`} className="mt-2 block font-display text-4xl leading-tight hover:underline hover:decoration-accent">{b.name}</Link>
        <div className="mt-1 text-sm text-bg/60">{b.provider} · intelligence {b.intelligenceIndex ?? "not benchmarked"}</div>
        <AnimatedNumber value={b.totalUsd} format={(n) => formatUsd(n)} className="num mt-4 block text-5xl font-semibold tracking-tight" />
        <div className="text-sm text-bg/60">per month</div>
      </div>
      <div className="flex flex-col justify-between gap-4 bg-surface p-6">
        <div>
          <div className="text-[11px] font-semibold tracking-[0.14em] text-ink-3 uppercase">Headroom</div>
          <AnimatedNumber value={headroom} format={(n) => formatUsd(n)} className="num text-2xl font-semibold" />
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-surface-2">
            <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${Math.min(100, (b.totalUsd / budget) * 100).toFixed(1)}%` }} />
          </div>
          <div className="num mt-1 text-xs text-ink-3">{((b.totalUsd / budget) * 100).toFixed(0)}% of budget used</div>
        </div>
        <p className="text-sm text-ink-2"><b className="num text-ink">{pick.within}</b> qualifying models fit this budget. Picked for the highest intelligence index; ties go to the cheaper one.</p>
      </div>
    </div>
  );
}

function Slider({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const v = toSlider(value);
  return (
    <label className="block">
      <span className="flex items-baseline justify-between text-xs text-ink-2">
        {label}
        <span className="num text-sm font-semibold text-ink">{formatTokens(value)}</span>
      </span>
      <input
        type="range"
        min={0}
        max={1000}
        value={v}
        onChange={(e) => onChange(fromSlider(Number(e.target.value)))}
        style={{ "--fill": `${v / 10}%` } as React.CSSProperties}
        className="mt-3 w-full"
        aria-valuetext={`${formatTokens(value)} tokens per month`}
      />
      <span className="num mt-1 flex justify-between text-[10px] text-ink-3">
        <span>{formatTokens(T_MIN)}</span>
        <span>{formatTokens(T_MAX)}</span>
      </span>
    </label>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="flex items-center gap-1">
      <span className={cn("size-2 rounded-full", className)} />
      {label}
    </span>
  );
}
