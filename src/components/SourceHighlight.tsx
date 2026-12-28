"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Span } from "@/lib/clause";

/**
 * What is highlighted: quote spans in the client's words (empty = "nothing
 * supports this") and the entries they belong to (item ids, "decision:x").
 */
export interface Highlight {
  key: string;
  spans: Span[];
  targets: string[];
  /** Set by a click on the client's message: the message doesn't scroll to itself, the item row is scrolled to instead. */
  origin?: "message";
}

interface HighlightApi {
  active: Highlight | null;
  toggle: (next: Highlight) => void;
  clear: () => void;
}

const HighlightContext = createContext<HighlightApi | null>(null);

function useHighlight(): HighlightApi {
  const api = useContext(HighlightContext);
  if (!api) throw new Error("SourceButton needs a SourceProvider");
  return api;
}

/** The highlight, or null outside a SourceProvider (the landing preview: static, nothing to point at). */
export function useOptionalHighlight(): HighlightApi | null {
  return useContext(HighlightContext);
}

/** True when the active highlight points at this trace entry. */
export function useIsTarget(...ids: string[]): boolean {
  const { active } = useHighlight();
  return !!active && ids.some((id) => active.targets.includes(id));
}

/**
 * `sticky` (the Review tab): a selection, not a passing highlight. It stays
 * while the visitor works in the detail panel, and changes only when another
 * item is picked. `initial` is selected on arrival.
 */
export function SourceProvider({ children, sticky = false, initial = null }: { children: ReactNode; sticky?: boolean; initial?: Highlight | null }) {
  const [active, setActive] = useState<Highlight | null>(initial);

  // Otherwise clicking anywhere else, or Escape, clears the highlight.
  useEffect(() => {
    if (sticky) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest("[data-source-trigger], [data-source-panel]")) return;
      setActive(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setActive(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [sticky]);

  // Sticky: picking the same item again keeps it selected.
  const toggle = (next: Highlight) => setActive((cur) => (cur?.key === next.key && !sticky ? null : next));

  return <HighlightContext.Provider value={{ active, toggle, clear: () => setActive(null) }}>{children}</HighlightContext.Provider>;
}

/** "S2" (or "No source"): outlines the client's words in their message or reply. */
export function SourceButton({
  sourceKey,
  spans,
  label,
  targets = [],
  describe,
  compact = false,
}: {
  sourceKey: string;
  spans: Span[];
  label: string;
  targets?: string[];
  /** What the button points at, for screen readers. */
  describe?: string;
  /** Tighter sides, inside a line of text. */
  compact?: boolean;
}) {
  const { active, toggle } = useHighlight();
  const pressed = active?.key === sourceKey;
  const what = describe ? ` for ${describe}` : "";
  return (
    <button
      type="button"
      data-source-trigger
      aria-pressed={pressed}
      aria-label={spans.length ? `Show the client's words${what} (${label})` : `No client sentence${what}`}
      className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-full px-2 text-xs font-medium pointer-fine:min-h-6 pointer-fine:min-w-7 ${compact ? "pointer-fine:px-1" : ""} ${
        pressed ? "bg-ink text-white" : "text-muted hover:bg-selected hover:text-ink"
      }`}
      onClick={() => toggle({ key: sourceKey, spans, targets })}
    >
      {label}
    </button>
  );
}
