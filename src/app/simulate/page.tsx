import type { Metadata } from "next";
import { Simulator } from "@/components/simulator";
import { SimulatorUrlSync } from "@/components/simulator-url-sync";
import { toView } from "@/lib/filter";
import { CAPABILITIES, type Capability } from "@/lib/types";
import { getAllModels } from "@/server/repo";

export const metadata: Metadata = { title: "Cost simulator" };

export default async function SimulatePage({ searchParams }: PageProps<"/simulate">) {
  const sp = await searchParams;
  const caps = String(sp.caps ?? "").split(",").filter((c): c is Capability => (CAPABILITIES as readonly string[]).includes(c));
  const num = (v: unknown) => (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : undefined);

  return (
    <div className="space-y-8">
      <header className="max-w-3xl">
        <p className="mb-3 text-[11px] font-semibold tracking-[0.16em] text-accent-text uppercase">Monthly cost simulator</p>
        <h1 className="font-display text-5xl leading-[0.95] tracking-tight sm:text-6xl">What will it actually cost?</h1>
        <p className="mt-4 text-[15px] text-ink-2">
          Describe your traffic once. Every model is priced for that exact workload — input, cached input and output billed separately — and ranked cheapest first.
        </p>
      </header>
      {/* A shared link (/simulate?in=…&out=…) seeds the workload once, then the page owns it. */}
      <SimulatorUrlSync inputTokens={num(sp.in)} outputTokens={num(sp.out)} cachedInputRatio={num(sp.cache)} />
      <Simulator catalog={(await getAllModels()).map((m) => toView(m))} initialCaps={caps} initialBudget={num(sp.budget)} />
    </div>
  );
}
