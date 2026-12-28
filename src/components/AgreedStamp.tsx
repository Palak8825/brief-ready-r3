"use client";

import { useEffect, useState } from "react";
import { Check } from "@/components/icons";
import { isFirstStamp, rememberStamp } from "@/lib/agreed-stamp";

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/**
 * "AGREED · Meera · 28 Dec 2026 · 6 of 6 points agreed". It lands once (400 ms),
 * then never moves again: not on a later visit, not in the PDF, and not at all
 * for people who asked for less motion.
 */
export function AgreedStamp({ parts, brief, animate }: { parts: readonly string[]; /** Remembers that this brief's stamp has landed. */ brief?: string; /** The client's page: it has just been sent. */ animate?: boolean }) {
  const [first] = useState(() => animate ?? isFirstStamp(storage(), brief));
  useEffect(() => {
    if (brief) rememberStamp(storage(), brief);
  }, [brief]);
  return (
    <span
      data-agreement
      data-stamp={first ? "lands" : "still"}
      className={`inline-flex max-w-full -rotate-1 items-center gap-2 rounded-md border-2 border-ok-dot px-3 py-1 text-sm font-semibold text-ok-fg outline-1 outline-offset-2 outline-ok-dot print:rotate-0 ${first ? "stamp-in" : ""}`}
    >
      <Check aria-hidden className="size-4 shrink-0" strokeWidth={3} />
      <span className="min-w-0">
        <span className="tracking-[0.12em] uppercase">Agreed</span>
        {parts.map((p) => (
          <span key={p}>
            {" · "}
            <span className="inline-block">{p}</span>
          </span>
        ))}
      </span>
    </span>
  );
}
