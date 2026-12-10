import { bestWithinBudget, rankByCost } from "@/lib/cost";
import { estimateRequestSchema } from "@/lib/schemas";
import { json, readJson, route, validate } from "@/server/http";
import { getAllModels } from "@/server/repo";

/**
 * POST /api/estimate
 * { inputTokens, outputTokens, cachedInputRatio?, requiredCapabilities?, budgetUsd?, limit? }
 * → models ranked by monthly cost (cheapest first), excluding any that lack a
 *   required capability. With budgetUsd, meta.bestWithinBudget is the most
 *   intelligent model whose monthly cost fits.
 */
export const POST = route(async (req) => {
  const body = validate(estimateRequestSchema, await readJson(req), "estimate request");
  const ranked = rankByCost(await getAllModels(), body, body.requiredCapabilities);
  const rows = body.limit ? ranked.slice(0, body.limit) : ranked;

  const budget =
    body.budgetUsd === undefined
      ? {}
      : (() => {
          const best = bestWithinBudget(ranked, body.budgetUsd);
          return {
            budgetUsd: body.budgetUsd,
            withinBudget: ranked.filter((r) => r.cost.totalUsd <= body.budgetUsd!).length,
            bestWithinBudget: best && {
              modelId: best.model.id,
              name: best.model.name,
              provider: best.model.provider,
              totalUsd: best.cost.totalUsd,
              intelligenceIndex: best.model.intelligenceIndex,
            },
          };
        })();

  return json(
    rows.map((r) => ({
      rank: r.rank,
      modelId: r.model.id,
      name: r.model.name,
      provider: r.model.provider,
      ...r.cost,
      multipleOfCheapest: r.multipleOfCheapest,
    })),
    {
      meta: {
        qualifying: ranked.length,
        ...budget,
        workload: { inputTokens: body.inputTokens, outputTokens: body.outputTokens, cachedInputRatio: body.cachedInputRatio },
        requiredCapabilities: body.requiredCapabilities,
      },
    },
  );
});
