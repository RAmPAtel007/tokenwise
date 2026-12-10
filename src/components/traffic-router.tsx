"use client";

import { ArrowDown, Plus, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AnimatedNumber } from "@/components/animated-number";
import { ProviderDot } from "@/components/ui";
import { cn } from "@/lib/cn";
import { WORKLOAD_PRESETS } from "@/lib/cost";
import { formatTokens, formatUsd } from "@/lib/format";
import { MAX_TIERS, ROUTER_PRESETS, defaultTiers, rebalance, simulateRouting, type RouteTier } from "@/lib/router";
import { applyPreset, workloadStore } from "@/lib/stores";
import type { Model } from "@/lib/types";

const TIER_COLORS = ["var(--good)", "#6b7bd6", "var(--accent)"];
const TIER_NAMES = ["Tier 1", "Tier 2", "Tier 3"];

export function TrafficRouter({ models, initialTiers }: { models: Model[]; initialTiers: RouteTier[] }) {
  const w = workloadStore.use();
  const [tiers, setTiers] = useState<RouteTier[]>(initialTiers);
  const sorted = useMemo(() => [...models].sort((a, b) => a.name.localeCompare(b.name)), [models]);

  const result = useMemo(() => {
    try {
      return simulateRouting(models, { inputTokens: w.inputTokens, outputTokens: w.outputTokens, cachedInputRatio: w.cachedInputRatio }, tiers);
    } catch {
      return null;
    }
  }, [models, tiers, w.inputTokens, w.outputTokens, w.cachedInputRatio]);

  useEffect(() => {
    window.history.replaceState(null, "", `/router?r=${tiers.map((t) => `${t.modelId}:${t.share}`).join(",")}`);
  }, [tiers]);

  const activePreset = ROUTER_PRESETS.find((p) => p.shares.length === tiers.length && p.shares.every((s, i) => s === tiers[i].share))?.id;
  const setShare = (i: number, v: number) => {
    const shares = rebalance(tiers.map((t) => t.share), i, v);
    setTiers(tiers.map((t, j) => ({ ...t, share: shares[j] })));
  };
  const setModel = (i: number, id: string) => setTiers(tiers.map((t, j) => (j === i ? { ...t, modelId: id } : t)));
  const removeTier = (i: number) => {
    const rest = tiers.filter((_, j) => j !== i);
    const shares = rebalance(rest.map((t) => t.share), 0, rest[0].share + tiers[i].share);
    setTiers(rest.map((t, j) => ({ ...t, share: shares[j] })));
  };
  const addTier = () => {
    const used = new Set(tiers.map((t) => t.modelId));
    const next = sorted.find((m) => !used.has(m.id) && m.intelligenceIndex !== null) ?? sorted.find((m) => !used.has(m.id));
    if (!next) return;
    const withNew = [...tiers, { modelId: next.id, share: 0 }];
    const shares = rebalance(withNew.map((t) => t.share), withNew.length - 1, 10);
    setTiers(withNew.map((t, j) => ({ ...t, share: shares[j] })));
  };
  const applyRouterPreset = (shares: number[]) => setTiers(defaultTiers(models, shares));

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_420px]">
      <section aria-label="Routing plan" className="space-y-5">
        <div className="flex flex-wrap gap-1.5">
          {ROUTER_PRESETS.map((p) => (
            <button key={p.id} type="button" aria-pressed={activePreset === p.id} onClick={() => applyRouterPreset(p.shares)}
              className={cn("rounded-full border px-3 py-1.5 text-[13px] transition active:scale-95", activePreset === p.id ? "border-ink bg-ink text-bg" : "border-line bg-surface text-ink-2 hover:text-ink")}>
              {p.label} <span className="num ml-1 text-[11px]">{p.shares.join("/")}</span>
            </button>
          ))}
        </div>

        <ol className="space-y-3">
          {tiers.map((t, i) => {
            const m = models.find((x) => x.id === t.modelId);
            return (
              <li key={i} className="rise rounded-2xl border border-line bg-surface p-5">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.14em] text-ink-3 uppercase">
                    <span className="size-2.5 rounded-full" style={{ background: TIER_COLORS[i] }} />
                    {TIER_NAMES[i]}
                  </span>
                  <label className="min-w-0 flex-1">
                    <span className="sr-only">Model for {TIER_NAMES[i]}</span>
                    <select value={t.modelId} onChange={(e) => setModel(i, e.target.value)}
                      className="w-full truncate rounded-lg border border-line bg-bg px-3 py-2 text-sm focus-visible:border-ink">
                      {sorted.map((o) => (
                        <option key={o.id} value={o.id} disabled={o.id !== t.modelId && tiers.some((x) => x.modelId === o.id)}>
                          {o.name} · {o.provider}{o.intelligenceIndex !== null ? ` · IQ ${o.intelligenceIndex}` : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                  {tiers.length > 1 && (
                    <button type="button" onClick={() => removeTier(i)} aria-label={`Remove ${TIER_NAMES[i]}`} className="grid size-8 place-items-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-ink">
                      <X className="size-4" />
                    </button>
                  )}
                </div>
                <label className="mt-4 block">
                  <span className="flex items-baseline justify-between text-sm">
                    <span className="text-ink-2">Share of requests</span>
                    <span className="num text-lg font-semibold">{t.share}%</span>
                  </span>
                  <input type="range" min={0} max={100} step={1} value={t.share} onChange={(e) => setShare(i, Number(e.target.value))}
                    disabled={tiers.length === 1} aria-valuetext={`${t.share}% of requests`}
                    style={{ "--fill": `${t.share}%` } as React.CSSProperties} className="mt-2 w-full" />
                </label>
                {m && result && (
                  <p className="num mt-3 text-xs text-ink-3">
                    {formatTokens(result.tiers[i].inputTokens)} in · {formatTokens(result.tiers[i].outputTokens)} out ·{" "}
                    <span className="text-ink">{formatUsd(result.tiers[i].costUsd)}</span>/mo · {result.tiers[i].costShare}% of the bill
                  </p>
                )}
              </li>
            );
          })}
        </ol>

        {tiers.length < MAX_TIERS && (
          <button type="button" onClick={addTier} className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-line-strong py-3 text-sm text-ink-2 transition hover:border-ink hover:text-ink">
            <Plus className="size-4" /> Add a tier
          </button>
        )}

        <div>
          <h2 className="mb-2 text-[11px] font-semibold tracking-[0.14em] text-ink-3 uppercase">Monthly workload</h2>
          <div className="flex flex-wrap gap-1.5">
            {WORKLOAD_PRESETS.map((p) => (
              <button key={p.id} type="button" aria-pressed={w.presetId === p.id} onClick={() => applyPreset(p.id)}
                className={cn("rounded-full border px-2.5 py-1 text-xs transition", w.presetId === p.id ? "border-accent bg-accent-soft" : "border-line text-ink-2 hover:text-ink")}>
                {p.label} <span className="num">{formatTokens(p.inputTokens)}/{formatTokens(p.outputTokens)}</span>
              </button>
            ))}
            {w.presetId === null && <Link href="/simulate" className="rounded-full border border-accent bg-accent-soft px-2.5 py-1 text-xs">Custom (edit in Simulator)</Link>}
          </div>
        </div>
      </section>

      <aside aria-label="Routed bill" aria-live="polite" className="space-y-4 lg:sticky lg:top-24 lg:self-start">
        {result ? (
          <>
            <div className="rounded-2xl bg-ink p-6 text-bg">
              <p className="text-[11px] font-semibold tracking-[0.14em] text-accent-on-ink uppercase">Routed monthly bill</p>
              <AnimatedNumber value={result.totalUsd} format={(n) => formatUsd(n)} className="num mt-1 block font-display text-6xl leading-none" />
              <div className="mt-5 space-y-2">
                <StackedBar label="Traffic" parts={result.tiers.map((t) => t.share)} />
                <StackedBar label="Cost" parts={result.tiers.map((t) => t.costShare)} />
              </div>
              <ArrowDown className="mx-auto my-4 size-4 text-bg/40" />
              <p className="text-sm text-bg/70">
                Everything on <span className="text-bg">{result.baseline.model.name}</span> would cost{" "}
                <span className="num text-bg">{formatUsd(result.baseline.totalUsd)}</span>/mo
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Stat label="Saved per month" tone={result.savingsUsd > 0 ? "good" : "bad"}>
                <AnimatedNumber value={result.savingsUsd} format={(n) => formatUsd(n)} className="num" />
              </Stat>
              <Stat label="vs all-frontier" tone={result.savingsPct > 0 ? "good" : "bad"}>
                <AnimatedNumber value={result.savingsPct} format={(n) => `${n > 0 ? "−" : "+"}${Math.abs(n).toFixed(1)}%`} className="num" />
              </Stat>
              <Stat label="Saved per year">
                <AnimatedNumber value={result.savingsUsd * 12} format={(n) => formatUsd(n)} className="num" />
              </Stat>
              <Stat label="Blended intelligence">
                <span className="num">{result.blendedIntelligence ?? "—"}</span>
                {result.baseline.intelligence !== null && <span className="num ml-1 text-xs text-ink-3">vs {result.baseline.intelligence}</span>}
              </Stat>
            </div>
            <p className="text-xs leading-relaxed text-ink-3">
              Blended intelligence is the traffic-weighted benchmark score — a rough proxy that assumes your router escalates the hard requests to the stronger tiers.
            </p>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-3">
              {result.tiers.map((t, i) => (
                <Link key={t.model.id} href={`/models/${t.model.id}`} className="flex items-center gap-1.5 hover:text-ink">
                  <span className="size-2 rounded-full" style={{ background: TIER_COLORS[i] }} /><ProviderDot id={t.model.providerId} /> {t.model.name}
                </Link>
              ))}
            </p>
          </>
        ) : (
          <p role="alert" className="rounded-xl bg-bad-soft px-4 py-3 text-sm text-bad">Pick a different model for each tier.</p>
        )}
      </aside>
    </div>
  );
}

function StackedBar({ label, parts }: { label: string; parts: number[] }) {
  return (
    <div className="flex items-center gap-3 text-xs">
      <span className="w-12 text-bg/60">{label}</span>
      <span className="flex h-3 flex-1 overflow-hidden rounded-full bg-bg/10">
        {parts.map((p, i) => (
          <span key={i} className="h-full transition-[width] duration-500" style={{ width: `${p.toFixed(2)}%`, background: TIER_COLORS[i] }} title={`${p}%`} />
        ))}
      </span>
    </div>
  );
}

function Stat({ label, tone, children }: { label: string; tone?: "good" | "bad"; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4">
      <p className="text-[11px] text-ink-3">{label}</p>
      <p className={cn("mt-1 text-xl font-semibold", tone === "good" && "text-good", tone === "bad" && "text-bad")}>{children}</p>
    </div>
  );
}
