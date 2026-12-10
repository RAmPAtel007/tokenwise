import { providerFacets, queryModels } from "@/lib/filter";
import { modelQuerySchema, toParamRecord } from "@/lib/schemas";
import { json, route, validate } from "@/server/http";
import { getAllModels } from "@/server/repo";

/**
 * GET /api/models?q=&caps=vision,tool_use&providers=openai&speed=fast&maxPrice=2&minContext=200000&sort=price&order=asc
 * Server-side search, filtering and sorting over the SQLite catalog.
 */
export const GET = route(async (req) => {
  const query = validate(modelQuerySchema, toParamRecord(new URL(req.url).searchParams), "query parameters");
  const all = await getAllModels();
  const { items, total, catalogSize } = queryModels(all, query);
  return json(items, { meta: { total, catalogSize, query, providers: providerFacets(all) } });
});
