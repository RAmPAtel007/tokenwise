import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ModelActions } from "@/components/model-actions";
import { Bar, CapabilityPill, Card, Eyebrow, ProviderDot, SpeedGlyph } from "@/components/ui";
import { estimateMonthlyCost, WORKLOAD_PRESETS } from "@/lib/cost";
import { toView } from "@/lib/filter";
import { formatDate, formatPrice, formatTokens, formatUsd } from "@/lib/format";
import { CAPABILITIES } from "@/lib/types";
import { PriceHistory } from "@/components/price-history";
import { getAllModels, getModel, getPriceHistory } from "@/server/repo";

type Props = PageProps<"/models/[id]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const m = await getModel(decodeURIComponent((await params).id));
  return m ? { title: `${m.name} pricing & specs`, description: m.description ?? undefined } : { title: "Model not found" };
}

export default async function ModelPage({ params }: Props) {
  const found = await getModel(decodeURIComponent((await params).id));
  if (!found) notFound();
  const [m, history] = [toView(found), await getPriceHistory(found.id)];
  const presetCosts = WORKLOAD_PRESETS.map((p) => ({ ...p, cost: estimateMonthlyCost(m, p) }));
  const maxPreset = Math.max(...presetCosts.map((p) => p.cost.totalUsd), 0.01);

  // Alternatives: models with every capability this one has, ranked by how close their price is.
  const required = CAPABILITIES.filter((c) => m.capabilities[c] && c !== "open_weights");
  const alternatives = (await getAllModels())
    .map((m) => toView(m))
    .filter((x) => x.id !== m.id && required.every((c) => x.capabilities[c]))
    .sort((a, b) => a.blendedPrice - b.blendedPrice)
    .filter((x) => x.blendedPrice < m.blendedPrice || (x.intelligenceIndex ?? 0) > (m.intelligenceIndex ?? 0))
    .slice(0, 3);

  return (
    <article className="space-y-10">
      <nav className="text-sm text-ink-3"><Link href="/" className="hover:text-ink">Explore</Link> / {m.provider}</nav>

      <header className="grid gap-8 lg:grid-cols-[1.4fr_1fr] lg:items-end">
        <div>
          <div className="mb-3 flex items-center gap-2 text-sm text-ink-2">
            <ProviderDot id={m.providerId} /> {m.provider}
            <span className="text-ink-3">·</span>
            <SpeedGlyph tier={m.speedTier} withLabel />
            <span className="text-ink-3">·</span>
            <span>Released {formatDate(m.releaseDate)}</span>
          </div>
          <h1 className="font-display text-6xl leading-[0.9] tracking-tight sm:text-7xl">{m.name}</h1>
          {m.description && <p className="mt-4 max-w-xl text-[15px] text-ink-2">{m.description}</p>}
          <div className="mt-6"><ModelActions id={m.id} name={m.name} /></div>
        </div>
        <Card className="grid grid-cols-2 gap-px overflow-hidden bg-line">
          {[
            ["Input / 1M", formatPrice(m.pricing.input)],
            ["Output / 1M", formatPrice(m.pricing.output)],
            ["Cached input / 1M", formatPrice(m.pricing.cachedInput)],
            ["Blended (3:1)", formatPrice(m.blendedPrice)],
          ].map(([k, v]) => (
            <div key={k} className="bg-surface px-5 py-4">
              <div className="text-[11px] tracking-wide text-ink-3 uppercase">{k}</div>
              <div className="num mt-1 text-2xl font-semibold">{v}</div>
            </div>
          ))}
        </Card>
      </header>

      <section className="grid gap-6 lg:grid-cols-3">
        <Card className="p-6">
          <Eyebrow>Specs</Eyebrow>
          <dl className="mt-4 space-y-3 text-sm">
            {[
              ["Context window", `${formatTokens(m.contextWindow)} tokens`],
              ["Max output", m.maxOutputTokens ? `${formatTokens(m.maxOutputTokens)} tokens` : "—"],
              ["Input", m.modalities.input.join(", ")],
              ["Output", m.modalities.output.join(", ")],
              ["Knowledge cutoff", m.knowledgeCutoff ?? "—"],
              ["Intelligence index", m.intelligenceIndex != null ? String(m.intelligenceIndex) : "Not benchmarked"],
              ["Served by", `${m.providerCount} API providers`],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 border-b border-line pb-3 last:border-0 last:pb-0">
                <dt className="text-ink-2">{k}</dt>
                <dd className="num text-right capitalize">{v}</dd>
              </div>
            ))}
          </dl>
        </Card>

        <Card className="p-6 lg:col-span-2">
          <Eyebrow>What it costs per month</Eyebrow>
          <ul className="mt-4 space-y-4">
            {presetCosts.map((p) => (
              <li key={p.id}>
                <div className="flex items-baseline justify-between gap-4 text-sm">
                  <span>
                    <span className="font-medium">{p.label}</span>
                    <span className="ml-2 text-xs text-ink-3">{formatTokens(p.inputTokens)} in · {formatTokens(p.outputTokens)} out{p.cachedInputRatio ? ` · ${p.cachedInputRatio * 100}% cached` : ""}</span>
                  </span>
                  <span className="num text-lg font-semibold">{formatUsd(p.cost.totalUsd)}</span>
                </div>
                <Bar percent={(p.cost.totalUsd / maxPreset) * 100} tone="accent" className="mt-2" />
              </li>
            ))}
          </ul>
          <div className="mt-5 flex flex-wrap gap-1.5">
            {CAPABILITIES.map((c) => <CapabilityPill key={c} cap={c} on={m.capabilities[c]} />)}
          </div>
        </Card>
      </section>

      <Card className="p-6">
        <Eyebrow>Price history</Eyebrow>
        <div className="mt-4"><PriceHistory points={history} /></div>
      </Card>

      {alternatives.length > 0 && (
        <section>
          <Eyebrow className="mb-3">Worth comparing — same capabilities</Eyebrow>
          <div className="grid gap-3 sm:grid-cols-3">
            {alternatives.map((a) => {
              const diff = m.blendedPrice > 0 ? a.blendedPrice / m.blendedPrice : null;
              return (
                <Link key={a.id} href={`/models/${a.id}`} className="group rounded-2xl border border-line bg-surface p-5 transition hover:border-ink">
                  <div className="flex items-center gap-2 text-xs text-ink-3"><ProviderDot id={a.providerId} /> {a.provider}</div>
                  <div className="mt-1 font-display text-2xl group-hover:underline group-hover:decoration-accent">{a.name}</div>
                  <div className="num mt-3 flex items-baseline justify-between text-sm">
                    <span>{formatPrice(a.blendedPrice)} / 1M</span>
                    {diff !== null && <span className={diff < 1 ? "text-good" : "text-ink-3"}>{diff < 1 ? `${Math.round((1 - diff) * 100)}% cheaper` : `${diff.toFixed(1)}× price`}</span>}
                  </div>
                  <div className="num mt-1 text-xs text-ink-3">IQ {a.intelligenceIndex ?? "—"} vs {m.intelligenceIndex ?? "—"}</div>
                </Link>
              );
            })}
          </div>
        </section>
      )}
    </article>
  );
}
