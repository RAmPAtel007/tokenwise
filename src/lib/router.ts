/**
 * Traffic Router — what happens to the bill if requests are split across
 * models (e.g. 80% of easy traffic to a cheap model, 20% to a frontier one)?
 *
 * Cost is linear in tokens, so each tier is simply the workload scaled by its
 * traffic share. "Quality" is the share-weighted intelligence index — a rough
 * proxy that assumes your router sends the hard requests to the stronger tier.
 */
import { estimateMonthlyCost, type Workload } from "./cost";
import type { Model } from "./types";

export const MAX_TIERS = 3;

export interface RouteTier {
  modelId: string;
  /** Percent of requests, 0–100. Tiers must sum to 100. */
  share: number;
}

export interface RoutedTier {
  model: Model;
  share: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  /** This tier's percent of the routed bill. */
  costShare: number;
}

export interface RoutingResult {
  tiers: RoutedTier[];
  totalUsd: number;
  /** Share-weighted intelligence over benchmarked tiers (null if none are). */
  blendedIntelligence: number | null;
  /** "Just send everything to the strongest tier." */
  baseline: { model: Model; totalUsd: number; intelligence: number | null };
  savingsUsd: number;
  savingsPct: number;
}

export const ROUTER_PRESETS: { id: string; label: string; hint: string; shares: number[] }[] = [
  { id: "cascade", label: "Cheap + frontier", hint: "80% easy traffic to a cheap model, 20% escalated", shares: [80, 20] },
  { id: "three", label: "Three tiers", hint: "60% small · 30% mid · 10% frontier", shares: [60, 30, 10] },
  { id: "even", label: "A/B split", hint: "50/50 while you evaluate", shares: [50, 50] },
];

export function simulateRouting(models: Model[], workload: Workload, tiers: RouteTier[]): RoutingResult {
  if (!tiers.length || tiers.length > MAX_TIERS) throw new Error(`Use 1–${MAX_TIERS} tiers`);
  const total = tiers.reduce((s, t) => s + t.share, 0);
  if (Math.abs(total - 100) > 0.01) throw new Error("Traffic shares must add up to 100%");
  const ids = new Set<string>();
  const byId = new Map(models.map((m) => [m.id, m]));

  const routed = tiers.map((t) => {
    const model = byId.get(t.modelId);
    if (!model) throw new Error(`Unknown model "${t.modelId}"`);
    if (ids.has(t.modelId)) throw new Error("Each tier needs a different model");
    ids.add(t.modelId);
    const inputTokens = Math.round((workload.inputTokens * t.share) / 100);
    const outputTokens = Math.round((workload.outputTokens * t.share) / 100);
    const costUsd = estimateMonthlyCost(model, { ...workload, inputTokens, outputTokens }).totalUsd;
    return { model, share: t.share, inputTokens, outputTokens, costUsd, costShare: 0 };
  });

  const totalUsd = round6(routed.reduce((s, t) => s + t.costUsd, 0));
  for (const t of routed) t.costShare = totalUsd > 0 ? Math.round((t.costUsd / totalUsd) * 1000) / 10 : 0;

  const benchmarked = routed.filter((t) => t.model.intelligenceIndex !== null);
  const benchShare = benchmarked.reduce((s, t) => s + t.share, 0);
  const blendedIntelligence = benchShare
    ? Math.round((benchmarked.reduce((s, t) => s + t.share * t.model.intelligenceIndex!, 0) / benchShare) * 10) / 10
    : null;

  // Baseline = strongest tier (highest intelligence; ties → most expensive per token).
  const strongest = [...routed].sort(
    (a, b) => (b.model.intelligenceIndex ?? -1) - (a.model.intelligenceIndex ?? -1) || b.model.pricing.output - a.model.pricing.output,
  )[0].model;
  const baselineUsd = estimateMonthlyCost(strongest, workload).totalUsd;
  const savingsUsd = round6(baselineUsd - totalUsd);

  return {
    tiers: routed,
    totalUsd,
    blendedIntelligence,
    baseline: { model: strongest, totalUsd: baselineUsd, intelligence: strongest.intelligenceIndex },
    savingsUsd,
    savingsPct: baselineUsd > 0 ? Math.round((savingsUsd / baselineUsd) * 1000) / 10 : 0,
  };
}

/**
 * Move one tier's share and rebalance the others proportionally so the total
 * stays exactly 100 (integers; rounding residue goes to the last other tier).
 */
export function rebalance(shares: number[], index: number, value: number): number[] {
  const v = Math.min(100, Math.max(0, Math.round(value)));
  if (shares.length === 1) return [100];
  const others = shares.map((s, i) => (i === index ? 0 : s));
  const otherSum = others.reduce((a, b) => a + b, 0);
  const remaining = 100 - v;
  const next = shares.map((s, i) =>
    i === index ? v : otherSum > 0 ? Math.round((s * remaining) / otherSum) : Math.round(remaining / (shares.length - 1)),
  );
  const last = next.reduce((acc, _, i) => (i !== index ? i : acc), -1);
  next[last] += 100 - next.reduce((a, b) => a + b, 0);
  return next;
}

/** Sensible starting tiers: cheapest decent model + the strongest model. */
export function defaultTiers(models: Model[], shares: number[]): RouteTier[] {
  const benched = models.filter((m) => m.intelligenceIndex !== null && m.pricing.input > 0);
  const byIq = [...benched].sort((a, b) => b.intelligenceIndex! - a.intelligenceIndex!);
  const blended = (m: Model) => (3 * m.pricing.input + m.pricing.output) / 4;
  const strongest = byIq[0];
  // Cheapest model that still scores at least half the strongest.
  const cheap = [...benched].filter((m) => m.intelligenceIndex! >= strongest.intelligenceIndex! / 2 && m.id !== strongest.id).sort((a, b) => blended(a) - blended(b))[0];
  const mid = byIq.find((m) => m.id !== strongest.id && m.id !== cheap?.id && blended(m) < blended(strongest));
  const picks = shares.length === 3 ? [cheap, mid, strongest] : [cheap, strongest];
  return picks.filter(Boolean).map((m, i) => ({ modelId: m!.id, share: shares[i] }));
}

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;
