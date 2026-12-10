/**
 * Pure filtering + sorting over the model list. Runs on the server for
 * GET /api/models, and is unit-tested directly (no DB, no HTTP).
 */
import { blendedPrice } from "./cost";
import type { ModelQuery, SortKey } from "./schemas";
import type { Model, ModelView, PriceChange } from "./types";

export const DEFAULT_ORDER: Record<SortKey, "asc" | "desc"> = {
  price: "asc",
  context: "desc",
  intelligence: "desc",
  newest: "desc",
  name: "asc",
};

export function toView(m: Model, changes?: Map<string, PriceChange>): ModelView {
  const change = changes?.get(m.id);
  return { ...m, blendedPrice: blendedPrice(m), ...(change ? { priceChange: change } : {}) };
}

function matchesText(m: Model, q: string): boolean {
  const hay = `${m.name} ${m.id} ${m.provider} ${m.description ?? ""}`.toLowerCase();
  // Every word must appear somewhere: "claude fast" → name + speed-ish text.
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}

export interface ModelQueryResult {
  items: ModelView[];
  total: number;
  /** Size of the unfiltered catalog, for "12 of 29" labels. */
  catalogSize: number;
}

export function queryModels(models: Model[], query: ModelQuery, changes?: Map<string, PriceChange>): ModelQueryResult {
  const order = query.order ?? DEFAULT_ORDER[query.sort];
  const dir = order === "asc" ? 1 : -1;

  const items = models
    .map((m) => toView(m, changes))
    .filter((m) => !query.q || matchesText(m, query.q))
    .filter((m) => !query.caps?.length || query.caps.every((c) => m.capabilities[c]))
    .filter((m) => !query.providers?.length || query.providers.includes(m.providerId))
    .filter((m) => !query.speed?.length || query.speed.includes(m.speedTier))
    .filter((m) => query.maxPrice === undefined || m.blendedPrice <= query.maxPrice)
    .filter((m) => !query.minContext || m.contextWindow >= query.minContext)
    .sort((a, b) => {
      // Missing values (e.g. no intelligence score) always sink to the bottom.
      const val = (m: ModelView): number | string | null => {
        switch (query.sort) {
          case "price": return m.blendedPrice;
          case "context": return m.contextWindow;
          case "intelligence": return m.intelligenceIndex;
          case "newest": return m.releaseDate;
          case "name": return m.name.toLowerCase();
        }
      };
      const va = val(a), vb = val(b);
      if (va === null && vb === null) return a.name.localeCompare(b.name);
      if (va === null) return 1;
      if (vb === null) return -1;
      const cmp = va < vb ? -1 : va > vb ? 1 : 0;
      return cmp * dir || a.name.localeCompare(b.name);
    });

  return { items, total: items.length, catalogSize: models.length };
}

/** Provider facets (id, name, count) for the filter UI. */
export function providerFacets(models: Model[]) {
  const map = new Map<string, { id: string; name: string; count: number }>();
  for (const m of models) {
    const f = map.get(m.providerId) ?? { id: m.providerId, name: m.provider, count: 0 };
    f.count++;
    map.set(m.providerId, f);
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}
