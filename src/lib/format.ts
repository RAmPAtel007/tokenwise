/** Display formatting, shared by server and client. */

export function formatUsd(v: number | null | undefined, opts: { precise?: boolean } = {}): string {
  if (v == null) return "—";
  if (v === 0) return "$0";
  if (v < 0.01) return opts.precise ? `$${v.toFixed(4)}` : "<$0.01";
  if (v < 100) return `$${v.toFixed(2)}`;
  return `$${Math.round(v).toLocaleString("en-US")}`;
}

/** Per-1M-token price: $0.15, $3, $1.1952 */
export function formatPrice(v: number | null | undefined): string {
  if (v == null) return "—";
  if (v === 0) return "Free";
  if (v >= 1) return `$${v.toFixed(2).replace(/\.00$/, "")}`;
  // Sub-dollar: keep up to 4 significant decimals, but never fewer than 2 ($0.10, $0.125, $0.0028).
  const [, dec = ""] = v.toFixed(4).replace(/0+$/, "").split(".");
  return `$0.${dec.padEnd(2, "0")}`;
}

/** 1050000 → "1.05M", 131072 → "131K" */
export function formatTokens(n: number | null | undefined): string {
  if (n == null) return "—";
  if (n >= 1_000_000_000) return `${+(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}K`;
  return String(n);
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}

/** Map a value onto 0–100 on a log scale (for price / context bars spanning orders of magnitude). */
export function logPercent(v: number, min: number, max: number): number {
  if (v <= 0) return 2;
  const lo = Math.log10(Math.max(min, 1e-6));
  const hi = Math.log10(max);
  if (hi === lo) return 100;
  return Math.max(2, Math.min(100, ((Math.log10(v) - lo) / (hi - lo)) * 100));
}

/** Stable, distinct color per provider (used for dots, chart points). */
const PROVIDER_COLORS: Record<string, string> = {
  openai: "#10a37f",
  anthropic: "#d97757",
  google: "#4285f4",
  xai: "#8b8b8b",
  meta: "#0866ff",
  mistral: "#fa520f",
  deepseek: "#4d6bfe",
  alibaba: "#7c3aed",
  moonshotai: "#16a3b6",
  zhipuai: "#3859ff",
  minimax: "#e11d48",
  amazon: "#ff9900",
  cohere: "#39594d",
  xiaomi: "#ff6900",
  nvidia: "#76b900",
};
export function providerColor(id: string): string {
  if (PROVIDER_COLORS[id]) return PROVIDER_COLORS[id];
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 360;
  return `hsl(${h} 55% 50%)`;
}
