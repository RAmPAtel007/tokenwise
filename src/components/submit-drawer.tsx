"use client";

import { Check, Loader2, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { formatPrice } from "@/lib/format";
import { fieldErrors, submissionSchema } from "@/lib/schemas";
import type { SubmitPreset } from "@/lib/stores";
import { CAPABILITIES, CAPABILITY_LABELS, type Capability, type ModelView } from "@/lib/types";

type Kind = "price_change" | "new_model";

interface FormState {
  modelId: string;
  newInputPrice: string;
  newOutputPrice: string;
  name: string;
  provider: string;
  inputPrice: string;
  outputPrice: string;
  contextWindow: string;
  capabilities: Capability[];
  sourceUrl: string;
  note: string;
  contactEmail: string;
}

const EMPTY: FormState = {
  modelId: "",
  newInputPrice: "",
  newOutputPrice: "",
  name: "",
  provider: "",
  inputPrice: "",
  outputPrice: "",
  contextWindow: "",
  capabilities: [],
  sourceUrl: "",
  note: "",
  contactEmail: "",
};

/** "" → undefined so Zod reports "Enter a number" instead of coercing to 0. */
const num = (s: string) => (s.trim() === "" ? undefined : Number(s));
const opt = (s: string) => (s.trim() === "" ? undefined : s.trim());

function buildPayload(kind: Kind, f: FormState) {
  return kind === "price_change"
    ? { type: kind, modelId: f.modelId, newInputPrice: num(f.newInputPrice), newOutputPrice: num(f.newOutputPrice), sourceUrl: f.sourceUrl.trim(), note: opt(f.note), contactEmail: f.contactEmail.trim() }
    : { type: kind, name: f.name.trim(), provider: f.provider.trim(), inputPrice: num(f.inputPrice), outputPrice: num(f.outputPrice), contextWindow: num(f.contextWindow), capabilities: f.capabilities, sourceUrl: f.sourceUrl.trim(), note: opt(f.note), contactEmail: f.contactEmail.trim() };
}

/** Right-hand drawer: suggest a new model or report a price change. */
export function SubmitDrawer({ catalog }: { catalog: ModelView[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Kind>("price_change");
  const [form, setForm] = useState<FormState>(EMPTY);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [attempted, setAttempted] = useState(false);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [result, setResult] = useState<unknown>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const on = (e: Event) => {
      const preset = (e as CustomEvent<SubmitPreset>).detail ?? {};
      const k = preset.type ?? (preset.modelId ? "price_change" : "price_change");
      const m = preset.modelId ? catalog.find((x) => x.id === preset.modelId) : undefined;
      setKind(k);
      setForm({ ...EMPTY, modelId: m?.id ?? "", newInputPrice: m ? String(m.pricing.input) : "", newOutputPrice: m ? String(m.pricing.output) : "" });
      setTouched({});
      setAttempted(false);
      setServerErrors({});
      setStatus("idle");
      setResult(null);
      setOpen(true);
    };
    window.addEventListener("tw:submit", on);
    return () => window.removeEventListener("tw:submit", on);
  }, [catalog]);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const payload = useMemo(() => buildPayload(kind, form), [kind, form]);
  const parsed = useMemo(() => submissionSchema.safeParse(payload), [payload]);
  const clientErrors = parsed.success ? {} : fieldErrors(parsed.error);
  const errorFor = (field: string) => serverErrors[field] ?? ((touched[field] || attempted) ? clientErrors[field] : undefined);

  const model = catalog.find((m) => m.id === form.modelId);
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setServerErrors((e) => {
      const rest = { ...e };
      delete rest[k];
      return rest;
    });
  };
  const blur = (k: string) => setTouched((t) => ({ ...t, [k]: true }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setAttempted(true);
    if (!parsed.success) return;
    setStatus("sending");
    try {
      const res = await fetch("/api/submissions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(parsed.data) });
      const body = await res.json();
      if (!res.ok) {
        setServerErrors(body.error?.fields ?? {});
        setMessage(body.error?.message ?? "Something went wrong.");
        setStatus("error");
        return;
      }
      setResult(body.data);
      setStatus("done");
    } catch {
      setMessage("Network error. Check your connection and try again.");
      setStatus("error");
    }
  }

  return (
    <dialog
      ref={dialog}
      onClose={() => setOpen(false)}
      onClick={(e) => e.target === e.currentTarget && setOpen(false)}
      aria-labelledby="submit-title"
      className="m-0 ml-auto h-dvh max-h-dvh w-[min(980px,100vw)] max-w-none border-l border-line bg-bg p-0 text-ink shadow-card backdrop:bg-black/40 backdrop:backdrop-blur-[2px] open:animate-[rise_.25s_ease-out]"
    >
      <div className="flex h-full flex-col">
        <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-5">
          <div>
            <h2 id="submit-title" className="font-display text-3xl leading-tight">Help keep prices honest</h2>
            <p className="mt-1 text-sm text-ink-2">Submissions are validated on both sides, saved to SQLite, and reviewed before they reach the catalog.</p>
          </div>
          <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="rounded-full p-2 text-ink-2 hover:bg-surface-2">
            <X className="size-5" />
          </button>
        </div>

        {status === "done" ? (
          <Success result={result} onAnother={() => { setForm(EMPTY); setStatus("idle"); setAttempted(false); setTouched({}); }} onClose={() => setOpen(false)} />
        ) : (
          <div className="grid min-h-0 flex-1 md:grid-cols-[1fr_380px]">
            <form onSubmit={submit} noValidate className="min-h-0 space-y-5 overflow-y-auto px-6 py-6">
              <div role="tablist" aria-label="Submission type" className="inline-flex rounded-full border border-line bg-surface p-1">
                {(["price_change", "new_model"] as Kind[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    role="tab"
                    aria-selected={kind === k}
                    onClick={() => { setKind(k); setAttempted(false); setTouched({}); setServerErrors({}); }}
                    className={cn("rounded-full px-4 py-1.5 text-sm transition", kind === k ? "bg-ink text-bg" : "text-ink-2 hover:text-ink")}
                  >
                    {k === "price_change" ? "Report price change" : "Suggest a new model"}
                  </button>
                ))}
              </div>

              {kind === "price_change" ? (
                <>
                  <Field label="Model" error={errorFor("modelId")}>
                    <select
                      value={form.modelId}
                      onChange={(e) => {
                        const m = catalog.find((x) => x.id === e.target.value);
                        setForm((f) => ({ ...f, modelId: e.target.value, newInputPrice: m ? String(m.pricing.input) : "", newOutputPrice: m ? String(m.pricing.output) : "" }));
                      }}
                      onBlur={() => blur("modelId")}
                      className={inputCls(!!errorFor("modelId"))}
                    >
                      <option value="">Choose a model…</option>
                      {catalog.map((m) => (
                        <option key={m.id} value={m.id}>{m.name} — {m.provider}</option>
                      ))}
                    </select>
                  </Field>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="New input price ($ / 1M)" hint={model ? `Currently ${formatPrice(model.pricing.input)}` : undefined} error={errorFor("newInputPrice")}>
                      <input inputMode="decimal" value={form.newInputPrice} onChange={(e) => set("newInputPrice", e.target.value)} onBlur={() => blur("newInputPrice")} className={inputCls(!!errorFor("newInputPrice"))} placeholder="e.g. 2.5" />
                    </Field>
                    <Field label="New output price ($ / 1M)" hint={model ? `Currently ${formatPrice(model.pricing.output)}` : undefined} error={errorFor("newOutputPrice")}>
                      <input inputMode="decimal" value={form.newOutputPrice} onChange={(e) => set("newOutputPrice", e.target.value)} onBlur={() => blur("newOutputPrice")} className={inputCls(!!errorFor("newOutputPrice"))} placeholder="e.g. 10" />
                    </Field>
                  </div>
                </>
              ) : (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Model name" error={errorFor("name")}>
                      <input value={form.name} onChange={(e) => set("name", e.target.value)} onBlur={() => blur("name")} className={inputCls(!!errorFor("name"))} placeholder="e.g. Nova Pro 2" />
                    </Field>
                    <Field label="Provider" error={errorFor("provider")}>
                      <input value={form.provider} onChange={(e) => set("provider", e.target.value)} onBlur={() => blur("provider")} className={inputCls(!!errorFor("provider"))} placeholder="e.g. Amazon" />
                    </Field>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <Field label="Input $ / 1M" error={errorFor("inputPrice")}>
                      <input inputMode="decimal" value={form.inputPrice} onChange={(e) => set("inputPrice", e.target.value)} onBlur={() => blur("inputPrice")} className={inputCls(!!errorFor("inputPrice"))} placeholder="0.8" />
                    </Field>
                    <Field label="Output $ / 1M" error={errorFor("outputPrice")}>
                      <input inputMode="decimal" value={form.outputPrice} onChange={(e) => set("outputPrice", e.target.value)} onBlur={() => blur("outputPrice")} className={inputCls(!!errorFor("outputPrice"))} placeholder="3.2" />
                    </Field>
                    <Field label="Context (tokens)" error={errorFor("contextWindow")}>
                      <input inputMode="numeric" value={form.contextWindow} onChange={(e) => set("contextWindow", e.target.value)} onBlur={() => blur("contextWindow")} className={inputCls(!!errorFor("contextWindow"))} placeholder="300000" />
                    </Field>
                  </div>
                  <fieldset>
                    <legend className="mb-2 text-sm font-medium">Capabilities</legend>
                    <div className="flex flex-wrap gap-2">
                      {CAPABILITIES.map((c) => {
                        const on = form.capabilities.includes(c);
                        return (
                          <button
                            key={c}
                            type="button"
                            aria-pressed={on}
                            onClick={() => set("capabilities", on ? form.capabilities.filter((x) => x !== c) : [...form.capabilities, c])}
                            className={cn("rounded-full border px-3 py-1 text-sm transition", on ? "border-ink bg-ink text-bg" : "border-line bg-surface text-ink-2 hover:border-line-strong")}
                          >
                            {CAPABILITY_LABELS[c]}
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>
                </>
              )}

              <Field label="Source link" hint="Official pricing page, docs or announcement" error={errorFor("sourceUrl")}>
                <input type="url" value={form.sourceUrl} onChange={(e) => set("sourceUrl", e.target.value)} onBlur={() => blur("sourceUrl")} className={inputCls(!!errorFor("sourceUrl"))} placeholder="https://…" />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Note (optional)" error={errorFor("note")}>
                  <input value={form.note} onChange={(e) => set("note", e.target.value)} onBlur={() => blur("note")} className={inputCls(!!errorFor("note"))} placeholder="Anything reviewers should know" />
                </Field>
                <Field label="Email (optional)" error={errorFor("contactEmail")}>
                  <input type="email" value={form.contactEmail} onChange={(e) => set("contactEmail", e.target.value)} onBlur={() => blur("contactEmail")} className={inputCls(!!errorFor("contactEmail"))} placeholder="you@example.com" />
                </Field>
              </div>

              {status === "error" && <p role="alert" className="rounded-xl bg-bad-soft px-4 py-3 text-sm text-bad">{message}</p>}

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="submit"
                  disabled={status === "sending"}
                  className="inline-flex h-11 items-center gap-2 rounded-full bg-accent px-6 font-medium text-accent-ink transition hover:brightness-105 disabled:opacity-60"
                >
                  {status === "sending" && <Loader2 className="size-4 animate-spin" />}
                  Submit for review
                </button>
                <span className="text-xs text-ink-3">{parsed.success ? "Looks good — ready to send." : `${Object.keys(clientErrors).length} field${Object.keys(clientErrors).length === 1 ? "" : "s"} to fix`}</span>
              </div>
            </form>

            <Preview kind={kind} payload={payload} model={model} valid={parsed.success} />
          </div>
        )}
      </div>
    </dialog>
  );
}

function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 flex items-baseline justify-between gap-3 text-sm font-medium">
        {label}
        {hint && <span className="text-xs font-normal text-ink-3">{hint}</span>}
      </span>
      {children}
      {error && <span role="alert" className="mt-1 block text-xs text-bad">{error}</span>}
    </label>
  );
}

const inputCls = (bad: boolean) =>
  cn(
    "h-11 w-full rounded-xl border bg-surface px-3.5 text-sm outline-none transition placeholder:text-ink-3 focus:border-ink",
    bad ? "border-bad" : "border-line",
  );

/** Live preview: the exact JSON the API will receive, plus a before→after diff for price reports. */
function Preview({ kind, payload, model, valid }: { kind: Kind; payload: Record<string, unknown>; model?: ModelView; valid: boolean }) {
  const clean = Object.fromEntries(Object.entries(payload).filter(([, v]) => v !== undefined && v !== ""));
  const diffRows =
    kind === "price_change" && model
      ? [
          { label: "Input", from: model.pricing.input, to: payload.newInputPrice as number | undefined },
          { label: "Output", from: model.pricing.output, to: payload.newOutputPrice as number | undefined },
        ]
      : [];

  return (
    <aside className="min-h-0 overflow-y-auto border-t border-line bg-surface px-6 py-6 md:border-t-0 md:border-l">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-[11px] font-semibold tracking-[0.14em] text-ink-3 uppercase">Live JSON preview</h3>
        <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", valid ? "bg-good-soft text-good" : "bg-surface-2 text-ink-3")}>{valid ? "valid" : "incomplete"}</span>
      </div>

      {diffRows.length > 0 && (
        <div className="mb-4 space-y-2 rounded-xl border border-line bg-bg p-3">
          {diffRows.map((r) => {
            const changed = r.to !== undefined && Number.isFinite(r.to) && r.to !== r.from;
            const pct = changed && r.from > 0 ? ((r.to! - r.from) / r.from) * 100 : null;
            return (
              <div key={r.label} className="num flex items-center justify-between text-sm">
                <span className="text-ink-2">{r.label}</span>
                <span className="flex items-center gap-2">
                  <span className={cn(changed && "text-ink-3 line-through")}>{formatPrice(r.from)}</span>
                  {changed && (
                    <>
                      <span className="text-ink-3">→</span>
                      <span className="font-semibold">{formatPrice(r.to!)}</span>
                      {pct !== null && <span className={cn("text-xs", pct < 0 ? "text-good" : "text-bad")}>{pct > 0 ? "+" : ""}{pct.toFixed(0)}%</span>}
                    </>
                  )}
                </span>
              </div>
            );
          })}
        </div>
      )}

      <pre className="num overflow-x-auto rounded-xl bg-ink p-4 text-[12px] leading-relaxed text-bg">
        <code>{highlight(JSON.stringify(clean, null, 2))}</code>
      </pre>
      <p className="mt-3 text-xs text-ink-3">POST /api/submissions · validated by the same Zod schema on the server</p>
    </aside>
  );
}

/** Tiny JSON highlighter: keys accent, strings green, numbers plain. */
function highlight(json: string) {
  return json.split("\n").map((line, i) => {
    const m = /^(\s*)"([^"]+)":\s(.*)$/.exec(line);
    if (!m) return <span key={i}>{line}{"\n"}</span>;
    const [, indent, key, value] = m;
    const isString = value.startsWith('"');
    return (
      <span key={i}>
        {indent}
        <span style={{ color: "var(--accent)" }}>&quot;{key}&quot;</span>:{" "}
        <span style={{ color: isString ? "var(--good)" : undefined }}>{value}</span>
        {"\n"}
      </span>
    );
  });
}

function Success({ result, onAnother, onClose }: { result: unknown; onAnother: () => void; onClose: () => void }) {
  const r = result as { id: number; status: string; diff?: unknown } | null;
  return (
    <div className="rise flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
      <span className="grid size-14 place-items-center rounded-full bg-good-soft text-good">
        <Check className="size-7" />
      </span>
      <h3 className="font-display text-3xl">Submission #{r?.id} saved</h3>
      <p className="max-w-md text-sm text-ink-2">Thanks! It&apos;s stored with status <b>{r?.status}</b> and will be reviewed before it changes the catalog.</p>
      <pre className="num max-h-56 w-full max-w-lg overflow-auto rounded-xl bg-ink p-4 text-left text-[12px] text-bg">{JSON.stringify(result, null, 2)}</pre>
      <div className="flex gap-2">
        <button type="button" onClick={onAnother} className="rounded-full border border-line px-4 py-2 text-sm hover:bg-surface-2">Submit another</button>
        <Link href="/submissions" onClick={onClose} className="rounded-full bg-ink px-4 py-2 text-sm text-bg">View all submissions</Link>
      </div>
    </div>
  );
}
