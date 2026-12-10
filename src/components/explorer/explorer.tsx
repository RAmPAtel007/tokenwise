"use client";

import { RotateCcw } from "lucide-react";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { cn } from "@/lib/cn";
import { WORKLOAD_PRESETS } from "@/lib/cost";
import { formatTokens } from "@/lib/format";
import { serializeModelQuery, type ModelQuery } from "@/lib/schemas";
import { applyPreset, workloadStore } from "@/lib/stores";
import type { ModelView } from "@/lib/types";
import { FilterBar } from "./filter-bar";
import { ModelRows, RowsSkeleton } from "./model-rows";

interface Props {
  initialQuery: ModelQuery;
  initialItems: ModelView[];
  catalogSize: number;
  providers: { id: string; name: string; count: number }[];
  scale: { minPrice: number; maxPrice: number; maxContext: number };
}

/**
 * Explorer controller.
 * - State lives in the URL (history.replaceState) so reloads and shared links restore it.
 * - Filtering runs on the server via GET /api/models; stale requests are aborted.
 * - Previous results stay on screen (dimmed) while the next set loads — no flashing.
 */
export function Explorer({ initialQuery, initialItems, catalogSize, providers, scale }: Props) {
  const [query, setQuery] = useState<ModelQuery>(initialQuery);
  const [text, setText] = useState(initialQuery.q ?? "");
  const [items, setItems] = useState(initialItems);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const first = useRef(true);
  const controller = useRef<AbortController | null>(null);

  const qs = useMemo(() => serializeModelQuery(query), [query]);

  // Debounce typing into the query (other controls apply instantly).
  useEffect(() => {
    if ((query.q ?? "") === text.trim()) return;
    const t = setTimeout(() => setQuery((q) => ({ ...q, q: text.trim() || undefined })), 180);
    return () => clearTimeout(t);
  }, [text, query.q]);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    window.history.replaceState(null, "", qs ? `/?${qs}` : "/");
    controller.current?.abort();
    const ctrl = new AbortController();
    controller.current = ctrl;
    const spinner = setTimeout(() => setLoading(true), 120); // avoid flicker on fast responses
    fetch(`/api/models${qs ? `?${qs}` : ""}`, { signal: ctrl.signal })
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error?.message ?? "Request failed");
        startTransition(() => {
          setItems(body.data);
          setError(null);
        });
      })
      .catch((e: Error) => {
        if (e.name !== "AbortError") setError(e.message);
      })
      .finally(() => {
        clearTimeout(spinner);
        if (controller.current === ctrl) setLoading(false);
      });
    return () => clearTimeout(spinner);
  }, [qs]);

  const patch = (p: Partial<ModelQuery>) => setQuery((q) => ({ ...q, ...p }));
  const reset = () => {
    setText("");
    setQuery({ q: undefined, sort: "price" });
  };
  const activeFilters =
    (query.caps?.length ?? 0) + (query.providers?.length ?? 0) + (query.speed?.length ?? 0) + (query.maxPrice !== undefined ? 1 : 0) + (query.minContext ? 1 : 0) + (query.q ? 1 : 0);

  return (
    <div className="space-y-6">
      <FilterBar query={query} text={text} onText={setText} onChange={patch} providers={providers} />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-ink-2" aria-live="polite">
          <span className="num font-semibold text-ink">{items.length}</span> of {catalogSize} models
          {activeFilters > 0 && (
            <button type="button" onClick={reset} className="ml-3 inline-flex items-center gap-1 text-accent-text hover:underline">
              <RotateCcw className="size-3" /> Reset {activeFilters} filter{activeFilters > 1 ? "s" : ""}
            </button>
          )}
        </p>
        <WorkloadPicker />
      </div>

      {error && <p role="alert" className="rounded-xl bg-bad-soft px-4 py-3 text-sm text-bad">Couldn&apos;t load models: {error}</p>}

      <div className={cn("transition-opacity duration-200", loading && "opacity-50")} aria-busy={loading}>
        {items.length === 0 && !loading ? (
          <EmptyState onReset={reset} />
        ) : items.length === 0 ? (
          <RowsSkeleton />
        ) : (
          <ModelRows models={items} scale={scale} />
        )}
      </div>
    </div>
  );
}

function WorkloadPicker() {
  const w = workloadStore.use();
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      <span className="mr-1 text-ink-3">Monthly cost for</span>
      {WORKLOAD_PRESETS.map((p) => (
        <button
          key={p.id}
          type="button"
          onClick={() => applyPreset(p.id)}
          aria-pressed={w.presetId === p.id}
          title={`${p.hint} · ${formatTokens(p.inputTokens)} in / ${formatTokens(p.outputTokens)} out per month`}
          className={cn("rounded-full border px-2.5 py-1 transition", w.presetId === p.id ? "border-accent bg-accent-soft text-ink" : "border-line text-ink-2 hover:text-ink")}
        >
          {p.label}
        </button>
      ))}
      {w.presetId === null && <span className="rounded-full border border-accent bg-accent-soft px-2.5 py-1">Custom</span>}
    </div>
  );
}

function EmptyState({ onReset }: { onReset: () => void }) {
  return (
    <div className="rise flex flex-col items-center gap-4 rounded-2xl border border-dashed border-line-strong bg-surface px-6 py-16 text-center">
      <span className="font-display text-5xl text-ink-3 italic">Ø</span>
      <h2 className="font-display text-3xl">No models match these filters</h2>
      <p className="max-w-md text-sm text-ink-2">Try loosening the price cap or context requirement — or start over.</p>
      <button type="button" onClick={onReset} className="inline-flex items-center gap-2 rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-bg transition hover:opacity-90">
        <RotateCcw className="size-4" /> Reset all filters
      </button>
    </div>
  );
}
