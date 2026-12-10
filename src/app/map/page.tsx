import type { Metadata } from "next";
import { ValueMap } from "@/components/value-map";
import { toView } from "@/lib/filter";
import { getAllModels } from "@/server/repo";

export const metadata: Metadata = { title: "Value map" };

export default async function MapPage() {
  const models = (await getAllModels()).map((m) => toView(m));
  return (
    <div className="space-y-8">
      <header className="max-w-3xl">
        <p className="mb-3 text-[11px] font-semibold tracking-[0.16em] text-accent-text uppercase">Value map</p>
        <h1 className="font-display text-5xl leading-[0.95] tracking-tight sm:text-6xl">Where the value is.</h1>
        <p className="mt-4 text-[15px] text-ink-2">
          Each dot is a model: further right costs more, higher is smarter. Anything below the orange line is dominated — some other model is both cheaper and at least as capable.
        </p>
      </header>
      <ValueMap models={models} />
    </div>
  );
}
