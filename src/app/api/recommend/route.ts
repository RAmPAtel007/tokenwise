import { recommendRequestSchema } from "@/lib/schemas";
import { smartPick } from "@/lib/smart-pick";
import { json, readJson, route, validate } from "@/server/http";
import { getAllModels } from "@/server/repo";

/**
 * POST /api/recommend — Smart Pick.
 * { weights: { cost, intelligence, context, speed } (0–5 each), requiredCapabilities?, workload, limit? }
 * → models ranked by a weighted 0–100 match score, each with per-criterion
 *   contributions and plain-language reasons; plus models excluded for
 *   missing a must-have capability.
 */
export const POST = route(async (req) => {
  const body = validate(recommendRequestSchema, await readJson(req), "recommendation request");
  const { results, excluded } = smartPick(await getAllModels(), {
    weights: body.weights,
    required: body.requiredCapabilities,
    workload: body.workload,
  });
  const rows = body.limit ? results.slice(0, body.limit) : results;
  return json(
    rows.map((r) => ({
      rank: r.rank,
      modelId: r.model.id,
      name: r.model.name,
      provider: r.model.provider,
      providerId: r.model.providerId,
      score: r.score,
      parts: r.parts,
      contributions: r.contributions,
      monthlyCostUsd: r.monthlyCostUsd,
      intelligenceIndex: r.model.intelligenceIndex,
      contextWindow: r.model.contextWindow,
      speedTier: r.model.speedTier,
      reasons: r.reasons,
    })),
    {
      meta: {
        candidates: results.length,
        excluded: excluded.map((e) => ({ modelId: e.model.id, name: e.model.name, missing: e.missing })),
      },
    },
  );
});
