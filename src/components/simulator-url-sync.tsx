"use client";

import { useEffect } from "react";
import { workloadStore } from "@/lib/stores";

/** Applies workload values from a shared /simulate?in=&out=&cache= link, once. */
export function SimulatorUrlSync(props: { inputTokens?: number; outputTokens?: number; cachedInputRatio?: number }) {
  const { inputTokens, outputTokens, cachedInputRatio } = props;
  useEffect(() => {
    if (inputTokens === undefined && outputTokens === undefined && cachedInputRatio === undefined) return;
    const w = workloadStore.get();
    workloadStore.set({
      presetId: null,
      inputTokens: inputTokens ?? w.inputTokens,
      outputTokens: outputTokens ?? w.outputTokens,
      cachedInputRatio: Math.min(0.95, Math.max(0, cachedInputRatio ?? w.cachedInputRatio)),
    });
  }, [inputTokens, outputTokens, cachedInputRatio]);
  return null;
}
