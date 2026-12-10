import { z } from "zod";
import { MAX_TIERS, simulateRouting } from "@/lib/router";
import { ApiError, json, readJson, route, validate } from "@/server/http";
import { getAllModels } from "@/server/repo";

const schema = z.object({
  tiers: z
    .array(z.object({ modelId: z.string().min(1).max(100), share: z.number().min(0).max(100) }))
    .min(1)
    .max(MAX_TIERS)
    .refine((t) => Math.abs(t.reduce((s, x) => s + x.share, 0) - 100) < 0.01, "Traffic shares must add up to 100%")
    .refine((t) => new Set(t.map((x) => x.modelId)).size === t.length, "Each tier needs a different model"),
  workload: z.object({
    inputTokens: z.number().int().min(0).max(1e12),
    outputTokens: z.number().int().min(0).max(1e12),
    cachedInputRatio: z.number().min(0).max(1).default(0),
  }),
});

/**
 * POST /api/route — Traffic Router.
 * { tiers: [{ modelId, share }], workload } → routed monthly bill per tier,
 * blended intelligence, and savings vs sending everything to the strongest tier.
 */
export const POST = route(async (req) => {
  const body = validate(schema, await readJson(req), "routing plan");
  const models = await getAllModels();
  const unknown = body.tiers.find((t) => !models.some((m) => m.id === t.modelId));
  if (unknown) throw new ApiError(404, "not_found", `No model with id "${unknown.modelId}".`);
  const r = simulateRouting(models, body.workload, body.tiers);
  const brief = (m: (typeof models)[number]) => ({ modelId: m.id, name: m.name, provider: m.provider, intelligenceIndex: m.intelligenceIndex });
  return json({
    tiers: r.tiers.map((t) => ({ ...brief(t.model), share: t.share, inputTokens: t.inputTokens, outputTokens: t.outputTokens, costUsd: t.costUsd, costShare: t.costShare })),
    totalUsd: r.totalUsd,
    blendedIntelligence: r.blendedIntelligence,
    baseline: { ...brief(r.baseline.model), totalUsd: r.baseline.totalUsd },
    savingsUsd: r.savingsUsd,
    savingsPct: r.savingsPct,
  });
});
