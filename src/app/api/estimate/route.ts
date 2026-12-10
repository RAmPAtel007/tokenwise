import { rankByCost } from "@/lib/cost";
import { estimateRequestSchema } from "@/lib/schemas";
import { json, readJson, route, validate } from "@/server/http";
import { getAllModels } from "@/server/repo";

/**
 * POST /api/estimate
 * { inputTokens, outputTokens, cachedInputRatio?, requiredCapabilities?, limit? }
 * → models ranked by monthly cost (cheapest first), excluding any that lack a required capability.
 */
export const POST = route(async (req) => {
  const body = validate(estimateRequestSchema, await readJson(req), "estimate request");
  const ranked = rankByCost(await getAllModels(), body, body.requiredCapabilities);
  const rows = body.limit ? ranked.slice(0, body.limit) : ranked;
  return json(
    rows.map((r) => ({ rank: r.rank, modelId: r.model.id, name: r.model.name, provider: r.model.provider, ...r.cost, multipleOfCheapest: r.multipleOfCheapest })),
    { meta: { qualifying: ranked.length, workload: { inputTokens: body.inputTokens, outputTokens: body.outputTokens, cachedInputRatio: body.cachedInputRatio }, requiredCapabilities: body.requiredCapabilities } },
  );
});
