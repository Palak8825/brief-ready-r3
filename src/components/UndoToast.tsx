"use client";

import { useEffect } from "react";
import { UNDO_MS } from "@/lib/undo";

/** On a wide screen it sits at the right: the cards' buttons are on the left, so it never covers one. */
/** "Accepted · Undo", for ten seconds after a decision. Keyed by the step, so the next one starts its own time. */
export function UndoToast({ label, onUndo, onDone }: { label: string; onUndo: () => void; onDone: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onDone, UNDO_MS);
    return () => clearTimeout(timer);
    // The time runs from when this step was taken, not from the last render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div data-undo role="status" className="fixed inset-x-0 bottom-20 z-40 lg:bottom-5 mx-auto lg:right-[calc(1.25rem+var(--dock,0px))] lg:left-auto lg:mx-0 flex w-fit max-w-[calc(100vw-2rem)] items-center gap-3 rounded-full bg-ink py-1 pr-1.5 pl-5 text-[15px] text-white shadow-lg print:hidden">
      <span>{label}</span>
      <span aria-hidden>·</span>
      <button type="button" className="min-h-11 rounded-full px-3 font-semibold underline underline-offset-4 hover:bg-white/10 pointer-fine:min-h-9" onClick={onUndo}>
        Undo
      </button>
    </div>
  );
}
