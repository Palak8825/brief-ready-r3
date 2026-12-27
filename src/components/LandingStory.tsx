"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ClientMessage } from "@/components/ClientMessage";
import { btnSecondary, monoLabel, pageTitle, Pill } from "@/components/ui";
import { SAMPLE_FRAGMENT } from "@/lib/confirmation";
import { exampleStory, type ExampleStory } from "@/lib/example-story";

let played: ExampleStory | null | undefined;
/** The bakery example played through, from the committed fixture (no model call). Computed once, when first shown, so it doesn't hold up the page opening. */
export function bakeryStory(): ExampleStory | null {
  if (played === undefined) played = exampleStory();
  return played;
}

const REDUCED = "(prefers-reduced-motion: reduce)";
/** Whether the walkthrough may play by itself: never on the server, without JS or with reduced motion. */
function useMotion(): boolean {
  return useSyncExternalStore(
    (changed) => {
      const media = window.matchMedia(REDUCED);
      media.addEventListener("change", changed);
      return () => media.removeEventListener("change", changed);
    },
    () => !window.matchMedia(REDUCED).matches,
    () => false,
  );
}

const STEPS: { title: string; body: string; state: string }[] = [
  { title: "Paste or upload", body: "A message, chat screenshots or a voice note, in English or Hinglish.", state: "Just pasted" },
  { title: "Review what’s confirmed", body: "Every item quotes the client. What they never mentioned is listed too.", state: "Checked" },
  { title: "Send the questions", body: "Only what’s still open, as one message you copy.", state: "Questions ready" },
  { title: "Client confirms via link", body: "They tick each item or ask for a change. You accept or reject.", state: "Client replied" },
];

/**
 * "From chat to agreement": the example run in four steps, playing by itself
 * while it is on screen (globals.css, .walk-progress: its end moves to the next
 * step). Without JS or with reduced motion everything is shown at once. Every
 * number and quote comes from bakeryStory().
 */
export function Walkthrough({ story = bakeryStory() }: { story?: ExampleStory | null }) {
  const motion = useMotion();
  const [picked, setPicked] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [onScreen, setOnScreen] = useState(false);
  const section = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = section.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((entries) => setOnScreen(entries.at(-1)!.isIntersecting), { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  if (!story) return null;
  // null: every step shown at once.
  const step = picked ?? (motion ? 0 : null);
  const reached = (n: number) => step === null || step >= n;
  /** Not reached yet: what comes, in plain grey, so the card is never a big empty box. */
  const ahead = (n: number) => (reached(n) ? {} : { "aria-hidden": true as const });
  const { analysis, counts, missing, questions, confirmation } = story;
  // Grey by colour, never by opacity, and no fading: all text stays readable (4.5:1) in every frame.
  const soon = "select-none [&_*]:bg-transparent! [&_*]:text-muted!";
  const recolour = "[&_*]:transition-colors [&_*]:duration-300";
  // Later steps share one place in the card, so it keeps its height while it plays.
  const panel = (n: number) => (step === null ? "" : `[grid-area:1/1] ${step === n ? recolour : step < n && n === 2 ? `${recolour} ${soon}` : "invisible"}`);

  return (
    <section ref={section} id="how-it-works" aria-labelledby="how-heading" data-walkthrough data-step={step === null ? "all" : step + 1} className="mx-auto w-full max-w-[1320px] scroll-mt-6 px-5 pt-20 pb-24">
      <div className="text-center">
        <h2 id="how-heading" className={`${pageTitle} text-[40px] leading-[1.08] sm:text-[58px]`}>
          From chat to agreement.
        </h2>
        <p className="mt-2 text-[17px] text-muted">One bakery owner’s message, sped up from paste to agreement.</p>
      </div>

      <div className="mt-9 grid items-start gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,0.53fr)_minmax(0,1fr)]">
        <div>
          <ol data-walkthrough-steps>
            {STEPS.map(({ title, body }, i) => {
              const active = step === null || step === i;
              return (
                <li key={title} className={`border-t ${step === i ? "border-ink" : "border-line"}`}>
                  <button
                    type="button"
                    aria-current={step === i ? "step" : undefined}
                    className={`block w-full py-4 text-left ${active ? "" : "text-muted hover:text-ink"}`}
                    onClick={() => {
                      setPicked(i);
                      setPaused(true);
                    }}
                  >
                    <span className="block text-[13px] font-medium text-muted">0{i + 1}</span>
                    <span className="mt-0.5 block text-[21px] leading-snug font-semibold tracking-[-0.01em]">{title}</span>
                    {active && <span className="mt-1.5 block min-h-[3.25em] text-[15px] leading-relaxed text-body">{body}</span>}
                  </button>
                  {motion && step === i && (
                    <span aria-hidden className="mb-4 block h-0.5 overflow-hidden bg-line">
                      <span
                        key={i}
                        className="walk-progress block h-full bg-ink"
                        style={{ animationPlayState: paused || !onScreen ? "paused" : "running" }}
                        onAnimationEnd={() => setPicked((i + 1) % STEPS.length)}
                      />
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            {motion && (
              <button type="button" data-walkthrough-toggle className={`${btnSecondary} text-sm`} onClick={() => setPaused(!paused)}>
                {paused ? "Play" : "Pause"}
              </button>
            )}
            <a href={`/confirm#${SAMPLE_FRAGMENT}`} data-client-sample className="inline-flex min-h-11 items-center text-sm font-medium text-ink underline underline-offset-4 pointer-fine:min-h-9">
              See what your client sees <span aria-hidden className="ml-1">→</span>
            </a>
          </div>
        </div>

        <figure data-brief-preview className="min-w-0 rounded-xl border border-line bg-white p-5 shadow-lg sm:p-8">
          <figcaption className="flex flex-wrap justify-between gap-x-4 gap-y-1">
            <span className={`${monoLabel} text-muted`}>Client’s message · WhatsApp</span>
            <span className="text-[13px] text-muted">{STEPS[step ?? STEPS.length - 1].state}</span>
          </figcaption>
          {/* The Review tab's own message and colours, static: plain until step 2. */}
          <div className={`mt-2 sm:text-[17px] [&_mark]:transition-colors [&_mark]:duration-500 ${reached(1) ? "" : "[&_mark]:bg-transparent [&_mark]:text-ink [&_mark]:no-underline"}`}>
            <ClientMessage sentences={analysis.sentences} items={analysis.items} collapsible={false} />
          </div>
          <div {...ahead(1)} className={`mt-4 ${recolour} ${reached(1) ? "" : soon}`}>
            <ul aria-label="Example result" className="flex flex-wrap gap-2">
              <li><Pill tone="confirmed">{counts.confirmed} Confirmed</Pill></li>
              <li><Pill tone="unclear">{counts.unclear} Unclear</Pill></li>
              <li><Pill tone="missing">{counts.missing} Missing</Pill></li>
              <li><Pill tone="out">{counts.out} Out of scope</Pill></li>
            </ul>
            <p className="mt-2.5 text-[13px] text-muted">Never mentioned: {missing.join(" · ")}</p>
          </div>
          <div className={`mt-5 grid gap-5 border-t pt-4 transition-colors duration-300 border-line`}>
            <div data-panel="questions" {...ahead(2)} className={panel(2)}>
              <p className="text-[15px] font-semibold text-ink">
                {questions.ticked} questions, one message{" "}
                <span className="font-normal text-muted">· {questions.drafted} drafted, you pick</span>
              </p>
              <ol className="mt-2 flex list-decimal flex-col gap-1.5 pl-5 text-[15px] leading-relaxed text-body marker:text-muted">
                {questions.texts.map((q) => (
                  <li key={q}>{q}</li>
                ))}
              </ol>
            </div>
            <div data-panel="confirmation" className={panel(3)}>
              <p className="text-[15px] font-semibold text-ink">Client’s confirmation · via link</p>
              <ul className="mt-2 flex flex-col gap-1.5 text-[15px] leading-relaxed text-body">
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
            </div>
          </div>
        </figure>
      </div>
    </section>
  );
}

/** Google's terms for the unpaid Gemini API: content may improve Google's products; reviewers may read it. */
export const GEMINI_TERMS = "https://ai.google.dev/gemini-api/terms";

/** Facts from the code: briefs.ts (localStorage), the API routes (server-side key), result-cache.ts (memory only). */
export const PRIVACY: { title: string; body: ReactNode }[] = [
  {
    title: "In your browser",
    body: "Briefs are saved in this browser’s local storage only. Delete any of them from My briefs. A sign-off link carries the brief inside itself, so anyone with the link can read it.",
  },
  {
    title: "On our server",
    body: "We store only a client’s reply to a sign-off link, with the name they typed and when they first opened it, for up to 7 days, so you can see it. If you turn a link off, we keep only a note of that, for as long. Never the brief, chats, audio or screenshots. To skip repeat AI calls, results stay in memory for up to 24 hours, then are dropped.",
  },
  {
    title: "AI providers",
    body: (
      <>
        Phone numbers and emails in the text are hidden in your browser first; inside a screenshot or voice note they are not. Text and screenshots go to Google Gemini, only to analyse them. Voice notes go to Sarvam AI to be written out, or to Gemini if
        Sarvam can’t take them. On Gemini’s free tier,{" "}
        <a href={GEMINI_TERMS} target="_blank" rel="noopener noreferrer" className="underline decoration-line-strong underline-offset-2 hover:text-ink">
          Google may use it to improve its products and people may review it
        </a>
        , so avoid pasting confidential or personal details.
      </>
    ),
  },
];

export function PrivacySection() {
  return (
    <section id="privacy" aria-labelledby="privacy-heading" className="scroll-mt-0 bg-white">
      <div className="mx-auto grid w-full max-w-[1140px] gap-x-16 gap-y-8 px-5 py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:py-24">
        <div>
          <h2 id="privacy-heading" className={`${pageTitle} text-[40px] leading-[1.08] sm:text-[58px]`}>
            Your client’s words stay yours.
          </h2>
          <p className="mt-4 text-[17px] leading-relaxed text-muted">
            No account, and your briefs never sit on our server. Here is exactly where your text goes, and for how long.
          </p>
        </div>
        <dl className="divide-y divide-line border-y border-line">
          {PRIVACY.map(({ title, body }) => (
            <div key={title} className="grid gap-x-6 gap-y-1 py-5 sm:grid-cols-[120px_minmax(0,1fr)]">
              <dt className="text-[13px] leading-[26px] font-medium text-muted">{title}</dt>
              <dd className="text-[16px] leading-[26px] text-body">{body}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

/**
 * Checked against the app's behaviour. No numbers: anything countable lives in
 * the example data, not here (a test keeps digits out).
 */
export const FAQ: [string, string][] = [
  ["What can I paste?", "An email, a chat or call notes. You can also add a voice note, chat screenshots, or WhatsApp’s own chat export. English and Hinglish both work."],
  [
    "How do I know a requirement wasn’t made up?",
    "Every evidence-backed item quotes the client’s exact words, and code checks that quote is really in the message. No match, no “Confirmed”.",
  ],
  [
    "What counts as unclear?",
    "Wanted but not defined, like “something modern” or “ASAP”, or said loosely, like “maybe a blog later”. Undefined ones get a question to settle them; things put off for later are listed as Later.",
  ],
  ["Will it change my brief on its own?", "No. A client reply only proposes changes. You accept or reject each one, and can undo."],
  ["Can I send the questions straight to my client?", "Yes. Tick the ones you want, then copy them as one ready-to-send message or open them in your own email app."],
  [
    "What happens when the client replies?",
    "Paste the reply. Each answer is matched to the item it settles; lines that answer nothing are set aside. If it changes a decision, you see before and after and choose.",
  ],
  ["Does it mix up my lines with the client’s?", "No. In a two-sided chat, your own lines are context only, never evidence."],
  ["Do I need an account?", "No. Briefs are saved in this browser only. My briefs can export them all to a file, import that file on another device, or delete everything."],
  [
    "How does my client confirm the brief?",
    "Share for confirmation makes a link. Your client sees each item beside their own words, marks it correct or to be changed, and sends one reply back; no account needed. The reply appears in your Client reply tab by itself, and you accept or reject each change. The brief travels inside the link and is never stored on our server, but anyone with the link can read it. We store only the client’s reply, for up to seven days, so you can see it.",
  ],
  [
    "Can I use voice notes and screenshots?",
    "Yes. Add a Hinglish or English voice note and a few chat screenshots. BriefReady writes out the voice note (Sarvam AI, or Gemini if Sarvam can’t take it), merges overlapping screenshots and lists everything in order. You fix any word before analysis, and every item shows where it came from: the voice note, or the screenshot and line. The audio is not stored.",
  ],
  ["What can I export?", "Copy, PDF or Markdown."],
  ["Does it work for apps or design jobs?", "Websites, mobile apps and logos. Each has its own checklist of decisions, picked from the client’s own words and shown with the line it came from. You can switch the checklist in one click if it guessed wrong. For a bakery, salon or clinic website it also suggests decisions clients often forget, marked as suggestions, never as the client’s words."],
];

export function Faq() {
  return (
    <section id="faq" aria-labelledby="faq-heading" className="mx-auto w-full max-w-[800px] scroll-mt-0 px-5 py-20 lg:py-24">
      <h2 id="faq-heading" className={`${pageTitle} text-center text-[40px] leading-[1.08] sm:text-[58px]`}>
        Questions people ask first.
      </h2>
      <div className="mt-9 divide-y divide-line border-y border-line">
        {FAQ.map(([q, a]) => (
          <details key={q} className="group">
            <summary className="flex min-h-[66px] cursor-pointer list-none items-center justify-between gap-4 py-3 text-[17px] font-medium text-ink [&::-webkit-details-marker]:hidden">
              {q}
              <span aria-hidden className="shrink-0 text-xl leading-none text-muted group-open:hidden">
                +
              </span>
              <span aria-hidden className="hidden shrink-0 text-xl leading-none text-muted group-open:inline">
                −
              </span>
            </summary>
            <p className="pr-10 pb-6 text-[15px] leading-relaxed text-body">{a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
