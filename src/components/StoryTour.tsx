"use client";

import { useEffect, useReducer, useRef, type ReactNode } from "react";
import { bakeryStory, useMotion } from "@/components/LandingStory";
import { btnPrimary, btnSecondary, monoLabel, pageTitle, Pill } from "@/components/ui";
import type { ExampleStory } from "@/lib/example-story";
import { DEMO_CHANGE } from "@/lib/judge-demo";
import { PROJECT_TYPE_NAMES, typeOf } from "@/lib/project-type";
import { playStory, startStory, STORY_STEP_MS, type StoryPlay } from "@/lib/story-play";

/**
 * "The whole story": the bakery example from message to agreement in six
 * steps of ten seconds. It plays by itself until the viewer takes over (lib/
 * story-play.ts); with reduced motion, by click only. No live AI and nothing saved: every number and quote
 * is read from the committed example, so it can't fail and can't drift.
 */
export function storySteps(story: ExampleStory): { title: string; body: string; scene: ReactNode }[] {
  const { analysis, counts, questions, confirmation } = story;
  const settled = analysis.items.filter((i) => i.status === "Confirmed" || i.status === "OutOfScope").slice(0, 3);
  const correct = confirmation.filter((c) => c.note === null).length;
  const changed = confirmation.filter((c) => c.note !== null);
  const before = analysis.items.find((i) => i.decision === "payment" && i.status === "Confirmed") ?? analysis.items.find((i) => i.decision === "payment");
  const list = "flex flex-col gap-1.5 text-[15px] leading-relaxed text-body";
  return [
    {
      title: "A client sends one messy message",
      body: "It could be a WhatsApp chat, screenshots or a voice note, in English or Hinglish. This one is a bakery’s.",
      scene: <p className="text-[15px] leading-relaxed whitespace-pre-line text-ink">{analysis.sentences.map((s) => s.text).join(" ")}</p>,
    },
    {
      title: "Every point, beside their exact words",
      body: "The AI proposes. Code checks each quote is really in the message and decides what counts as settled.",
      scene: (
        <>
          <div className="flex flex-wrap gap-2">
            <Pill tone="confirmed">{counts.confirmed} Confirmed</Pill>
            <Pill tone="unclear">{counts.unclear} Unclear</Pill>
            {counts.later > 0 && <Pill tone="later">{counts.later} Later</Pill>}
            <Pill tone="missing">{counts.missing} Missing</Pill>
            <Pill tone="out">{counts.out} Out of scope</Pill>
          </div>
          <ul className={`${list} mt-3`}>
            {settled.map((i) => (
              <li key={i.id}>
                <span className="font-medium text-ink">{i.label}</span> <span className="text-muted">“{i.quote}”</span>
              </li>
            ))}
          </ul>
        </>
      ),
    },
    {
      title: "You ask only what’s still open",
      body: `BriefReady picked the ${PROJECT_TYPE_NAMES[typeOf(analysis)].toLowerCase()} checklist. Some things are vague and some were never mentioned. Here are the first questions, written for you as one message.`,
      scene: (
        <ol className={`${list} list-decimal pl-5 marker:text-muted`}>
          {questions.texts.slice(0, 4).map((q) => (
            <li key={q}>{q}</li>
          ))}
        </ol>
      ),
    },
    {
      title: "The client confirms on their phone",
      body: `You send one link. The client opens it, marks ${correct} points correct, changes ${changed.map((c) => c.label.toLowerCase()).join(" and ")} and types their name. No account.`,
      scene: (
        <ul className={list}>
          {confirmation.map((c) => (
            <li key={c.label} className="flex gap-2">
              <span aria-hidden className={c.note === null ? "text-ok-dot" : "text-unclear-dot"}>{c.note === null ? "✓" : "✎"}</span>
              <span>
                <span className="sr-only">{c.note === null ? "Correct: " : "Change: "}</span>
                {c.label}
                {c.out && <span className="text-muted"> · out of scope</span>}
                {c.note !== null && <>: “{c.note}”</>}
              </span>
            </li>
          ))}
        </ul>
      ),
    },
    {
      title: "A change waits for you",
      body: "Their reply arrives by itself, but it never edits the brief. You see before and after, then accept or reject.",
      scene: (
        <dl className="grid gap-3 text-[15px] sm:grid-cols-2">
          <div className="rounded-lg border border-line p-3">
            <dt className={`${monoLabel} text-muted`}>{DEMO_CHANGE.label} · before</dt>
            <dd className="mt-1 text-body">“{before?.quote}”</dd>
          </div>
          <div className="rounded-lg border border-unclear-line bg-unclear-bg p-3">
            <dt className={`${monoLabel} text-unclear-fg`}>Client’s change</dt>
            <dd className="mt-1 text-ink">“{DEMO_CHANGE.note}”</dd>
          </div>
        </dl>
      ),
    },
    {
      title: "One brief you both agreed to",
      body: "The brief keeps a dated record of who confirmed what, and how each decision was reached. Copy it, print it or save it as a PDF.",
      scene: (
        <>
          <p className="rounded-lg bg-ok-bg px-4 py-3 text-[15px] leading-relaxed text-ok-fg">
            <span aria-hidden>✓ </span>
            Confirmed by the client · {correct} of {confirmation.length} points agreed, {changed.length} changed
          </p>
          <p className="mt-3 text-[15px] leading-relaxed text-body">After this, anything new they ask for is checked against this agreement, as a change request with its own fee and days.</p>
        </>
      ),
    },
  ];
}

/** The card itself, for one step. */
interface StoryCardProps {
  story: ExampleStory;
  step: number;
  onStep: (step: number) => void;
  onLeave: () => void;
  onExample?: () => void;
  /** Left out: by click only. */
  play?: { mode: StoryPlay["mode"]; onToggle: () => void; onTimeUp: () => void };
}

export function StoryCard({ story, step, onStep, onLeave, onExample, play }: StoryCardProps) {
  const steps = storySteps(story);
  const { title, body, scene } = steps[step];
  const last = step === steps.length - 1;
  const filling = !!play && play.mode !== "stopped";
  return (
    <div data-story-step={step + 1} className="flex flex-col p-6 sm:p-8">
      <p className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className={`${monoLabel} text-muted`}>
          The whole story · Step {step + 1} of {steps.length}
        </span>
        <span className="text-[13px] text-muted">Example · no live AI</span>
      </p>
      <div aria-live="polite">
        <h2 id="story-title" className={`${pageTitle} mt-3 text-[32px] leading-[1.1] sm:text-[38px]`}>
          {title}
        </h2>
        <p className="mt-2 text-[16px] leading-relaxed text-body sm:min-h-[3.25em]">{body}</p>
        <div data-story-scene className="mt-4 rounded-xl border border-line bg-field p-4">{scene}</div>
      </div>
      <div aria-hidden className="mt-5 flex gap-1.5">
        {steps.map((s, i) => (
          <span key={s.title} className={`h-1 flex-1 overflow-hidden rounded-full ${i < step || (i === step && !filling) ? "bg-ink" : "bg-line-strong"}`}>
            {i === step && filling && (
              <span data-story-bar className="walk-progress block h-full bg-ink" style={{ animationDuration: `${STORY_STEP_MS}ms`, animationPlayState: play!.mode === "playing" ? "running" : "paused" }} onAnimationEnd={play!.onTimeUp} />
            )}
          </span>
        ))}
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <button type="button" className={btnSecondary} disabled={step === 0} onClick={() => onStep(step - 1)}>
          Back
        </button>
        {!last && (
          <button type="button" autoFocus data-story-next className={btnPrimary} onClick={() => onStep(step + 1)}>
            Next
          </button>
        )}
        {!last && play && (
          <button type="button" data-story-toggle className={btnSecondary} onClick={play.onToggle}>
            {play.mode === "playing" ? "Pause" : "Play"}
          </button>
        )}
        {last && onExample && (
          <button type="button" autoFocus data-story-example className={btnPrimary} onClick={onExample}>
            Open this example
          </button>
        )}
        <button type="button" className="ml-auto inline-flex min-h-11 items-center px-2 text-[15px] text-muted underline underline-offset-4 hover:text-ink" onClick={onLeave}>
          {last ? "Close" : "Leave"}
        </button>
      </div>
    </div>
  );
}

const onToggle = (target: EventTarget) => target instanceof Element && target.closest("[data-story-toggle]") !== null;

/** Opens over the page. The browser's own dialog: Escape leaves, focus stays inside and comes back. */
export function StoryTour({ onClose, onExample, story = bakeryStory() }: { onClose: () => void; onExample?: () => void; story?: ExampleStory | null }) {
  const dialog = useRef<HTMLDialogElement | null>(null);
  const canPlay = useMotion();
  const [state, send] = useReducer(playStory, canPlay, startStory);
  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
  }, []);
  if (!story) return null;
  return (
    <dialog
      ref={dialog}
      data-story-tour
      aria-labelledby="story-title"
      className="m-auto max-h-[calc(100dvh-24px)] w-[min(640px,calc(100vw-24px))] overflow-y-auto rounded-xl bg-white text-left text-ink shadow-lg backdrop:bg-ink/35"
      onClose={onClose}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") return send({ type: "goTo", step: state.step + 1 });
        if (e.key === "ArrowLeft") return send({ type: "goTo", step: state.step - 1 });
        // Enter or Space on Pause is Pause.
        if (!onToggle(e.target)) send({ type: "takeOver" });
      }}
      onClick={(e) => {
        if (!onToggle(e.target)) send({ type: "takeOver" });
      }}
    >
      <StoryCard
        story={story}
        step={state.step}
        onStep={(step) => send({ type: "goTo", step })}
        play={canPlay ? { mode: state.mode, onToggle: () => send({ type: "toggle" }), onTimeUp: () => send({ type: "timeUp" }) } : undefined}
        onLeave={() => dialog.current?.close()} onExample={onExample} />
    </dialog>
  );
}
