"use client";

import { Check, Minus, Plus, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AnimatedNumber } from "@/components/animated-number";
import { ProviderDot, SpeedGlyph } from "@/components/ui";
import { cn } from "@/lib/cn";
import { estimateMonthlyCost, WORKLOAD_PRESETS } from "@/lib/cost";
import { formatDate, formatPrice, formatTokens, formatUsd } from "@/lib/format";
import { applyPreset, duelStore, MAX_DUEL, workloadStore } from "@/lib/stores";
import { CAPABILITIES, CAPABILITY_LABELS, type ModelView } from "@/lib/types";

const ratio = (a: number, b: number) => (b > 0 ? a / b : Infinity);
const fmtRatio = (r: number) => (r >= 10 ? `${Math.round(r)}×` : `${r.toFixed(1)}×`);

/** Model Duel: 2–3 models side by side, differences made obvious. */
export function Duel({ catalog, urlIds }: { catalog: ModelView[]; urlIds: string[] }) {
  const stored = duelStore.use();
  const w = workloadStore.use();
  // A shared link (/duel?ids=a,b) wins on first load; after that the pinned set is the source of truth.
  const [fromUrl, setFromUrl] = useState<string[] | null>(urlIds.length ? urlIds.slice(0, MAX_DUEL) : null);
  const ids = fromUrl ?? stored;

  useEffect(() => {
    if (urlIds.length) duelStore.set(urlIds.slice(0, MAX_DUEL));
  }, [urlIds]);
  useEffect(() => {
    window.history.replaceState(null, "", ids.length ? `/duel?ids=${ids.join(",")}` : "/duel");
  }, [ids]);

  const models = ids.map((id) => catalog.find((m) => m.id === id)).filter((m): m is ModelView => Boolean(m)).slice(0, MAX_DUEL);
  const costs = useMemo(() => models.map((m) => estimateMonthlyCost(m, w).totalUsd), [models, w]);
  const setIds = (next: string[]) => {
    setFromUrl(null);
    duelStore.set(next.slice(0, MAX_DUEL));
  };

  if (models.length < 2) {
    return <Picker catalog={catalog} models={models} onChange={setIds} />;
  }

  const cheapestIdx = argMin(costs);
  const smartestIdx = argMax(models.map((m) => m.intelligenceIndex ?? -1));
  const biggestIdx = argMax(models.map((m) => m.contextWindow));
  const maxCtx = Math.max(...models.map((m) => m.contextWindow));
  const maxBlended = Math.max(...models.map((m) => m.blendedPrice), 0.0001);
  const maxCost = Math.max(...costs, 0.0001);
  const cols = { gridTemplateColumns: `160px repeat(${models.length}, minmax(180px, 1fr))` };

  return (
    <div className="space-y-6">
      {/* Verdict */}
      <div className="grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-3">
        <Verdict label={`Cheapest for ${presetName(w.presetId)}`} model={models[cheapestIdx]} value={`${formatUsd(costs[cheapestIdx])}/mo`} accent />
        <Verdict label="Most intelligent" model={models[smartestIdx]} value={models[smartestIdx].intelligenceIndex ? `${models[smartestIdx].intelligenceIndex} index` : "not benchmarked"} />
        <Verdict label="Largest context" model={models[biggestIdx]} value={`${formatTokens(models[biggestIdx].contextWindow)} tokens`} />
      </div>

      <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
        <div className="min-w-[640px]">
          {/* Column headers */}
          <div className="sticky top-0 grid items-stretch border-b border-line" style={cols}>
            <div className="p-4 text-[11px] font-semibold tracking-[0.14em] text-ink-3 uppercase">Model</div>
            {models.map((m) => (
              <div key={m.id} className="flex items-start justify-between gap-2 border-l border-line p-4">
                <Link href={`/models/${m.id}`} className="min-w-0">
                  <span className="flex items-center gap-2"><ProviderDot id={m.providerId} /><span className="truncate font-display text-2xl leading-tight">{m.name}</span></span>
                  <span className="mt-0.5 block pl-4.5 text-xs text-ink-3">{m.provider}</span>
                </Link>
                <button type="button" onClick={() => setIds(ids.filter((x) => x !== m.id))} aria-label={`Remove ${m.name}`} className="rounded-full p-1 text-ink-3 hover:bg-surface-2 hover:text-ink">
                  <X className="size-4" />
                </button>
              </div>
            ))}
          </div>

          <Section title="Monthly cost" cols={cols}>
            <div className="flex flex-wrap gap-1 px-4 pb-3" style={{ gridColumn: "1 / -1" }}>
              {WORKLOAD_PRESETS.map((p) => (
                <button key={p.id} type="button" onClick={() => applyPreset(p.id)} aria-pressed={w.presetId === p.id}
                  className={cn("rounded-full border px-2.5 py-1 text-xs", w.presetId === p.id ? "border-accent bg-accent-soft" : "border-line text-ink-2 hover:text-ink")}>
                  {p.label}
                </button>
              ))}
            </div>
            <Label>{formatTokens(w.inputTokens)} in · {formatTokens(w.outputTokens)} out</Label>
            {models.map((m, i) => (
              <Cell key={m.id} highlight={i === cheapestIdx}>
                <AnimatedNumber value={costs[i]} format={(n) => formatUsd(n)} className="num text-3xl font-semibold tracking-tight" />
                <ScaleBar pct={(costs[i] / maxCost) * 100} tone={i === cheapestIdx ? "good" : "accent"} />
                <span className="mt-1 block text-xs text-ink-3">
                  {i === cheapestIdx ? "Cheapest" : `${fmtRatio(ratio(costs[i], costs[cheapestIdx]))} the cheapest`}
                </span>
              </Cell>
            ))}
          </Section>

          <Section title="Price per 1M tokens" cols={cols}>
            {(["input", "output"] as const).map((k) => (
              <Row key={k} label={k === "input" ? "Input" : "Output"} models={models} best={argMin(models.map((m) => m.pricing[k]))}
                render={(m) => <span className="num text-lg">{formatPrice(m.pricing[k])}</span>} />
            ))}
            <Row label="Blended (3:1)" models={models} best={argMin(models.map((m) => m.blendedPrice))}
              render={(m) => (
                <>
                  <span className="num text-lg font-semibold">{formatPrice(m.blendedPrice)}</span>
                  <ScaleBar pct={(m.blendedPrice / maxBlended) * 100} tone="accent" />
                </>
              )} />
            <Row label="Cached input" models={models} render={(m) => <span className="num">{formatPrice(m.pricing.cachedInput)}</span>} />
          </Section>

          <Section title="Context window" cols={cols}>
            <Label>Drawn to scale</Label>
            {models.map((m) => (
              <Cell key={m.id}>
                <span className="num text-lg font-semibold">{formatTokens(m.contextWindow)}</span>
                <ScaleBar pct={(m.contextWindow / maxCtx) * 100} tone="ink" thick />
                <span className="mt-1 block text-xs text-ink-3">
                  {m.contextWindow === maxCtx ? "Largest" : `${fmtRatio(ratio(maxCtx, m.contextWindow))} smaller than the largest`}
                </span>
              </Cell>
            ))}
            <Row label="Max output" models={models} best={argMax(models.map((m) => m.maxOutputTokens ?? 0))} render={(m) => <span className="num">{formatTokens(m.maxOutputTokens)}</span>} />
          </Section>

          <Section title="Capabilities" cols={cols}>
            {CAPABILITIES.map((c) => {
              const values = models.map((m) => m.capabilities[c]);
              const gap = values.some(Boolean) && !values.every(Boolean);
              return (
                <div key={c} className={cn("contents", gap && "[&>*]:bg-accent-soft/40")}>
                  <Label>
                    {CAPABILITY_LABELS[c]}
                    {gap && <span className="ml-2 rounded-full bg-accent px-1.5 py-px text-[10px] font-semibold text-accent-ink">gap</span>}
                  </Label>
                  {models.map((m) => (
                    <Cell key={m.id}>
                      {m.capabilities[c] ? (
                        <span className="inline-flex items-center gap-1.5 text-sm"><Check className="size-4 text-good" /> Yes</span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-sm text-ink-3"><Minus className="size-4" /> No</span>
                      )}
                    </Cell>
                  ))}
                </div>
              );
            })}
          </Section>

          <Section title="Profile" cols={cols}>
            <Row label="Intelligence" models={models} best={smartestIdx} render={(m) => (
              <>
                <span className="num text-lg">{m.intelligenceIndex ?? "—"}</span>
                {m.intelligenceIndex != null && <ScaleBar pct={m.intelligenceIndex} tone="ink" />}
              </>
            )} />
            <Row label="Speed tier" models={models} render={(m) => <SpeedGlyph tier={m.speedTier} withLabel />} />
            <Row label="Released" models={models} render={(m) => <span className="num text-sm">{formatDate(m.releaseDate)}</span>} />
            <Row label="Knowledge" models={models} render={(m) => <span className="num text-sm">{m.knowledgeCutoff ?? "—"}</span>} />
            <Row label="API providers" models={models} best={argMax(models.map((m) => m.providerCount))} render={(m) => <span className="num text-sm">{m.providerCount}</span>} />
          </Section>
        </div>
      </div>

      {models.length < MAX_DUEL && <Picker catalog={catalog} models={models} onChange={setIds} compact />}
    </div>
  );
}

function presetName(id: string | null) {
  return WORKLOAD_PRESETS.find((p) => p.id === id)?.label ?? "your workload";
}
function argMin(xs: number[]) {
  return xs.reduce((best, v, i) => (v < xs[best] ? i : best), 0);
}
function argMax(xs: number[]) {
  return xs.reduce((best, v, i) => (v > xs[best] ? i : best), 0);
}

function Verdict({ label, model, value, accent }: { label: string; model: ModelView; value: string; accent?: boolean }) {
  return (
    <div className={cn("p-5", accent ? "bg-ink text-bg" : "bg-surface")}>
      <div className={cn("text-[11px] font-semibold tracking-[0.14em] uppercase", accent ? "text-bg/60" : "text-ink-3")}>{label}</div>
      <div className="mt-1 font-display text-2xl leading-tight">{model.name}</div>
      <div className={cn("num mt-1 text-sm", accent ? "text-accent-text" : "text-ink-2")}>{value}</div>
    </div>
  );
}

function Section({ title, cols, children }: { title: string; cols: React.CSSProperties; children: React.ReactNode }) {
  return (
    <section className="border-b border-line last:border-0">
      <h3 className="px-4 pt-5 pb-2 text-[11px] font-semibold tracking-[0.14em] text-accent-text uppercase">{title}</h3>
      <div className="grid" style={cols}>{children}</div>
    </section>
  );
}
function Label({ children }: { children: React.ReactNode }) {
  return <div className="flex items-center px-4 py-3 text-sm text-ink-2">{children}</div>;
}
function Cell({ children, highlight }: { children: React.ReactNode; highlight?: boolean }) {
  return <div className={cn("border-l border-line px-4 py-3", highlight && "bg-good-soft/50")}>{children}</div>;
}
function Row({ label, models, render, best }: { label: string; models: ModelView[]; render: (m: ModelView) => React.ReactNode; best?: number }) {
  return (
    <>
      <Label>{label}</Label>
      {models.map((m, i) => (
        <Cell key={m.id}>
          <div className={cn(best === i && models.length > 1 && "font-semibold text-good")}>{render(m)}</div>
        </Cell>
      ))}
    </>
  );
}
function ScaleBar({ pct, tone, thick }: { pct: number; tone: "accent" | "ink" | "good"; thick?: boolean }) {
  return (
    <span className={cn("mt-2 block overflow-hidden rounded-full bg-surface-2", thick ? "h-3" : "h-1.5")}>
      <span className={cn("block h-full rounded-full transition-[width] duration-500", tone === "accent" ? "bg-accent" : tone === "good" ? "bg-good" : "bg-ink")}
        style={{ width: `${Math.max(2, Math.min(100, pct)).toFixed(2)}%` }} />
    </span>
  );
}

function Picker({ catalog, models, onChange, compact }: { catalog: ModelView[]; models: ModelView[]; onChange: (ids: string[]) => void; compact?: boolean }) {
  const ids = models.map((m) => m.id);
  const suggestions = [
    ["claude-sonnet-5-5", "gpt-6.2-sol", "gemini-4-hydrogen"],
    ["deepseek-v4-flash", "qwen3.8-flash", "mimo-v2.6-flash"],
    ["claude-fable-5-2", "gpt-6.2-astra", "gemini-4-neon"],
  ];
  return (
    <div className={cn("rounded-2xl border border-dashed border-line-strong bg-surface p-6", !compact && "py-12 text-center")}>
      {!compact && (
        <>
          <h2 className="font-display text-3xl">Pick 2–3 models to duel</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-ink-2">Pin models with the <Plus className="inline size-3.5" /> button in the explorer, choose below, or start from a classic matchup.</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {[["Mid-tier showdown", suggestions[0]], ["Budget sprinters", suggestions[1]], ["Frontier heavyweights", suggestions[2]]].map(([label, s]) => (
              <button key={label as string} type="button" onClick={() => onChange(s as string[])} className="rounded-full border border-line px-4 py-2 text-sm hover:border-ink">
                {label as string}
              </button>
            ))}
          </div>
        </>
      )}
      <label className={cn("mt-5 inline-flex items-center gap-2 text-sm", compact && "mt-0")}>
        <span className="text-ink-2">{compact ? "Add a challenger:" : "Or add:"}</span>
        <select
          value=""
          onChange={(e) => e.target.value && onChange([...ids, e.target.value])}
          className="h-10 rounded-xl border border-line bg-bg px-3 text-sm"
        >
          <option value="">Choose a model…</option>
          {catalog.filter((m) => !ids.includes(m.id)).map((m) => <option key={m.id} value={m.id}>{m.name} — {m.provider}</option>)}
        </select>
      </label>
      {models.length > 0 && !compact && <p className="mt-3 text-xs text-ink-3">Selected: {models.map((m) => m.name).join(", ")}</p>}
    </div>
  );
}
