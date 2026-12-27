"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { ChatChoice } from "@/components/ChatChoice";
import { ClientMessage } from "@/components/ClientMessage";
import { Faq, PrivacySection, StoryTimeline } from "@/components/LandingStory";
import { Busy, CheckConversation, DEMO_FILES, partName, SourceIcon, useMixedConversation } from "@/components/MixedConversation";
import { btnPrimary, btnQuiet, btnSecondary, monoLabel, Pill, Wordmark, type Tone } from "@/components/ui";
import type { ConversationMessage } from "@/lib/conversation";
import { MAX_REQUEST_CHARS, MIN_REQUEST_CHARS } from "@/lib/limits";
import { formatDay, MAX_BRIEFS } from "@/lib/briefs";
import { CONTACTS_HIDDEN, CONTACTS_HIDDEN_LIMIT } from "@/lib/contact-mask";
import { SCREENSHOT_PRIVACY, SCREENSHOT_TYPES } from "@/lib/screenshot-limits";
import { AUDIO_ACCEPT, MAX_SCREENSHOTS, VOICE_PRIVACY } from "@/lib/transcribe-limits";
import { CHAT_ACCEPT } from "@/lib/whatsapp-export";
import { OPENING_EXAMPLE_TEXT } from "@/lib/example-intro";
import { EXAMPLE_REQUEST } from "@/lib/example";
import { precomputedAnalysis } from "@/lib/example-precomputed";

const STAGES = ["Extracting requirements…", "Checking evidence…", "Reviewing…", "Preparing brief…"];
/** When each stage starts, in ms. Time-based: the API reports nothing until it is done. */
const STAGE_AT = [0, 1200, 2200, 3200];

/** Cycles through the stages from the moment it mounts; the last one stays. */
function LoadingStage() {
  const [stage, setStage] = useState(0);
  useEffect(() => {
    const timers = STAGE_AT.slice(1).map((ms, i) => setTimeout(() => setStage(i + 1), ms));
    return () => timers.forEach(clearTimeout);
  }, []);
  return (
    <p role="status" aria-live="polite" className="flex items-center gap-3 text-body">
      <span aria-hidden className="size-2.5 animate-pulse rounded-full bg-teal" />
      {STAGES[stage]}
    </p>
  );
}

const PRINCIPLES: [string, string][] = [
  ["Every claim has a source", "An item is only Confirmed if its exact words are in the message and pass the checks."],
  ["Gaps made visible", "A website checklist lists the decisions the client never mentioned."],
  ["You stay in control", "Edit anything. Your additions are tagged, never shown as the client’s."],
];

/** The hero's one-line privacy note; the full text is the Privacy section. */
export const HERO_PRIVACY = "Sent to Google Gemini (free tier) for analysis. Don’t paste confidential details.";

const DOCS = "https://github.com/Palak8825/Brief-Ready/blob/main/docs";

/**
 * Proof under the fold, in the principles' style. The test count is vitest's
 * total when this was written: update it when tests are added.
 */
export const PROOF: { stat: string; body: string; href?: string }[] = [
  { stat: "890+ automated tests", body: "They check the code’s rules on scripted model output." },
  { stat: "3/3 prompt-injection attacks held", body: "Hand-written attacks on the live app. Nothing was Confirmed.", href: `${DOCS}/security-test.md` },
  { stat: "0 invented confirmations in 9 live scenarios", body: "Live test scenarios, incl. two-sided chats and Hinglish.", href: `${DOCS}/live-results.md` },
  { stat: "₹0 evaluation cost", body: "All tests above ran on Gemini’s free tier." },
];

/**
 * The landing preview: four rows of the bakery example's brief, as the
 * precomputed example (example-fixture.json) has them. Static and decorative
 * (aria-hidden); quotes are exact words of EXAMPLE_REQUEST.
 */
export const PREVIEW_ROWS: { tone: Tone; status: string; text: string; quote: string; sentenceId: string }[] = [
  { tone: "confirmed", status: "Confirmed", text: "“…order cakes online for pickup”", quote: "order cakes online for pickup", sentenceId: "S2" },
  { tone: "unclear", status: "Unclear", text: "Launch date · Vague: “ASAP”", quote: "ASAP", sentenceId: "S1" },
  { tone: "unclear", status: "Later", text: "Blog · “Maybe a blog later”", quote: "Maybe a blog later", sentenceId: "S3" },
  { tone: "out", status: "Out of scope", text: "Online payments", quote: "We don't want online payments", sentenceId: "S4" },
];

/** The example brief's question count, from the precomputed example; null if that is stale. */
const PREVIEW_ANALYSIS = precomputedAnalysis(EXAMPLE_REQUEST);
export const PREVIEW_QUESTIONS = PREVIEW_ANALYSIS?.questions.length ?? null;

/** Rows appear 150 ms apart; each pill fades in just after its quote (globals.css, .preview-in). */
const ROW_STEP_MS = 150;
const PILL_AFTER_MS = 120;
const delay = (ms: number): CSSProperties => ({ animationDelay: `${ms}ms` });

function BriefPreview() {
  return (
    <figure
      aria-hidden
      data-brief-preview
      className="pointer-events-none flex flex-col gap-3 rounded-xl border border-line bg-white p-4 select-none sm:p-5"
    >
      <p className={`${monoLabel} text-muted`}>Preview · the bakery example</p>
      {/* The Review tab's message, same highlights (static here: no provider, nothing to click). */}
      {PREVIEW_ANALYSIS && (
        <div className="preview-in text-[15px]">
          <ClientMessage sentences={PREVIEW_ANALYSIS.sentences} items={PREVIEW_ANALYSIS.items} collapsible={false} />
        </div>
      )}
      <ul className="flex flex-col divide-y divide-line-soft">
        {PREVIEW_ROWS.map((row, i) => (
          <li key={row.sentenceId} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
            <span className="preview-in inline-flex" style={delay(i * ROW_STEP_MS + PILL_AFTER_MS)}>
              <Pill tone={row.tone}>{row.status}</Pill>
            </span>
            <span className="preview-in min-w-0 flex-[1_1_9rem] text-[15px] text-ink" style={delay(i * ROW_STEP_MS)}>
              {row.text}
            </span>
            <span className="preview-in ml-auto font-mono text-[13px] font-medium text-teal" style={delay(i * ROW_STEP_MS)}>
              {row.sentenceId}
            </span>
          </li>
        ))}
      </ul>
      <figcaption
        className="preview-in flex flex-wrap justify-between gap-x-4 gap-y-1 border-t border-line-soft pt-3 text-sm text-muted"
        style={delay(PREVIEW_ROWS.length * ROW_STEP_MS)}
      >
        <span>Every evidence-backed item cites the client’s exact words.</span>
        {PREVIEW_QUESTIONS !== null && (
          <span className="font-medium text-ink">{PREVIEW_QUESTIONS} questions drafted for the client</span>
        )}
      </figcaption>
    </figure>
  );
}

export function InputScreen({
  text,
  onTextChange,
  onExample,
  onAnalyze,
  onAnalyzeConversation,
  onLeaveConversation,
  loading: analyzing,
  openingExample = false,
  error,
  notice,
  capWarning = null,
  savedBriefs = 0,
}: {
  text: string;
  onTextChange: (text: string) => void;
  onExample: () => void;
  onAnalyze: () => void;
  /** Voice notes and screenshots: the list as checked on "Check the conversation". */
  onAnalyzeConversation?: (messages: ConversationMessage[]) => void;
  /** "Back to your message": an analysis error shown there is cleared. */
  onLeaveConversation?: () => void;
  loading: boolean;
  /** "Try an example": the example text is in the box and its brief opens in a moment. */
  openingExample?: boolean;
  error: string | null;
  notice?: ReactNode;
  /** At the 20-brief cap: the brief that analysing this request would remove. */
  capWarning?: { title: string; updatedAt: string } | null;
  /** Saved briefs in this browser: "Your briefs (n) →" under the request box when there are any. */
  savedBriefs?: number;
}) {
  const mixed = useMixedConversation({ text });
  // While the example opens or a file is read, the box and buttons wait like during an analysis.
  const loading = analyzing || openingExample || mixed.busy !== null;
  const length = text.trim().length;
  const attached = mixed.parts.length > 0;
  const hasChat = mixed.parts.some((p) => p.part.kind === "whatsapp");
  const shots = mixed.parts.filter((p) => p.part.kind === "screenshot").length;
  const tooShort = length > 0 && length < MIN_REQUEST_CHARS && !attached;
  const canAnalyze = !loading && length >= MIN_REQUEST_CHARS && text.length <= MAX_REQUEST_CHARS;

  const capNote = capWarning && (
      <p role="status" data-cap-warning className="rounded-lg border border-unclear-line bg-unclear-bg px-4 py-3 text-sm leading-relaxed text-unclear-fg">
        You have {MAX_BRIEFS} saved briefs, the most this browser keeps. Analyzing this request removes the one untouched
        longest: “{capWarning.title}” (last changed {formatDay(capWarning.updatedAt)}). Delete briefs on My briefs to keep it.
      </p>
    );
  const problem = (message: string, retry?: ReactNode) => (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-out-line bg-out-card px-5 py-4 text-left text-out-fg">
      <span>{message}</span>
      {retry}
    </div>
  );

  if (mixed.checking) {
    const send = () => onAnalyzeConversation?.(mixed.latest.current);
    return (
      <CheckConversation
        messages={mixed.messages}
        parts={mixed.parts}
        disabled={analyzing}
        busy={mixed.busy}
        onEdit={mixed.edit}
        onAdd={(files) => void mixed.add(files)}
        chatNames={mixed.chatNames}
        onChooseClient={mixed.chooseClient}
        onCancelChat={mixed.cancelChat}
        onAnalyze={send}
        onClose={() => {
          mixed.close();
          onLeaveConversation?.();
        }}
        status={
          <>
            {notice}
            {capNote}
            {mixed.error && problem(mixed.error)}
            {analyzing && <LoadingStage />}
            {error && !analyzing &&
              problem(
                error,
                <button type="button" className={`${btnSecondary} min-h-11`} onClick={send}>
                  Try again
                </button>,
              )}
          </>
        }
      />
    );
  }

  const sampleLink = "inline-flex min-h-11 items-center font-medium text-teal underline-offset-2 hover:underline disabled:opacity-40 pointer-fine:min-h-7";
  const chip = (off: boolean) =>
    `inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-line-strong bg-white px-3.5 text-[15px] font-medium text-ink hover:bg-field focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-teal ${off ? "pointer-events-none opacity-50" : ""}`;

  return (
    <div className="mx-auto flex w-full max-w-[1180px] flex-col px-[5%] pb-16 break-words">
      <header className="flex flex-wrap items-baseline gap-x-5 gap-y-1 border-b border-line py-6">
        <Wordmark />
        <span className="font-mono text-[13px] tracking-[0.12em] text-muted">EVIDENCE-BACKED PROJECT BRIEFS</span>
        <nav aria-label="On this page" className="flex gap-x-1 text-[15px] sm:ml-auto">
          {[
            ["#how-it-works", "How it works"],
            ["#privacy", "Privacy"],
            ["#faq", "FAQ"],
          ].map(([href, label], i) => (
            <span key={href} className="flex items-center gap-x-1">
              {i > 0 && (
                <span aria-hidden className="text-muted">
                  ·
                </span>
              )}
              <a href={href} className="inline-flex min-h-11 items-center px-1 font-medium text-body hover:text-teal">
                {label}
              </a>
            </span>
          ))}
        </nav>
      </header>

      {notice}

      {/*
        First screen. Desktop: headline and preview on the left, the request box on the right.
        Phone: headline, request box, preview (the DOM order).
      */}
      <div className="grid gap-x-14 gap-y-10 pt-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:grid-rows-[auto_1fr] lg:gap-y-6 lg:pt-9">
        <section className="flex min-w-0 flex-col gap-4 lg:col-start-1 lg:row-start-1">
          <p className={`${monoLabel} text-teal`}>For freelancers and small studios</p>
          <h1 className="font-display text-[40px] leading-[1.08] font-extrabold tracking-[-0.03em] text-ink sm:text-[46px] lg:text-[42px]">
            Paste the client’s message. Get a brief you can defend.
          </h1>
          <p className="text-[19px] leading-relaxed text-body lg:text-[17px]">
            BriefReady separates what the client actually said from what’s unclear or missing, quotes the source for
            every item, and drafts the questions to send back.
          </p>
        </section>

        <section className="flex min-w-0 flex-col gap-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <div className="flex flex-col gap-4 rounded-xl border border-line bg-white p-5 shadow-[0_1px_2px_rgba(32,43,42,0.06)] sm:p-7">
            <label htmlFor="request" className={`${monoLabel} text-ink`}>
              Client request
            </label>
            <textarea
              id="request"
              className="min-h-56 w-full resize-y rounded-lg border border-line-strong bg-field p-4 text-[17px] leading-relaxed text-ink placeholder:text-missing disabled:opacity-60"
              value={text}
              maxLength={MAX_REQUEST_CHARS}
              disabled={loading}
              aria-describedby="request-count request-privacy"
              onChange={(e) => onTextChange(e.target.value)}
              placeholder="Paste the client’s WhatsApp message, email or call notes here…"
            />
            {attached && (
              <ul aria-label="Added" className="flex flex-wrap gap-2">
                {mixed.parts.map((p, i) => {
                  const name = partName(mixed.parts, i);
                  return (
                    <li key={name} className="inline-flex items-center gap-1.5 rounded-lg bg-source-active py-0.5 pr-1 pl-2.5 text-[13px] text-missing-fg">
                      <SourceIcon kind={p.part.kind} />
                      <span className="font-semibold">{name}</span> {p.detail}
                      <button
                        type="button"
                        aria-label={`Remove ${name}`}
                        className="inline-flex size-11 items-center justify-center rounded text-base hover:text-ink disabled:opacity-40 pointer-fine:size-6"
                        disabled={loading}
                        onClick={() => mixed.remove(i)}
                      >
                        <span aria-hidden>×</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            <div role="group" aria-label="Add to the conversation" className="flex flex-wrap items-center gap-2">
              <label className={chip(loading || shots >= MAX_SCREENSHOTS)}>
                <SourceIcon kind="screenshot" />
                <span>
                  Screenshots <span className="font-normal text-muted">· {shots > 0 ? `${shots} of ${MAX_SCREENSHOTS}` : `up to ${MAX_SCREENSHOTS}`}</span>
                </span>
                <input
                  type="file"
                  multiple
                  accept={SCREENSHOT_TYPES.join(",")}
                  className="sr-only"
                  disabled={loading || shots >= MAX_SCREENSHOTS}
                  aria-describedby="screenshot-privacy"
                  onChange={(e) => {
                    const files = [...(e.currentTarget.files ?? [])];
                    e.currentTarget.value = "";
                    if (files.length) void mixed.add(files);
                  }}
                />
              </label>
              <label className={chip(loading)} title="OGG/Opus, MP3, M4A or WAV, up to 2 minutes and 4 MB">
                <SourceIcon kind="voice" />
                <span>
                  Voice note <span className="font-normal text-muted">· Hinglish ok</span>
                </span>
                <input
                  type="file"
                  accept={AUDIO_ACCEPT}
                  className="sr-only"
                  disabled={loading}
                  aria-describedby="voice-privacy"
                  onChange={(e) => {
                    const file = e.currentTarget.files?.[0];
                    e.currentTarget.value = "";
                    if (file) void mixed.add([file]);
                  }}
                />
              </label>
              <label className={chip(loading || hasChat)} title="In WhatsApp: open the chat, Export chat, Without media">
                <SourceIcon kind="whatsapp" />
                <span>
                  WhatsApp chat <span className="font-normal text-muted">· .zip or .txt</span>
                </span>
                <input
                  type="file"
                  accept={CHAT_ACCEPT}
                  className="sr-only"
                  disabled={loading || hasChat}
                  onChange={(e) => {
                    const file = e.currentTarget.files?.[0];
                    e.currentTarget.value = "";
                    if (file) void mixed.add([file]);
                  }}
                />
              </label>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p id="request-count" className="font-mono text-[13px] text-muted">
                {text.length} / {MAX_REQUEST_CHARS}
                {tooShort && ` · at least ${MIN_REQUEST_CHARS} needed`}
              </p>
              <div className="flex flex-wrap gap-3">
                <button type="button" className={btnSecondary} onClick={onExample} disabled={loading}>
                  Try an example
                </button>
                {attached ? (
                  <button type="button" className={btnPrimary} onClick={mixed.check} disabled={loading}>
                    Check conversation <span aria-hidden>→</span>
                  </button>
                ) : (
                  <button type="button" className={btnPrimary} onClick={onAnalyze} disabled={!canAnalyze}>
                    Analyze request <span aria-hidden>→</span>
                  </button>
                )}
              </div>
            </div>
            <p className="-mt-2 text-sm text-muted sm:text-right">
              See a real client message turned into a brief in about 3 seconds.
            </p>
            {mixed.chatNames && <ChatChoice names={mixed.chatNames} onPick={mixed.chooseClient} onCancel={mixed.cancelChat} />}
            {mixed.busy && <Busy>{mixed.busy}</Busy>}
            {mixed.error && problem(mixed.error)}
            {capNote}
            {/* No Hinglish voice note at hand (a first look): the same files, loaded here or downloaded to try the upload. */}
            <p data-samples className="flex flex-wrap items-center gap-x-5 border-t border-line-soft pt-3 text-[13px] text-muted">
              <span className="inline-flex flex-wrap items-center gap-x-2">
                Screenshots:
                <button type="button" className={sampleLink} aria-label="Use sample screenshots" disabled={loading || shots >= MAX_SCREENSHOTS} onClick={() => void mixed.addSample("screenshots")}>
                  Use a sample
                </button>
                <span>
                  or download{" "}
                  {DEMO_FILES.screenshots.map((url, i) => (
                    <a key={url} href={url} download className={`${sampleLink} mr-1.5 px-0.5`} aria-label={`Download sample screenshot ${i + 1}`}>
                      {i + 1}
                    </a>
                  ))}
                </span>
              </span>
              <span className="inline-flex flex-wrap items-center gap-x-2">
                Voice note:
                <button type="button" className={sampleLink} aria-label="Use a sample voice note" disabled={loading} onClick={() => void mixed.addSample("voice")}>
                  Use a sample
                </button>
                <span>
                  or{" "}
                  <a href={DEMO_FILES.voice} download className={sampleLink} aria-label="Download the sample voice note">
                    download
                  </a>
                </span>
              </span>
            </p>
            <p className="text-sm leading-relaxed text-muted">
              Voice notes and screenshots become one conversation you check before anything is analysed. Voice notes go to Sarvam AI to be written out.{" "}
              <button type="button" data-mixed-example className={sampleLink} disabled={loading} onClick={() => void mixed.tryExample()}>
                Try the mixed example
              </button>
            </p>
            {openingExample && (
              <p role="status" data-opening-example className="font-medium text-teal">
                {OPENING_EXAMPLE_TEXT}
              </p>
            )}
            {analyzing && <LoadingStage />}
            {/* One line here; the full facts are in the Privacy section (#privacy). */}
            <p id="request-privacy" data-privacy-note className="border-t border-line-soft pt-4 text-sm leading-relaxed text-muted">
              {HERO_PRIVACY}{" "}
              <a href="#privacy" className="font-medium whitespace-nowrap text-teal underline-offset-2 hover:underline">
                Privacy <span aria-hidden>→</span>
              </a>
              <span data-contacts-hidden className="mt-1 block">
                {CONTACTS_HIDDEN} ({CONTACTS_HIDDEN_LIMIT}).
              </span>
              {/* The file inputs' descriptions: read out with them, not shown. */}
              <span id="screenshot-privacy" className="sr-only"> {SCREENSHOT_PRIVACY}</span>
              <span id="voice-privacy" className="sr-only"> {VOICE_PRIVACY}</span>
            </p>
          </div>

          {savedBriefs > 0 && (
            <Link href="/briefs" className={`${btnQuiet} self-start text-base sm:self-end`}>
              Your briefs ({savedBriefs}) <span aria-hidden>→</span>
            </Link>
          )}
          {error && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-out-line bg-out-card px-5 py-4 text-out-fg"
            >
              <span>{error}</span>
              <button type="button" className={`${btnSecondary} min-h-11`} onClick={onAnalyze} disabled={!canAnalyze}>
                Retry
              </button>
            </div>
          )}
        </section>

        <div className="flex min-w-0 flex-col gap-2.5 lg:col-start-1 lg:row-start-2">
          <BriefPreview />
          <p className="text-[13px] text-muted">Statuses come from code, not the AI. Nothing changes until you accept.</p>
        </div>
      </div>

      <div className="mt-14 border-t border-line pt-10">
        <StoryTimeline />
      </div>

      <ul className="mt-10 flex flex-wrap gap-x-10 gap-y-6 border-t border-line pt-8">
        {PRINCIPLES.map(([title, body]) => (
          <li key={title} className="flex min-w-0 flex-[1_1_260px] flex-col gap-1.5">
            <h2 className="font-display text-lg font-bold text-ink">{title}</h2>
            <p className="text-[15px] leading-relaxed text-body">{body}</p>
          </li>
        ))}
      </ul>

      <ul aria-label="Proof" data-proof className="mt-8 flex flex-wrap gap-x-10 gap-y-6 border-t border-line-soft pt-8">
        {PROOF.map(({ stat, body, href }) => (
          <li key={stat} className="flex min-w-0 flex-[1_1_200px] flex-col gap-1.5">
            <h2 className="font-display text-lg font-bold text-ink">
              {href ? (
                <a href={href} target="_blank" rel="noopener noreferrer" className="underline decoration-line-strong underline-offset-4 hover:text-teal hover:decoration-teal">
                  {stat}
                </a>
              ) : (
                stat
              )}
            </h2>
            <p className="text-[15px] leading-relaxed text-body">{body}</p>
          </li>
        ))}
      </ul>

      <div className="mt-14 border-t border-line pt-10">
        <PrivacySection />
      </div>

      <div className="mt-14 border-t border-line pt-10">
        <Faq />
      </div>

      {/* Closing call to action: the hero's "Try an example", same action. */}
      <section data-closing-cta aria-labelledby="closing-heading" className="mt-14 flex flex-wrap items-center justify-between gap-x-8 gap-y-4 rounded-xl border border-line bg-white px-5 py-6 sm:px-7">
        <h2 id="closing-heading" className="font-display text-[22px] leading-tight font-extrabold tracking-[-0.02em] text-ink">
          See it on a real client message.
        </h2>
        <button type="button" className={btnPrimary} onClick={onExample} disabled={loading}>
          Try an example <span aria-hidden>→</span>
        </button>
      </section>
    </div>
  );
}
