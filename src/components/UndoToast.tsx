"use client";

import { useEffect } from "react";
import { UNDO_MS } from "@/lib/undo";

/** On a wide screen it sits at the right: the cards' buttons are on the left, so it never covers one. */
/** "Accepted · Undo", for ten seconds after a decision. Keyed by the step, so the next one starts its own time. */
export function UndoToast({ label, strip = false, onUndo, onDone }: { label: string; /** On the judges' split screen: a strip along the frame's bottom, over the main action, so it covers no line of the brief half-way. */ strip?: boolean; onUndo: () => void; onDone: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onDone, UNDO_MS);
    return () => clearTimeout(timer);
    // The time runs from when this step was taken, not from the last render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div data-undo role="status" className={`fixed inset-x-0 z-40 flex items-center gap-3 bg-ink text-[15px] text-white print:hidden ${strip ? "bottom-[57px] justify-center px-4 lg:bottom-0 pointer-coarse:max-lg:bottom-[65px]" : "bottom-20 mx-auto w-fit max-w-[calc(100vw-2rem)] rounded-full py-1 pr-1.5 pl-5 shadow-lg lg:right-[calc(1.25rem+var(--dock,0px))] lg:bottom-5 lg:left-auto lg:mx-0"}`}>
      <span>{label}</span>
      <span aria-hidden>·</span>
      <button type="button" className="min-h-11 rounded-full px-3 font-semibold underline underline-offset-4 hover:bg-white/10 pointer-fine:min-h-9" onClick={onUndo}>
        Undo
      </button>
    </div>
  );
}
