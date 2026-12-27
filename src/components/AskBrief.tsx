"use client";

import { MessageCircleQuestionMark } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { btnQuiet, btnSecondary, monoLabel, Pill, type Tone } from "@/components/ui";
import type { AskAnswer } from "@/lib/ask-answer";
import { askRequestOf, isSettled, planFor, questionAbout, searchBook, type AskBook, type AskFact, type AskLine, type AskPlan, type TopicResult } from "@/lib/ask";
import { askAi } from "@/lib/api-client";
import { NO_VALUE } from "@/lib/brief-document";
import { plainError } from "@/lib/errors";

export const ASK_LABEL = "Answers only from your client’s messages.";
export const NOT_MENTIONED = "The client hasn’t mentioned this.";
export const SUGGESTED = ["What’s still open?", "What did they say about the deadline?", "What changed since the first message?"];
const MAX_QUESTION = 300;

type Ai = { state: "asking" } | { state: "done"; answer: AskAnswer } | { state: "failed"; why: string };
interface Entry {
  id: number;
  question: string;
  plan: AskPlan;
  ai?: Ai;
}

export interface AskBriefProps {
  /** Made when the panel opens, not with every brief. */
  book: () => AskBook;
  /** Shows a line in the client's message on Review. */
  onOpenLine: (id: string) => void;
  onOpenReview: () => void;
  onAddQuestion: (text: string) => void;
  /** The Undo toast is up: the button moves above it on a phone. */
  raised?: boolean;
}

/** The floating "Ask your brief" button and its panel. It reads the brief; only a button you press can add a question. */
export function AskBrief({ raised = false, book: makeBook, ...props }: AskBriefProps) {
  const [open, setOpen] = useState(false);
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
        onClick={() => setOpen(true)}
        className={`fixed right-4 z-30 inline-flex min-h-11 items-center gap-2 rounded-full border border-ink bg-ink px-4 text-[15px] font-semibold text-white shadow-lg hover:bg-ink-soft sm:bottom-5 print:hidden ${raised ? "bottom-20" : "bottom-4"}`}
      >
        <MessageCircleQuestionMark aria-hidden className="size-4 shrink-0" />
        Ask your brief
      </button>
    );
  return <AskPanel {...props} book={book} entries={entries} setEntries={setEntries} onClose={close} />;
}

export function AskPanel({ book, entries, setEntries, onClose, onOpenLine, onOpenReview, onAddQuestion }: Omit<AskBriefProps, "raised" | "book"> & { book: AskBook; entries: Entry[]; setEntries: (change: (all: Entry[]) => Entry[]) => void; onClose: () => void }) {
  const [text, setText] = useState("");
  const input = useRef<HTMLInputElement | null>(null);
  const last = useRef<HTMLLIElement | null>(null);
  const asking = entries.some((e) => e.ai?.state === "asking");

  useEffect(() => input.current?.focus(), []);
  // A new question goes to the top of the panel, with its answer under it.
  // In braces: newer browsers return a promise here, and React would take it for a cleanup.
  useEffect(() => {
    last.current?.scrollIntoView({ block: "start" });
  }, [entries.length]);

  async function ask(question: string) {
    const q = question.trim();
    if (!q || asking) return;
    setText("");
    const id = (entries.at(-1)?.id ?? 0) + 1;
    const plan = planFor(q);
    setEntries((all) => [...all, { id, question: q, plan, ...(plan === "ai" && { ai: { state: "asking" as const } }) }]);
    if (plan !== "ai") return;
    const set = (ai: Ai) => setEntries((all) => all.map((e) => (e.id === id ? { ...e, ai } : e)));
    try {
      set({ state: "done", answer: await askAi(askRequestOf(book, q)) });
    } catch (e) {
      set({ state: "failed", why: plainError(e) });
    }
  }

  // On a phone the panel covers the page: it steps aside for what it opens.
  const leave = (go: () => void) => {
    go();
    if (window.matchMedia("(max-width: 639px)").matches) onClose();
  };
  const actions: Actions = { openLine: (id) => leave(() => onOpenLine(id)), openReview: () => leave(onOpenReview), addQuestion: onAddQuestion };

  return (
    <section
      data-ask-panel
      aria-label="Ask your brief"
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
      className="fixed inset-x-0 bottom-0 z-50 flex h-[85dvh] flex-col rounded-t-2xl border border-line-strong bg-white shadow-lg sm:inset-x-auto sm:right-5 sm:bottom-5 sm:h-[min(640px,85dvh)] sm:w-[420px] sm:rounded-xl print:hidden"
    >
      <header className="flex items-start justify-between gap-3 border-b border-line px-5 pt-4 pb-3">
        <div>
          <h2 className="text-[17px] font-semibold text-ink">Ask your brief</h2>
          <p className="text-sm text-muted">{ASK_LABEL}</p>
        </div>
        <button type="button" aria-label="Close Ask your brief" className={btnQuiet} onClick={onClose}>
          Close
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4" aria-live="polite">
        {entries.length === 0 ? (
          <div className="flex flex-col items-start gap-2">
            <p className="text-[15px] leading-relaxed text-body">Type a topic, like “payment”, to see every line about it. Or ask a question.</p>
            {SUGGESTED.map((s) => (
              <button key={s} type="button" data-ask-suggested className={`${btnSecondary} text-left`} onClick={() => void ask(s)}>
                {s}
              </button>
            ))}
          </div>
        ) : (
          <ol className="flex flex-col gap-6">
            {entries.map((e, i) => (
              <li key={e.id} ref={i === entries.length - 1 ? last : undefined} data-ask-entry={e.plan} className="flex flex-col gap-2.5">
                <p className="max-w-[85%] self-end rounded-xl bg-selected px-3.5 py-2 text-[15px] text-ink">{e.question}</p>
                <Reply entry={e} book={book} actions={actions} />
              </li>
            ))}
          </ol>
        )}
      </div>
      <form
        className="flex gap-2 border-t border-line px-4 py-3"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(text);
        }}
      >
        <input
          ref={input}
          aria-label="Your question"
          value={text}
          maxLength={MAX_QUESTION}
          onChange={(e) => setText(e.target.value)}
          placeholder="payment, or a question"
          className="min-h-11 min-w-0 flex-1 rounded-full border border-line-strong bg-field px-4 text-base text-ink placeholder:text-muted"
        />
        <button type="submit" className={btnSecondary} disabled={!text.trim() || asking}>
          Ask
        </button>
      </form>
    </section>
  );
}

interface Actions {
  openLine: (id: string) => void;
  openReview: () => void;
  addQuestion: (text: string) => void;
}

/** Said under every answer: who wrote it. */
const By = ({ children }: { children: ReactNode }) => <p className="text-[13px] text-muted">{children}</p>;
const NO_AI = "From your brief, no AI";

function Reply({ entry, book, actions }: { entry: Entry; book: AskBook; actions: Actions }) {
  const found = useMemo(() => searchBook(book, entry.question), [book, entry.question]);
  if (entry.plan === "open") return <OpenNow book={book} actions={actions} />;
  if (entry.plan === "settled") return <SettledNow book={book} />;
  if (entry.plan === "changed") return <ChangedNow book={book} actions={actions} />;
  if (entry.plan === "search") return <Found found={found} actions={actions} />;
  const { ai } = entry;
  if (!ai || ai.state === "asking") return <p className="text-[15px] text-muted">Reading your client’s messages…</p>;
  if (ai.state === "done" && ai.answer.kind === "answer") {
    const byId = new Map(book.lines.map((l) => [l.id, l]));
    const cited = new Set(ai.answer.sentences.flatMap((s) => s.sources));
    // The brief's own status always stands beside the AI's words.
    const keys = new Set(found.facts.map((f) => f.key));
    const facts = book.facts.filter((f) => cited.has(f.id) || keys.has(f.key));
    return (
      <>
        <div data-ask-answer className="flex flex-col gap-2 text-[15px] leading-relaxed text-ink">
          {ai.answer.sentences.map((s, i) => (
            <p key={i}>
              {s.text}{" "}
              {s.sources.map((id) => {
                const line = byId.get(id);
                return line && <Chip key={id} line={line} onOpen={actions.openLine} />;
              })}
            </p>
          ))}
        </div>
        <Waiting lines={book.lines.filter((l) => cited.has(l.id) || found.lines.includes(l))} keys={new Set(facts.map((f) => f.key))} onOpen={actions.openLine} />
        <Facts facts={facts} />
        <By>Worded by AI. Its sources, quotes and numbers were checked by code.</By>
      </>
    );
  }
  const note =
    ai.state === "failed"
      ? `${ai.why.replace(/[.\s]+$/, "")}. No AI answer this time.`
      : ai.answer.kind === "none"
        ? "The client’s messages don’t answer that directly."
        : "The AI’s answer didn’t pass our checks, so it isn’t shown.";
  return (
    <>
      <p data-ask-note className="text-[15px] text-body">
        {note}
        {found.lines.length > 0 && " Here is what they wrote about it:"}
      </p>
      <Found found={found} actions={actions} />
    </>
  );
}

/** Written by code, whatever the AI said: newer answers on this decision you haven't accepted. */
function Waiting({ lines, keys, onOpen }: { lines: AskLine[]; keys: Set<string>; onOpen: (id: string) => void }) {
  const waiting = lines.filter((l) => Object.entries(l.notes).some(([k, note]) => keys.has(k) && note === "waiting for you"));
  if (waiting.length === 0) return null;
  return (
    <p data-ask-waiting className="rounded-xl bg-unclear-bg px-3.5 py-2.5 text-[15px] leading-relaxed text-unclear-fg">
      Newer, waiting for your yes or no:{" "}
      {waiting.map((l) => (
        <span key={l.id}>
          “{l.text}” <Chip line={l} onOpen={onOpen} />
        </span>
      ))}
    </p>
  );
}

function Chip({ line, onOpen }: { line: AskLine; onOpen: (id: string) => void }) {
  return (
    <button
      type="button"
      data-ask-source={line.id}
      aria-label={`Show ${line.source} in the client’s message`}
      title={`“${line.text}”`}
      onClick={() => onOpen(line.id)}
      className="mx-0.5 inline-flex min-h-8 min-w-8 items-center justify-center rounded-full border border-line-strong bg-white px-2 text-xs font-medium text-body hover:bg-field hover:text-ink pointer-fine:min-h-6"
    >
      {line.source}
    </button>
  );
}

const toneOf = (f: AskFact): Tone => (f.status === "Settled" ? "confirmed" : f.status === "Unclear" || f.status === "Later" ? "unclear" : f.status === "Not included" ? "out" : f.status === "Missing" ? "missing" : "added");

function Facts({ facts, title = "In the brief now" }: { facts: AskFact[]; title?: string }) {
  if (facts.length === 0) return null;
  return (
    <div data-ask-facts className="rounded-xl bg-field px-3.5 py-2.5">
      <h3 className={`${monoLabel} text-muted`}>{title}</h3>
      <ul className="mt-1 flex flex-col divide-y divide-line-soft">
        {facts.map((f) => (
          <li key={f.id} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 py-1.5 text-[15px]">
            <span className="min-w-0 flex-1 basis-44 text-body">
              <span className="font-medium text-ink">{f.name}:</span> {f.value ?? NO_VALUE}
            </span>
            <Pill tone={toneOf(f)}>{f.status}</Pill>
            {f.confirmed && <span className="basis-full text-[13px] text-ok-fg">✓ {f.confirmed}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Found({ found, actions }: { found: TopicResult; actions: Actions }) {
  const [added, setAdded] = useState(false);
  return (
    <>
      {found.lines.length === 0 ? (
        <p data-ask-none className="text-[15px] text-ink">
          {NOT_MENTIONED}
        </p>
      ) : (
        <ul data-ask-lines className="flex flex-col gap-2">
          {found.lines.map((l) => (
            <li key={l.id} className="border-l-2 border-line-strong pl-3 text-[15px] leading-relaxed">
              <span className={l.replaced ? "text-muted line-through" : "text-ink"}>“{l.text}”</span> <Chip line={l} onOpen={actions.openLine} />
              <span className="block text-[13px] text-muted">{[l.date && `added ${l.date}`, l.viaLink && "from the sign-off link", found.notes[l.id]].filter(Boolean).join(" · ")}</span>
            </li>
          ))}
        </ul>
      )}
      <Facts facts={found.facts} />
      {found.lines.length === 0 &&
        (found.asked && !added ? (
          <p className="text-[15px] text-body">
            Already on your list: “{found.asked}”{" "}
            <button type="button" className={btnQuiet} onClick={actions.openReview}>
              Open in Review
            </button>
          </p>
        ) : added ? (
          <p role="status" className="text-[15px] text-ok-fg">
            Added to your questions.{" "}
            <button type="button" className={btnQuiet} onClick={actions.openReview}>
              Open in Review
            </button>
          </p>
        ) : (
          <button
            type="button"
            data-ask-add
            className={`${btnSecondary} self-start`}
            onClick={() => {
              actions.addQuestion(questionAbout(found.topic));
              setAdded(true);
            }}
          >
            Add a question about it
          </button>
        ))}
      <By>{NO_AI}</By>
    </>
  );
}

function OpenNow({ book, actions }: { book: AskBook; actions: Actions }) {
  return (
    <>
      {book.open.length === 0 ? (
        <p className="text-[15px] text-ink">Nothing. Every question has an answer.</p>
      ) : (
        <>
          <p className="text-[15px] text-ink">
            {book.open.length} open {book.open.length === 1 ? "question" : "questions"}:
          </p>
          <ul data-ask-openlist className="flex list-disc flex-col gap-1 pl-5 text-[15px] leading-relaxed text-body">
            {book.open.map((q) => (
              <li key={q.text}>{q.text}</li>
            ))}
          </ul>
          <button type="button" className={`${btnSecondary} self-start`} onClick={actions.openReview}>
            Open in Review
          </button>
        </>
      )}
      <By>{NO_AI}</By>
    </>
  );
}

function SettledNow({ book }: { book: AskBook }) {
  const settled = book.facts.filter((f) => isSettled(f.status));
  return (
    <>
      {settled.length === 0 && <p className="text-[15px] text-ink">Nothing is settled yet.</p>}
      <Facts facts={settled} title="Settled so far" />
      <By>{NO_AI}</By>
    </>
  );
}

function ChangedNow({ book, actions }: { book: AskBook; actions: Actions }) {
  const facts = book.facts.filter((f) => book.changed.includes(f.key));
  if (facts.length === 0)
    return (
      <>
        <p className="text-[15px] text-ink">Nothing the client said has been replaced.</p>
        <By>{NO_AI}</By>
      </>
    );
  return (
    <>
      {facts.map((f) => (
        <div key={f.id} className="flex flex-col gap-2">
          <ul data-ask-lines className="flex flex-col gap-2">
            {book.lines
              .filter((l) => l.about.includes(f.key))
              .map((l) => (
                <li key={l.id} className="border-l-2 border-line-strong pl-3 text-[15px] leading-relaxed">
                  <span className={l.replaced ? "text-muted line-through" : "text-ink"}>“{l.text}”</span> <Chip line={l} onOpen={actions.openLine} />
                  <span className="block text-[13px] text-muted">{[l.date && `added ${l.date}`, l.notes[f.key]].filter(Boolean).join(" · ")}</span>
                </li>
              ))}
          </ul>
          <Facts facts={[f]} />
        </div>
      ))}
      <By>{NO_AI}</By>
    </>
  );
}
