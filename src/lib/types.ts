/** Domain types shared by the API, the server and the UI. */

export const CAPABILITIES = ["reasoning", "vision", "tool_use", "structured_output", "open_weights"] as const;
export type Capability = (typeof CAPABILITIES)[number];

export const SPEED_TIERS = ["fast", "balanced", "deep"] as const;
export type SpeedTier = (typeof SPEED_TIERS)[number];

export interface Pricing {
  /** USD per 1M input tokens */
  input: number;
  /** USD per 1M output tokens */
  output: number;
  /** USD per 1M cached (prompt-cache hit) input tokens, if the provider offers caching */
  cachedInput: number | null;
}

export interface Model {
  id: string;
  name: string;
  provider: string;
  providerId: string;
  description: string | null;
  releaseDate: string | null;
  knowledgeCutoff: string | null;
  pricing: Pricing;
  contextWindow: number;
  maxOutputTokens: number | null;
  speedTier: SpeedTier;
  capabilities: Record<Capability, boolean>;
  modalities: { input: string[]; output: string[] };
  /** Artificial Analysis Intelligence Index (0–100), null when not benchmarked */
  intelligenceIndex: number | null;
  providerCount: number;
}

/** Model plus fields derived on the server, so every client computes them the same way. */
export interface ModelView extends Model {
  /** Blended USD per 1M tokens at a 3:1 input:output mix (industry convention). */
  blendedPrice: number;
  /** Most recent accepted community price change, if any. */
  priceChange?: PriceChange;
}

export interface PriceChange {
  /** % change vs the previous price, e.g. -25 */
  inputPct: number;
  outputPct: number;
  at: string;
}

export interface PricePoint {
  input: number;
  output: number;
  source: "seed" | "submission";
  submissionId: number | null;
  at: string;
}

export const CAPABILITY_LABELS: Record<Capability, string> = {
  reasoning: "Reasoning",
  vision: "Vision",
  tool_use: "Tool use",
  structured_output: "JSON mode",
  open_weights: "Open weights",
};

export const SPEED_LABELS: Record<SpeedTier, string> = {
  fast: "Fast",
  balanced: "Balanced",
  deep: "Deep",
};
