import type { Metadata } from "next";
import { SmartPick } from "@/components/smart-pick";
import { CRITERIA, PICK_PRESETS, type Weights } from "@/lib/smart-pick";
import { CAPABILITIES, type Capability } from "@/lib/types";

export const metadata: Metadata = { title: "Smart Pick" };

export default async function PickPage({ searchParams }: PageProps<"/pick">) {
  const sp = await searchParams;
  // ?w=cost,intelligence,context,speed (0–5 each) restores a shared ranking.
  const parts = String(sp.w ?? "").split(",").map(Number);
  const weights: Weights =
    parts.length === 4 && parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 5) && parts.some((n) => n > 0)
      ? (Object.fromEntries(CRITERIA.map((c, i) => [c, parts[i]])) as Weights)
      : PICK_PRESETS[0].weights;
  const caps = String(sp.caps ?? "").split(",").filter((c): c is Capability => (CAPABILITIES as readonly string[]).includes(c));

  return (
    <div className="space-y-8">
      <header className="max-w-3xl">
        <p className="mb-3 text-[11px] font-semibold tracking-[0.16em] text-accent-text uppercase">Smart Pick</p>
        <h1 className="font-display text-5xl leading-[0.95] tracking-tight sm:text-6xl">Tell us what matters.</h1>
        <p className="mt-4 text-[15px] text-ink-2">
          Weight cost, intelligence, context and speed; mark your must-haves. Every model gets a transparent 0–100 match score — and the bars show exactly which priorities earned it.
        </p>
      </header>
      <SmartPick initialWeights={weights} initialCaps={caps} />
    </div>
  );
}
