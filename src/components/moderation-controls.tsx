"use client";

import { Check, KeyRound, Loader2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { ui } from "@/lib/stores";

const TOKEN_KEY = "tokenwise:admin-token";

/** Accept / reject buttons for one pending submission. */
export function ModerationControls({ id, requiresToken }: { id: number; requiresToken: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"accept" | "reject" | null>(null);
  const [note, setNote] = useState("");
  const [needToken, setNeedToken] = useState(false);
  const [token, setToken] = useState("");

  async function act(action: "accept" | "reject") {
    const saved = typeof window !== "undefined" ? sessionStorage.getItem(TOKEN_KEY) ?? "" : "";
    if (requiresToken && !saved && !token) {
      setNeedToken(true);
      return;
    }
    if (token) sessionStorage.setItem(TOKEN_KEY, token);
    setBusy(action);
    try {
      const res = await fetch(`/api/submissions/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...(requiresToken ? { "x-admin-token": token || saved } : {}) },
        body: JSON.stringify({ action, note: note.trim() || undefined }),
      });
      const body = await res.json();
      if (res.status === 401) {
        sessionStorage.removeItem(TOKEN_KEY);
        setNeedToken(true);
        ui.toast("Admin token rejected");
        return;
      }
      if (!res.ok) {
        ui.toast(body.error?.message ?? "Couldn't update the submission");
        return;
      }
      const applied = body.data.applied;
      ui.toast(
        action === "reject"
          ? `Submission #${id} rejected`
          : applied?.kind === "price_change"
            ? `Price updated in the catalog`
            : applied?.kind === "new_model"
              ? `Model added to the catalog`
              : `Submission #${id} accepted`,
      );
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex w-full flex-col gap-2 sm:w-64">
      {needToken && (
        <label className="flex items-center gap-2 rounded-lg border border-line bg-bg px-2">
          <KeyRound className="size-3.5 text-ink-3" />
          <input
            type="password"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="Admin token"
            aria-label="Admin token"
            className="h-8 flex-1 bg-transparent text-xs outline-none"
          />
        </label>
      )}
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={300}
        placeholder="Review note (optional)"
        aria-label={`Review note for submission ${id}`}
        className="h-8 rounded-lg border border-line bg-bg px-2.5 text-xs outline-none focus:border-ink"
      />
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => act("accept")}
          className={cn("inline-flex h-8 items-center justify-center gap-1.5 rounded-lg bg-good text-xs font-medium text-white transition hover:brightness-110 disabled:opacity-60")}
        >
          {busy === "accept" ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />} Accept
        </button>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => act("reject")}
          className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-line text-xs font-medium transition hover:border-bad hover:text-bad disabled:opacity-60"
        >
          {busy === "reject" ? <Loader2 className="size-3.5 animate-spin" /> : <X className="size-3.5" />} Reject
        </button>
      </div>
    </div>
  );
}
