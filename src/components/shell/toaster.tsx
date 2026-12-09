"use client";

import { useEffect, useState } from "react";

/** Minimal toast: listens for `tw:toast` events, shows one message at a time. */
export function Toaster() {
  const [msg, setMsg] = useState<{ id: number; text: string } | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const on = (e: Event) => {
      clearTimeout(timer);
      setMsg({ id: Date.now(), text: (e as CustomEvent<string>).detail });
      timer = setTimeout(() => setMsg(null), 2400);
    };
    window.addEventListener("tw:toast", on);
    return () => {
      window.removeEventListener("tw:toast", on);
      clearTimeout(timer);
    };
  }, []);

  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-20 z-[70] flex justify-center px-4">
      {msg && (
        <div key={msg.id} className="rise rounded-full bg-ink px-4 py-2 text-sm text-bg shadow-card">
          {msg.text}
        </div>
      )}
    </div>
  );
}
