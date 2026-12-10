import { estimateMonthlyCost, WORKLOAD_PRESETS } from "@/lib/cost";
import { toView } from "@/lib/filter";
import { ApiError, json, route } from "@/server/http";
import { getModel, getPriceHistory } from "@/server/repo";

/** GET /api/models/{id} — full specs, monthly cost at each preset workload, and price history. */
export const GET = route(async (_req, ctx: RouteContext<"/api/models/[id]">) => {
  const { id } = await ctx.params;
  const model = await getModel(decodeURIComponent(id));
  if (!model) throw new ApiError(404, "not_found", `No model with id "${id}".`);
  const presetCosts = WORKLOAD_PRESETS.map((p) => ({ preset: p.id, label: p.label, ...estimateMonthlyCost(model, p) }));
  return json({ ...toView(model), presetCosts, priceHistory: await getPriceHistory(model.id) });
});
