"use client";

import { Check, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AnimatedNumber } from "@/components/animated-number";
import { Bar, ProviderDot, SpeedGlyph } from "@/components/ui";
import { cn } from "@/lib/cn";
import { estimateMonthlyCost } from "@/lib/cost";
import { formatPrice, formatTokens, formatUsd, logPercent } from "@/lib/format";
import { duelStore, toggleDuel, ui, workloadStore } from "@/lib/stores";
import { CAPABILITIES, CAPABILITY_LABELS, type ModelView } from "@/lib/types";

/** Dense "ledger" of models: every row reads left→right as a decision. */
export function ModelRows({ models, scale }: { models: ModelView[]; scale: { minPrice: number; maxPrice: number; maxContext: number } }) {
  const workload = workloadStore.use();
  const duel = duelStore.use();
  const costs = models.map((m) => estimateMonthlyCost(m, workload).totalUsd);
  const maxCost = Math.max(...costs, 0.01);

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="hidden grid-cols-[minmax(240px,2.2fr)_1.3fr_1fr_1.2fr_64px_1.3fr_44px] items-center gap-4 border-b border-line px-5 py-3 text-[11px] font-semibold tracking-[0.12em] text-ink-3 uppercase lg:grid">
        <span>Model</span>
        <span>Blended / 1M</span>
        <span>In · Out</span>
        <span>Context</span>
        <span title="Artificial Analysis Intelligence Index">IQ</span>
        <span className="text-right">Monthly (your workload)</span>
        <span className="sr-only">Pin</span>
      </div>
      <ul>
        {models.map((m, i) => (
          <Row key={m.id} m={m} i={i} cost={costs[i]} maxCost={maxCost} pinned={duel.includes(m.id)} scale={scale} />
        ))}
      </ul>
    </div>
  );
}

function Row({ m, i, cost, maxCost, pinned, scale }: { m: ModelView; i: number; cost: number; maxCost: number; pinned: boolean; scale: { minPrice: number; maxPrice: number; maxContext: number } }) {
  const [bump, setBump] = useState(0);
  const caps = CAPABILITIES.filter((c) => m.capabilities[c]);

  return (
    <li className="rise group relative border-b border-line last:border-0" style={{ animationDelay: `${Math.min(i, 12) * 18}ms` }}>
      <div className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-3 px-5 py-4 transition-colors hover:bg-surface-2/60 lg:grid-cols-[minmax(240px,2.2fr)_1.3fr_1fr_1.2fr_64px_1.3fr_44px] lg:items-center">
        {/* Model */}
        <div className="min-w-0">
          <Link href={`/models/${m.id}`} className="flex items-center gap-2.5 after:absolute after:inset-0">
            <ProviderDot id={m.providerId} />
            <span className="truncate text-[15px] font-medium group-hover:underline group-hover:decoration-accent group-hover:underline-offset-4">{m.name}</span>
            <SpeedGlyph tier={m.speedTier} />
            {m.priceChange && m.priceChange.inputPct !== 0 && (
              <span
                title={`Community-verified price change on ${m.priceChange.at.slice(0, 10)}`}
                className={cn("num rounded-full px-1.5 py-px text-[10px] font-semibold", m.priceChange.inputPct < 0 ? "bg-good-soft text-good" : "bg-bad-soft text-bad")}
              >
                {m.priceChange.inputPct < 0 ? "Price cut " : "Price up "}{m.priceChange.inputPct > 0 ? "+" : ""}{m.priceChange.inputPct}%
              </span>
            )}
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 pl-5 text-xs text-ink-3">
            <span>{m.provider}</span>
            {caps.length > 0 && <span aria-hidden>·</span>}
            <span className="truncate">{caps.map((c) => CAPABILITY_LABELS[c]).join(" · ")}</span>
          </div>
        </div>

        {/* Mobile: monthly cost on the right of the name */}
        <div className="text-right lg:hidden">
          <AnimatedNumber value={cost} format={(n) => formatUsd(n)} className="num text-lg font-semibold" />
          <div className="text-[11px] text-ink-3">/ month</div>
        </div>

        {/* Blended price */}
        <div className="col-span-2 grid grid-cols-[1fr_auto] items-center gap-3 lg:col-span-1">
          <Bar percent={logPercent(m.blendedPrice, scale.minPrice, scale.maxPrice)} tone="accent" />
          <span className="num w-16 text-right text-sm font-semibold">{formatPrice(m.blendedPrice)}</span>
        </div>

        {/* In / Out */}
        <div className="num hidden text-xs text-ink-2 lg:block">
          {formatPrice(m.pricing.input)} <span className="text-ink-3">/</span> {formatPrice(m.pricing.output)}
        </div>

        {/* Context */}
        <div className="col-span-2 grid grid-cols-[1fr_auto] items-center gap-3 lg:col-span-1">
          <Bar percent={logPercent(m.contextWindow, 100_000, scale.maxContext)} />
          <span className="num w-12 text-right text-xs">{formatTokens(m.contextWindow)}</span>
        </div>

        {/* IQ */}
        <div className="num hidden text-sm lg:block">{m.intelligenceIndex ?? <span className="text-ink-3">—</span>}</div>

        {/* Monthly at workload */}
        <div className="relative hidden lg:block">
          <div className="absolute inset-y-[-6px] right-0 rounded-md bg-accent-soft/70 transition-[width] duration-500" style={{ width: `${Math.round(Math.max(3, (cost / maxCost) * 100) * 100) / 100}%` }} aria-hidden />
          <AnimatedNumber value={cost} format={(n) => formatUsd(n)} className="num relative block text-right text-[15px] font-semibold" />
        </div>

        {/* Pin */}
        <div className="absolute top-4 right-4 z-10 lg:static">
          <button
            key={bump}
            type="button"
            onClick={() => {
              const r = toggleDuel(m.id);
              setBump((b) => b + 1);
              if (r === "full") ui.toast("Duel holds 3 models — remove one first");
              else ui.toast(r === "added" ? `${m.name} pinned to Duel` : `${m.name} removed from Duel`);
            }}
            aria-pressed={pinned}
            aria-label={pinned ? `Unpin ${m.name} from Duel` : `Pin ${m.name} to Duel`}
            title={pinned ? "Pinned to Duel" : "Pin to Duel"}
            className={cn(
              "pop relative grid size-9 place-items-center rounded-full border transition max-lg:hidden",
              pinned ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface text-ink-2 hover:border-ink hover:text-ink",
            )}
          >
            {pinned ? <Check className="size-4" /> : <Plus className="size-4" />}
          </button>
        </div>
      </div>
    </li>
  );
}

export function RowsSkeleton() {
  return (
    <div className="space-y-px overflow-hidden rounded-2xl border border-line bg-surface">
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="flex items-center gap-6 px-5 py-5">
          <div className="skeleton h-4 w-56" />
          <div className="skeleton h-2 flex-1" />
          <div className="skeleton h-4 w-20" />
        </div>
      ))}
    </div>
  );
}
