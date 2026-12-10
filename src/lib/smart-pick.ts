/**
 * Smart Pick — a transparent, weighted decision matrix.
 *
 * Every model gets four sub-scores in [0, 1]:
 *   cost         cheaper monthly bill for YOUR workload  (log scale, cheapest = 1)
 *   intelligence Artificial Analysis index vs the best in the set (unbenchmarked = 0)
 *   context      context window (log scale, largest = 1)
 *   speed        speed tier: fast 1 · balanced 0.6 · deep 0.25
 * The match score is the weighted average × 100. Must-have capabilities are
 * hard filters, not weights. Because it is plain arithmetic, every score can
 * be explained — the UI shows exactly how each criterion contributed.
 */
import { estimateMonthlyCost, type Workload } from "./cost";
import { CAPABILITY_LABELS, type Capability, type Model, type SpeedTier } from "./types";

export const CRITERIA = ["cost", "intelligence", "context", "speed"] as const;
export type Criterion = (typeof CRITERIA)[number];
export type Weights = Record<Criterion, number>;

export const CRITERION_LABELS: Record<Criterion, string> = {
  cost: "Low cost",
  intelligence: "Intelligence",
  context: "Context window",
  speed: "Speed",
};

export const PICK_PRESETS: { id: string; label: string; hint: string; weights: Weights }[] = [
  { id: "balanced", label: "Balanced", hint: "Even trade-off", weights: { cost: 3, intelligence: 3, context: 2, speed: 2 } },
  { id: "budget", label: "Budget first", hint: "Cheapest that's still decent", weights: { cost: 5, intelligence: 2, context: 1, speed: 1 } },
  { id: "quality", label: "Best quality", hint: "Money is no object", weights: { cost: 1, intelligence: 5, context: 2, speed: 0 } },
  { id: "documents", label: "Long documents", hint: "Huge context, sensible price", weights: { cost: 3, intelligence: 2, context: 5, speed: 1 } },
  { id: "realtime", label: "Realtime chat", hint: "Fast and cheap", weights: { cost: 4, intelligence: 2, context: 1, speed: 5 } },
];

const SPEED_SCORE: Record<SpeedTier, number> = { fast: 1, balanced: 0.6, deep: 0.25 };

export interface PickResult {
  rank: number;
  model: Model;
  /** 0–100 weighted match score */
  score: number;
  /** Sub-scores in [0, 1] */
  parts: Record<Criterion, number>;
  /** Each criterion's share of the final score, in points (sums to `score`). */
  contributions: Record<Criterion, number>;
  monthlyCostUsd: number;
  /** Human-readable strengths and trade-offs. */
  reasons: string[];
}

export interface PickExclusion {
  model: Model;
  missing: Capability[];
}

const logNorm = (v: number, min: number, max: number) => {
  if (max <= min) return 1;
  const lo = Math.log(Math.max(min, 1e-9)), hi = Math.log(max);
  return Math.min(1, Math.max(0, (Math.log(Math.max(v, 1e-9)) - lo) / (hi - lo)));
};
const round1 = (n: number) => Math.round(n * 10) / 10;

export function smartPick(
  models: Model[],
  { weights, required = [], workload }: { weights: Weights; required?: Capability[]; workload: Workload },
): { results: PickResult[]; excluded: PickExclusion[] } {
  const excluded: PickExclusion[] = [];
  const candidates: Model[] = [];
  for (const m of models) {
    const missing = required.filter((c) => !m.capabilities[c]);
    if (missing.length) excluded.push({ model: m, missing });
    else candidates.push(m);
  }
  if (!candidates.length) return { results: [], excluded };

  const costs = new Map(candidates.map((m) => [m.id, estimateMonthlyCost(m, workload).totalUsd]));
  const paid = [...costs.values()].filter((c) => c > 0);
  const minCost = Math.min(...paid, Infinity), maxCost = Math.max(...paid, 0);
  const maxIq = Math.max(...candidates.map((m) => m.intelligenceIndex ?? 0), 1);
  const ctx = candidates.map((m) => m.contextWindow);
  const minCtx = Math.min(...ctx), maxCtx = Math.max(...ctx);
  const totalWeight = CRITERIA.reduce((s, c) => s + Math.max(0, weights[c]), 0) || 1;

  const costRank = [...candidates].sort((a, b) => costs.get(a.id)! - costs.get(b.id)!).map((m) => m.id);

  const scored = candidates.map((m) => {
    const cost = costs.get(m.id)!;
    const parts: Record<Criterion, number> = {
      // Cheapest paid model → 1, priciest → 0; free models score a perfect 1.
      cost: cost === 0 ? 1 : 1 - logNorm(cost, minCost, maxCost),
      intelligence: (m.intelligenceIndex ?? 0) / maxIq,
      context: logNorm(m.contextWindow, minCtx, maxCtx),
      speed: SPEED_SCORE[m.speedTier],
    };
    const contributions = Object.fromEntries(
      CRITERIA.map((c) => [c, round1((Math.max(0, weights[c]) * parts[c] * 100) / totalWeight)]),
    ) as Record<Criterion, number>;
    const score = round1(CRITERIA.reduce((s, c) => s + (Math.max(0, weights[c]) * parts[c] * 100) / totalWeight, 0));
    return { model: m, score, parts, contributions, monthlyCostUsd: cost, reasons: explain(m, parts, weights, costRank.indexOf(m.id) + 1, candidates.length, required) };
  });

  scored.sort((a, b) => b.score - a.score || a.monthlyCostUsd - b.monthlyCostUsd || a.model.name.localeCompare(b.model.name));
  return { results: scored.map((r, i) => ({ rank: i + 1, ...r })), excluded };
}

/** Turn sub-scores into short, specific reasons — strengths first, then the trade-off that matters most. */
function explain(m: Model, parts: Record<Criterion, number>, w: Weights, costPosition: number, n: number, required: Capability[]): string[] {
  const reasons: string[] = [];
  if (costPosition <= Math.max(1, Math.ceil(n * 0.15))) reasons.push(costPosition === 1 ? "Cheapest option for your workload" : `${ordinal(costPosition)} cheapest for your workload`);
  if (m.intelligenceIndex === null) {
    if (w.intelligence > 0) reasons.push("Not benchmarked for intelligence");
  } else if (parts.intelligence >= 0.9) reasons.push(`Top-tier intelligence (${m.intelligenceIndex})`);
  if (parts.context >= 0.95) reasons.push(`${formatCtx(m.contextWindow)} context — among the largest`);
  if (m.speedTier === "fast" && w.speed > 0) reasons.push("Fast tier, low latency");
  if (required.length) reasons.push(`Has ${required.map((c) => CAPABILITY_LABELS[c]).join(", ")}`);

  // Biggest weighted weakness, phrased as a trade-off.
  const weakest = CRITERIA.filter((c) => w[c] > 0).sort((a, b) => w[b] * (1 - parts[b]) - w[a] * (1 - parts[a]))[0];
  if (weakest && parts[weakest] < 0.4) {
    reasons.push(
      weakest === "cost" ? "Trade-off: one of the pricier options"
        : weakest === "intelligence" ? "Trade-off: lower benchmark scores"
          : weakest === "context" ? "Trade-off: smaller context window"
            : "Trade-off: slower, reasoning-heavy tier",
    );
  }
  return reasons.slice(0, 4);
}

const ordinal = (n: number) => `${n}${n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : n % 10 === 1 && n !== 11 ? "st" : "th"}`;
const formatCtx = (n: number) => (n >= 1_000_000 ? `${+(n / 1_000_000).toFixed(2)}M` : `${Math.round(n / 1000)}K`);
