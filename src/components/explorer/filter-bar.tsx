"use client";

import { ArrowDownUp, ChevronDown, Search, X } from "lucide-react";
import { Kbd } from "@/components/ui";
import { cn } from "@/lib/cn";
import { DEFAULT_ORDER } from "@/lib/filter";
import { formatTokens } from "@/lib/format";
import { SORT_KEYS, type ModelQuery } from "@/lib/schemas";
import { CAPABILITIES, CAPABILITY_LABELS, SPEED_LABELS, SPEED_TIERS } from "@/lib/types";

/* Price slider works on a log scale: $0.05 … $30 per 1M, with "any" at the far right. */
const P_MIN = 0.05, P_MAX = 30;
const toSlider = (price?: number) => (price === undefined ? 100 : Math.round((Math.log(price / P_MIN) / Math.log(P_MAX / P_MIN)) * 95));
const fromSlider = (v: number) => (v >= 100 ? undefined : +(P_MIN * Math.pow(P_MAX / P_MIN, v / 95)).toPrecision(2));

const CONTEXT_STEPS = [undefined, 128_000, 256_000, 500_000, 1_000_000];

const SORT_LABEL: Record<(typeof SORT_KEYS)[number], string> = {
  price: "Price",
  context: "Context",
  intelligence: "Intelligence",
  newest: "Newest",
  name: "Name",
};

interface Props {
  query: ModelQuery;
  text: string;
  onText: (v: string) => void;
  onChange: (patch: Partial<ModelQuery>) => void;
  providers: { id: string; name: string; count: number }[];
}

export function FilterBar({ query, text, onText, onChange, providers }: Props) {
  const toggle = <T extends string>(list: T[] | undefined, v: T) => {
    const s = new Set(list ?? []);
    if (s.has(v)) s.delete(v);
    else s.add(v);
    return s.size ? [...s] : undefined;
  };
  const sliderValue = toSlider(query.maxPrice);
  const order = query.order ?? DEFAULT_ORDER[query.sort];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <label className="relative flex-1">
          <span className="sr-only">Search models</span>
          <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-ink-3" />
          <input
            data-search
            value={text}
            onChange={(e) => onText(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && onText("")}
            placeholder="Search by name, provider or use case…"
            className="h-12 w-full rounded-2xl border border-line bg-surface pr-16 pl-11 text-[15px] outline-none transition placeholder:text-ink-3 focus:border-ink focus:shadow-card"
          />
          {text ? (
            <button type="button" onClick={() => onText("")} aria-label="Clear search" className="absolute top-1/2 right-3 -translate-y-1/2 rounded-full p-1 text-ink-3 hover:text-ink">
              <X className="size-4" />
            </button>
          ) : (
            <span className="absolute top-1/2 right-4 -translate-y-1/2"><Kbd>/</Kbd></span>
          )}
        </label>

        <div className="flex items-center gap-2">
          <label className="relative">
            <span className="sr-only">Sort by</span>
            <select
              value={query.sort}
              onChange={(e) => onChange({ sort: e.target.value as ModelQuery["sort"], order: undefined })}
              className="h-12 appearance-none rounded-2xl border border-line bg-surface pr-9 pl-4 text-sm outline-none focus:border-ink"
            >
              {SORT_KEYS.map((s) => <option key={s} value={s}>Sort: {SORT_LABEL[s]}</option>)}
            </select>
            <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-ink-3" />
          </label>
          <button
            type="button"
            onClick={() => onChange({ order: order === "asc" ? "desc" : "asc" })}
            className="grid size-12 place-items-center rounded-2xl border border-line bg-surface text-ink-2 transition hover:text-ink"
            aria-label={`Order: ${order === "asc" ? "ascending" : "descending"}. Click to flip.`}
            title={order === "asc" ? "Ascending" : "Descending"}
          >
            <ArrowDownUp className={cn("size-4 transition-transform", order === "desc" && "rotate-180")} />
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Required capabilities">
          {CAPABILITIES.map((c) => {
            const on = query.caps?.includes(c) ?? false;
            return (
              <button
                key={c}
                type="button"
                aria-pressed={on}
                onClick={() => onChange({ caps: toggle(query.caps, c) })}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-[13px] transition active:scale-95",
                  on ? "border-ink bg-ink text-bg" : "border-line bg-surface text-ink-2 hover:border-line-strong hover:text-ink",
                )}
              >
                {CAPABILITY_LABELS[c]}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5" role="group" aria-label="Speed tier">
          {SPEED_TIERS.map((t) => {
            const on = query.speed?.includes(t) ?? false;
            return (
              <button
                key={t}
                type="button"
                aria-pressed={on}
                onClick={() => onChange({ speed: toggle(query.speed, t) })}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-[13px] transition active:scale-95",
                  on ? "border-accent bg-accent-soft text-ink" : "border-line bg-surface text-ink-2 hover:border-line-strong hover:text-ink",
                )}
              >
                {SPEED_LABELS[t]}
              </button>
            );
          })}
        </div>

        <ProviderPicker providers={providers} selected={query.providers} onChange={(p) => onChange({ providers: p })} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block rounded-2xl border border-line bg-surface px-4 py-3">
          <span className="flex items-baseline justify-between text-xs text-ink-2">
            <span>Max blended price <span className="text-ink-3">(3 in : 1 out, per 1M)</span></span>
            <span className="num text-sm font-semibold text-ink">{query.maxPrice === undefined ? "Any" : `≤ $${query.maxPrice}`}</span>
          </span>
          <input
            type="range"
            min={0}
            max={100}
            value={sliderValue}
            onChange={(e) => onChange({ maxPrice: fromSlider(Number(e.target.value)) })}
            style={{ "--fill": `${sliderValue}%` } as React.CSSProperties}
            className="mt-3 w-full"
            aria-valuetext={query.maxPrice === undefined ? "Any price" : `At most $${query.maxPrice} per million tokens`}
          />
        </label>
        <div className="rounded-2xl border border-line bg-surface px-4 py-3">
          <span className="flex items-baseline justify-between text-xs text-ink-2">
            <span>Min context window</span>
            <span className="num text-sm font-semibold text-ink">{query.minContext ? `≥ ${formatTokens(query.minContext)}` : "Any"}</span>
          </span>
          <div className="mt-2 grid grid-cols-5 gap-1" role="radiogroup" aria-label="Minimum context window">
            {CONTEXT_STEPS.map((c) => {
              const on = (query.minContext ?? undefined) === c;
              return (
                <button
                  key={String(c)}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => onChange({ minContext: c })}
                  className={cn("num rounded-lg py-1.5 text-xs transition", on ? "bg-ink text-bg" : "bg-surface-2 text-ink-2 hover:text-ink")}
                >
                  {c ? formatTokens(c) : "Any"}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function ProviderPicker({ providers, selected, onChange }: { providers: Props["providers"]; selected?: string[]; onChange: (v?: string[]) => void }) {
  const count = selected?.length ?? 0;
  return (
    <details className="group relative">
      <summary className={cn(
        "flex cursor-pointer list-none items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] transition select-none",
        count ? "border-ink bg-ink text-bg" : "border-line bg-surface text-ink-2 hover:text-ink",
      )}>
        Providers{count ? ` · ${count}` : ""}
        <ChevronDown className="size-3.5 transition group-open:rotate-180" />
      </summary>
      <div className="absolute z-30 mt-2 w-64 rounded-2xl border border-line bg-surface p-2 shadow-card">
        <div className="max-h-72 overflow-y-auto">
          {providers.map((p) => {
            const on = selected?.includes(p.id) ?? false;
            return (
              <label key={p.id} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm hover:bg-surface-2">
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => {
                    const s = new Set(selected ?? []);
                    if (on) s.delete(p.id);
                    else s.add(p.id);
                    onChange(s.size ? [...s] : undefined);
                  }}
                  className="size-4 accent-[var(--accent)]"
                />
                <span className="flex-1">{p.name}</span>
                <span className="num text-xs text-ink-3">{p.count}</span>
              </label>
            );
          })}
        </div>
        {count > 0 && (
          <button type="button" onClick={() => onChange(undefined)} className="mt-1 w-full rounded-lg py-1.5 text-xs text-accent-text hover:bg-surface-2">
            Clear providers
          </button>
        )}
      </div>
    </details>
  );
}
