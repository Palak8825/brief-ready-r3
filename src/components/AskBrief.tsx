"use client";

import { MessageCircleQuestionMark } from "@/components/icons";
import { useMemo, useState } from "react";
import { askPart } from "@/components/app-parts";
import type { Entry } from "@/components/AskPanel";
import type { AskBook } from "@/lib/ask";

export type AskState = "closed" | "open" | "failed";

/** Fetches the panel's code the first time, then says how it went. */
export function openAsk(set: (state: AskState) => void) {
  if (askPart.ready()) set("open");
  else askPart.load().then(() => set("open"), () => set("failed"));
}

export interface AskBriefProps {
  state: AskState;
  onState: (state: AskState) => void;
  /** Below 1024 px, and only its icon on a phone, so it covers less of the message. On a wider screen the rail has "Ask your brief". */
  floating: boolean;
  /** Made when the panel opens, not with every brief. */
  book: () => AskBook;
  /** Shows a line in the client's message on Review. */
  onOpenLine: (id: string) => void;
  onOpenReview: () => void;
  onAddQuestion: (text: string) => void;
  /** The Undo toast is up: the button moves above it below 1024 px. */
  raised?: boolean;
}

const AskPanel = askPart.Part;

/** The "Ask your brief" panel, and on small screens its floating button. It reads the brief; only a button you press can add a question. */
export function AskBrief({ state, onState, floating, raised = false, book: makeBook, ...props }: AskBriefProps) {
  const open = state === "open";
  const [entries, setEntries] = useState<Entry[]>([]);
  const book = useMemo(() => (open ? makeBook() : null), [open, makeBook]);
  const close = () => {
    onState("closed");
    // Back to the button that opened it, floating or in the rail.
    requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-ask-open]")?.focus());
  };
  if (!book)
    return !floating ? null : (
      <button
        type="button"
        data-ask-open
        onClick={() => openAsk(onState)}
        className={`fixed right-4 z-30 inline-flex min-h-11 items-center gap-2 rounded-full border border-ink bg-ink px-4 text-[15px] font-semibold text-white shadow-lg hover:bg-ink-soft print:hidden ${state === "failed" ? "" : "max-sm:size-12 max-sm:justify-center max-sm:px-0"} ${raised ? "bottom-36" : "bottom-20"}`}
      >
        <MessageCircleQuestionMark aria-hidden className={`shrink-0 ${state === "failed" ? "size-4" : "size-4 max-sm:size-5"}`} />
        {state === "failed" ? "Couldn’t load. Try again" : <span className="max-sm:sr-only">Ask your brief</span>}
      </button>
    );
  return <AskPanel {...props} book={book} entries={entries} setEntries={setEntries} onClose={close} />;
}
