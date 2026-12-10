/**
 * Cost engine.
 *
 * Prices are per 1M tokens in USD, and monthly volumes can reach billions of
 * tokens. Doing `tokens / 1e6 * price` in floating point drifts (0.1 + 0.2
 * problems) and `tokens * priceMicros` overflows 2^53 at high volumes. So all
 * money is computed in integer micro-dollars with BigInt, rounded half-up
 * exactly once per line item, then converted back for display.
 */
import type { Capability, Model } from "./types";

const TOKENS_PER_PRICE_UNIT = 1_000_000n; // prices are quoted per 1M tokens

/** $3.25 → 3_250_000 micro-dollars (exact for prices with ≤ 6 decimals). */
export function usdToMicros(usd: number): bigint {
  return BigInt(Math.round(usd * 1_000_000));
}

export function microsToUsd(micros: bigint | number): number {
  return Number(micros) / 1_000_000;
}

/** Exact cost of `tokens` at `pricePerMillionUsd`, in micro-dollars, rounded half-up. */
export function tokenCostMicros(tokens: number, pricePerMillionUsd: number): bigint {
  if (!Number.isFinite(tokens) || tokens < 0) throw new RangeError("tokens must be a non-negative number");
  const t = BigInt(Math.round(tokens));
  const numerator = t * usdToMicros(pricePerMillionUsd);
  return (numerator + TOKENS_PER_PRICE_UNIT / 2n) / TOKENS_PER_PRICE_UNIT;
}

/** Blended price per 1M tokens at a 3:1 input:output mix. */
export function blendedPrice(m: Pick<Model, "pricing">): number {
  const micros = (usdToMicros(m.pricing.input) * 3n + usdToMicros(m.pricing.output)) / 4n;
  return microsToUsd(micros);
}

export interface Workload {
  /** Input (prompt) tokens per month */
  inputTokens: number;
  /** Output (completion) tokens per month */
  outputTokens: number;
  /** Share of input tokens served from the prompt cache, 0–1 */
  cachedInputRatio?: number;
}

export interface CostBreakdown {
  inputUsd: number;
  cachedInputUsd: number;
  outputUsd: number;
  totalUsd: number;
}

export function estimateMonthlyCost(m: Pick<Model, "pricing">, w: Workload): CostBreakdown {
  const ratio = Math.min(1, Math.max(0, w.cachedInputRatio ?? 0));
  // Cache only discounts when the provider publishes a cached price.
  const cachedTokens = m.pricing.cachedInput == null ? 0 : Math.round(w.inputTokens * ratio);
  const freshTokens = w.inputTokens - cachedTokens;

  const input = tokenCostMicros(freshTokens, m.pricing.input);
  const cached = cachedTokens ? tokenCostMicros(cachedTokens, m.pricing.cachedInput ?? m.pricing.input) : 0n;
  const output = tokenCostMicros(w.outputTokens, m.pricing.output);

  return {
    inputUsd: microsToUsd(input),
    cachedInputUsd: microsToUsd(cached),
    outputUsd: microsToUsd(output),
    totalUsd: microsToUsd(input + cached + output),
  };
}

export interface RankedEstimate {
  rank: number;
  model: Model;
  cost: CostBreakdown;
  /** How many times more this costs than the cheapest qualifying model (1 = cheapest). */
  multipleOfCheapest: number | null;
}

/**
 * Rank models by monthly cost for a workload. Models missing any required
 * capability are excluded. Ties are broken by intelligence (higher first).
 */
export function rankByCost(models: Model[], w: Workload, required: Capability[] = []): RankedEstimate[] {
  const rows = models
    .filter((m) => required.every((c) => m.capabilities[c]))
    .map((model) => ({ model, cost: estimateMonthlyCost(model, w) }))
    .sort(
      (a, b) =>
        a.cost.totalUsd - b.cost.totalUsd ||
        (b.model.intelligenceIndex ?? -1) - (a.model.intelligenceIndex ?? -1) ||
        a.model.name.localeCompare(b.model.name),
    );

  const cheapest = rows.find((r) => r.cost.totalUsd > 0)?.cost.totalUsd ?? null;
  return rows.map((r, i) => ({
    rank: i + 1,
    ...r,
    multipleOfCheapest: cheapest && r.cost.totalUsd > 0 ? Math.round((r.cost.totalUsd / cheapest) * 10) / 10 : null,
  }));
}

/**
 * Budget mode: the most capable model whose monthly cost fits the budget.
 * Ranks by intelligence index (unbenchmarked models count as lowest), then
 * cheaper wins a tie. Returns null when nothing fits.
 */
export function bestWithinBudget(ranked: RankedEstimate[], budgetUsd: number): RankedEstimate | null {
  const fits = ranked.filter((r) => r.cost.totalUsd <= budgetUsd);
  if (!fits.length) return null;
  return fits.reduce((best, r) => {
    const a = r.model.intelligenceIndex ?? -1;
    const b = best.model.intelligenceIndex ?? -1;
    return a > b || (a === b && r.cost.totalUsd < best.cost.totalUsd) ? r : best;
  });
}

/** Preset workloads shown in the simulator (monthly volumes). */
export const WORKLOAD_PRESETS = [
  { id: "chatbot", label: "Chatbot", hint: "Customer support bot, ~50k conversations", inputTokens: 40_000_000, outputTokens: 10_000_000, cachedInputRatio: 0.3 },
  { id: "code", label: "Code Assistant", hint: "IDE agent for a 20-dev team", inputTokens: 300_000_000, outputTokens: 30_000_000, cachedInputRatio: 0.7 },
  { id: "summarizer", label: "Document Summarizer", hint: "10k long PDFs → short briefs", inputTokens: 500_000_000, outputTokens: 15_000_000, cachedInputRatio: 0 },
  { id: "rag", label: "RAG Search", hint: "Knowledge-base Q&A with retrieved context", inputTokens: 120_000_000, outputTokens: 8_000_000, cachedInputRatio: 0.5 },
  { id: "agent", label: "Autonomous Agent", hint: "Long multi-step tool-using runs", inputTokens: 900_000_000, outputTokens: 60_000_000, cachedInputRatio: 0.8 },
] as const;

export type WorkloadPresetId = (typeof WORKLOAD_PRESETS)[number]["id"];
