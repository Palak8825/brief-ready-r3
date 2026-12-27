"use client";

import { MessageCircleQuestionMark } from "@/components/icons";
import { useMemo, useRef, useState } from "react";
import { askPart } from "@/components/app-parts";
import type { Entry } from "@/components/AskPanel";
import type { AskBook } from "@/lib/ask";

export interface AskBriefProps {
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

/** The floating "Ask your brief" button and its panel. It reads the brief; only a button you press can add a question. */
export function AskBrief({ raised = false, book: makeBook, ...props }: AskBriefProps) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [entries, setEntries] = useState<Entry[]>([]);
  const book = useMemo(() => (open ? makeBook() : null), [open, makeBook]);
  const button = useRef<HTMLButtonElement | null>(null);
  const close = () => {
    setOpen(false);
    requestAnimationFrame(() => button.current?.focus());
  };
  if (!book)
    return (
      <button
        ref={button}
        type="button"
        data-ask-open
        onClick={() => {
          const show = () => (setFailed(false), setOpen(true));
          if (askPart.ready()) show();
          else askPart.load().then(show, () => setFailed(true));
        }}
        className={`fixed right-4 z-30 inline-flex min-h-11 items-center gap-2 rounded-full border border-ink bg-ink px-4 text-[15px] font-semibold text-white shadow-lg hover:bg-ink-soft lg:bottom-5 print:hidden ${raised ? "bottom-36" : "bottom-20"}`}
      >
        <MessageCircleQuestionMark aria-hidden className="size-4 shrink-0" />
        {failed ? "Couldn’t load. Try again" : "Ask your brief"}
      </button>
    );
  return <AskPanel {...props} book={book} entries={entries} setEntries={setEntries} onClose={close} />;
}
