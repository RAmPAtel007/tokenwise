import { Explorer } from "@/components/explorer/explorer";
import { blendedPrice } from "@/lib/cost";
import { providerFacets, queryModels } from "@/lib/filter";
import { formatPrice, formatTokens } from "@/lib/format";
import { parseModelQuery, serializeModelQuery } from "@/lib/schemas";
import { getAllModels, getRecentPriceChanges } from "@/server/repo";

export default async function ExplorePage({ searchParams }: PageProps<"/">) {
  // First paint is server-rendered from the same query logic the API uses,
  // so a shared link like /?caps=vision&maxPrice=1 loads with results — no spinner.
  const query = parseModelQuery(await searchParams);
  const [all, changes] = await Promise.all([getAllModels(), getRecentPriceChanges()]);
  const { items, catalogSize } = queryModels(all, query, changes);
  const prices = all.map(blendedPrice).filter((p) => p > 0);
  const scale = { minPrice: Math.min(...prices), maxPrice: Math.max(...prices), maxContext: Math.max(...all.map((m) => m.contextWindow)) };
  const providers = providerFacets(all);
  const openWeights = all.filter((m) => m.capabilities.open_weights).length;

  return (
    <div className="space-y-10">
      <section className="grid gap-8 lg:grid-cols-[1.4fr_1fr] lg:items-end">
        <div>
          <p className="mb-4 text-[11px] font-semibold tracking-[0.16em] text-accent-text uppercase">AI model explorer &amp; cost simulator</p>
          <h1 className="font-display text-[44px] leading-[0.95] tracking-tight sm:text-[68px]">
            Pick the right model
            <br />
            <span className="text-ink-3 italic">in seconds,</span> not spreadsheets.
          </h1>
          <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-ink-2">
            Every price below is turned into what you&apos;d actually pay each month for a real workload. Filter by capability, pin rivals into a duel, or press{" "}
            <span className="num rounded border border-line-strong bg-surface px-1 text-xs">Ctrl K</span> to jump anywhere.
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line">
          {[
            { k: "Models", v: String(all.length) },
            { k: "Providers", v: String(providers.length) },
            { k: "Cheapest paid / 1M", v: formatPrice(scale.minPrice) },
            { k: "Largest context", v: formatTokens(scale.maxContext) },
            { k: "Open weights", v: `${openWeights}` },
            { k: "Price spread", v: `${Math.round(scale.maxPrice / scale.minPrice)}×` },
          ].map((s) => (
            <div key={s.k} className="bg-surface px-4 py-3">
              <dt className="text-[11px] tracking-wide text-ink-3 uppercase">{s.k}</dt>
              <dd className="num mt-1 text-xl font-semibold">{s.v}</dd>
            </div>
          ))}
        </dl>
      </section>

      <Explorer
        key={serializeModelQuery(query)}
        initialQuery={query}
        initialItems={items}
        catalogSize={catalogSize}
        providers={providers}
        scale={scale}
      />
    </div>
  );
}
