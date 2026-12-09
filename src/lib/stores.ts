"use client";

import { useSyncExternalStore } from "react";
import { WORKLOAD_PRESETS, type Workload } from "./cost";

/**
 * Tiny localStorage-backed stores built on useSyncExternalStore: every
 * component reading a store re-renders when it changes (including from other
 * tabs), with no provider wrapper and no extra library.
 */
function createLocalStore<T>(key: string, fallback: T, isValid: (v: unknown) => v is T, clientFallback?: () => T) {
  const listeners = new Set<() => void>();
  let cache: T | undefined;

  const read = (): T => {
    if (cache !== undefined) return cache;
    try {
      const raw = localStorage.getItem(key);
      const parsed: unknown = raw ? JSON.parse(raw) : undefined;
      cache = isValid(parsed) ? parsed : (clientFallback?.() ?? fallback);
    } catch {
      cache = fallback;
    }
    return cache;
  };

  const write = (value: T) => {
    cache = value;
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* private mode / quota: keep in memory */
    }
    listeners.forEach((l) => l());
  };

  const subscribe = (l: () => void) => {
    listeners.add(l);
    const onStorage = (e: StorageEvent) => {
      if (e.key === key) {
        cache = undefined;
        l();
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(l);
      window.removeEventListener("storage", onStorage);
    };
  };

  return {
    get: read,
    set: write,
    use: () => useSyncExternalStore(subscribe, read, () => fallback),
  };
}

/* ── Model Duel (2–3 pinned models) ─────────────────────────────────────── */
export const MAX_DUEL = 3;
const isIdList = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");
export const duelStore = createLocalStore<string[]>("tokenwise:duel", [], isIdList);

export function toggleDuel(id: string): "added" | "removed" | "full" {
  const ids = duelStore.get();
  if (ids.includes(id)) {
    duelStore.set(ids.filter((x) => x !== id));
    return "removed";
  }
  if (ids.length >= MAX_DUEL) return "full";
  duelStore.set([...ids, id]);
  return "added";
}

/* ── Active workload (shared by Explorer's "monthly" column and Simulator) ─ */
export interface WorkloadState extends Required<Workload> {
  presetId: string | null;
}
const DEFAULT_WORKLOAD: WorkloadState = { presetId: "chatbot", ...pick(WORKLOAD_PRESETS[0]) };
function pick(p: (typeof WORKLOAD_PRESETS)[number]): Required<Workload> {
  return { inputTokens: p.inputTokens, outputTokens: p.outputTokens, cachedInputRatio: p.cachedInputRatio };
}
const isWorkload = (v: unknown): v is WorkloadState =>
  !!v && typeof v === "object" && typeof (v as WorkloadState).inputTokens === "number" && typeof (v as WorkloadState).outputTokens === "number";
export const workloadStore = createLocalStore<WorkloadState>("tokenwise:workload", DEFAULT_WORKLOAD, isWorkload);

export function applyPreset(id: string) {
  const p = WORKLOAD_PRESETS.find((x) => x.id === id);
  if (p) workloadStore.set({ presetId: p.id, ...pick(p) });
}

/* ── Theme ──────────────────────────────────────────────────────────────── */
export type Theme = "light" | "dark";
const isTheme = (v: unknown): v is Theme => v === "light" || v === "dark";
// With nothing saved, follow whatever the pre-paint script chose (the OS setting).
export const themeStore = createLocalStore<Theme>("tokenwise:theme", "light", isTheme, () =>
  document.documentElement.dataset.theme === "dark" ? "dark" : "light",
);
export function setTheme(t: Theme) {
  themeStore.set(t);
  document.documentElement.dataset.theme = t;
}

/* ── App-wide UI events (palette, submit drawer, toasts) ────────────────── */
export type SubmitPreset = { type?: "price_change" | "new_model"; modelId?: string };
export const ui = {
  openPalette: () => window.dispatchEvent(new CustomEvent("tw:palette")),
  openSubmit: (preset: SubmitPreset = {}) => window.dispatchEvent(new CustomEvent("tw:submit", { detail: preset })),
  toast: (message: string) => window.dispatchEvent(new CustomEvent("tw:toast", { detail: message })),
};
