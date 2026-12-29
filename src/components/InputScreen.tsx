"use client";

import { Fragment, useDeferredValue, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { ChatChoice } from "@/components/ChatChoice";
import { LandingHeader, LandingHeadline } from "@/components/LandingTop";
import { Faq, PrivacySection, Walkthrough } from "@/components/LandingStory";
import { Busy, CheckConversation, DEMO_FILES, partName, SourceIcon, useMixedConversation } from "@/components/MixedConversation";
import { X } from "@/components/icons";
import { LoadingSteps } from "@/components/LoadingSteps";
import { NO_DETAILS, NOT_A_REQUEST, soundsLikeWork } from "@/lib/is-request";
import { StoryTour } from "@/components/StoryTour";
import { useCutPaste } from "@/components/useCutPaste";
import { useFileDrop } from "@/components/useFileDrop";
import { btnPrimary, btnSecondary, pageTitle } from "@/components/ui";
import type { ConversationMessage } from "@/lib/conversation";
import { MAX_REQUEST_CHARS, MIN_REQUEST_CHARS } from "@/lib/limits";
import { formatDay, MAX_BRIEFS } from "@/lib/briefs";
import { SCREENSHOT_PRIVACY, SCREENSHOT_TYPES } from "@/lib/screenshot-limits";
import { CHAT_ACCEPT } from "@/lib/whatsapp-export";
import { AUDIO_ACCEPT, MAX_SCREENSHOTS, VOICE_PRIVACY } from "@/lib/transcribe-limits";
import { CONTACTS_HIDDEN, CONTACTS_HIDDEN_LIMIT } from "@/lib/contact-mask";
import { TYPE_EXAMPLES, type TypeExample } from "@/lib/type-examples";
import { PILLARS } from "@/lib/positioning";
import { OPENING_EXAMPLE_TEXT } from "@/lib/example-intro";

/** The hero's one-line privacy note; the full text is the Privacy section. */
export const HERO_PRIVACY = "Free · no sign-up · read by Google Gemini, so don’t paste confidential details";

const REPO = "https://github.com/Palak8825/brief-ready-r3";

/** One icon per pillar, in PILLARS' order: a speech bubble, a check, a signature line, a checklist. */
const PILLAR_ICONS: { d: string; tone: string }[] = [
  { d: "M4 5.5h16v11H10l-4.5 3.5v-3.5H4z", tone: "text-ink" },
  { d: "M5 12.5l4.5 4.5L19 7.5", tone: "text-ok-dot" },
  { d: "M4 20h16M5.5 15.5l9-9 3 3-9 9H5.5z", tone: "text-ink" },
  { d: "M4 7l1.5 1.5L8 6M4 16l1.5 1.5L8 15M11.5 7.5H20M11.5 16.5H20", tone: "text-unclear-dot" },
];

const footerLink = "inline-flex min-h-11 items-center underline-offset-2 hover:text-ink hover:underline pointer-fine:min-h-0";

let sectionLinkFollowed = false;

export function InputScreen({
  text,
  onTextChange,
  onExample,
  onTypeExample,
  onAnalyze,
  onAnalyzeConversation,
  onLeaveConversation,
  mixedExample = 0,
  loading: analyzing,
  openingExample = false,
  error,
  notice,
  capWarning = null,
  savedBriefs = 0,
  last = null,
  onDismissLast,
}: {
  text: string;
  onTextChange: (text: string) => void;
  onExample: () => void;
  /** "More examples": one per other checklist, from saved results. */
  onTypeExample?: (which: TypeExample) => void;
  onAnalyze: () => void;
  /** Voice notes and screenshots: the list as checked on "Check the conversation". */
  onAnalyzeConversation?: (messages: ConversationMessage[]) => void;
  /** "Back to your message": an analysis error shown there is cleared. */
  onLeaveConversation?: () => void;
  /** The judges' page: a new number starts the mixed example once. */
  mixedExample?: number;
  loading: boolean;
  /** "Try an example": the example text is in the box and its brief opens in a moment. */
  openingExample?: boolean;
  error: string | null;
  notice?: ReactNode;
  /** At the 20-brief cap: the brief that analysing this request would remove. */
  capWarning?: { title: string; updatedAt: string } | null;
  /** Saved briefs in this browser: "Your briefs (n) →" under the request box when there are any. */
  savedBriefs?: number;
  /** The brief this browser had open last: "Continue: … →" over the request box. */
  last?: { title: string; href: string } | null;
  onDismissLast?: () => void;
}) {
  const [story, setStory] = useState(false);
  // In the browser, everything below the first screen is drawn right after it, in small steps: a slow phone can already be typed on.
  const below = useDeferredValue(true, typeof window === "undefined");
  // A link to a section (/#faq), opened or pressed before that section was drawn: go there now. Only on the first page load.
  useEffect(() => {
    if (!below || sectionLinkFollowed) return;
    sectionLinkFollowed = true;
    const id = window.location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView();
  }, [below]);
  const paste = useCutPaste(text, MAX_REQUEST_CHARS, onTextChange);
  const mixed = useMixedConversation({ text, autoExample: mixedExample });
  // While the example opens or a file is read, the box and buttons wait like during an analysis.
  const loading = analyzing || openingExample || mixed.busy !== null;
  const dropping = useFileDrop((files) => void mixed.add(files), !loading && !mixed.checking);
  const length = text.trim().length;
  const attached = mixed.parts.length > 0;
  const hasChat = mixed.parts.some((p) => p.part.kind === "whatsapp");
  const tooShort = length > 0 && length < MIN_REQUEST_CHARS && !attached;
  const canAnalyze = !loading && length >= MIN_REQUEST_CHARS && text.length <= MAX_REQUEST_CHARS;
  const shots = mixed.parts.filter((p) => p.part.kind === "screenshot").length;

  const capNote = capWarning && (
    <p role="status" data-cap-warning className="rounded-lg border border-unclear-line bg-unclear-bg px-4 py-3 text-sm leading-relaxed text-unclear-fg">
      You have {MAX_BRIEFS} saved briefs, the most this browser keeps. Analyzing this request removes the one untouched longest: “
      {capWarning.title}” (last changed {formatDay(capWarning.updatedAt)}). Delete briefs on My briefs to keep it.
    </p>
  );
  /** The same words would get the same answer: back to the box, with the message selected. */
  const editMessage = () => {
    const box = document.getElementById("request") as HTMLTextAreaElement | null;
    box?.focus();
    box?.select();
  };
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
        precomputed={mixed.precomputed}
        parts={mixed.parts}
        disabled={analyzing}
        busy={mixed.busy}
        onEdit={mixed.edit}
        deleted={mixed.deleted}
        onUndoDelete={mixed.undoDelete}
        onDeleteDone={mixed.forgetDeleted}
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
            {analyzing && <LoadingSteps what="message" known={mixed.messages.some((m) => soundsLikeWork(m.text))} />}
            {/* Not a project: the messages are right here to edit, and sending them again would say the same. */}
            {error && !analyzing &&
              problem(
                error,
                error === NOT_A_REQUEST ? undefined : (
                  <button type="button" className={`${btnSecondary} min-h-11`} onClick={send}>
                    Try again
                  </button>
                ),
              )}
          </>
        }
      />
    );
  }

  const sampleLink = "inline-flex min-h-11 items-center text-ink underline underline-offset-2 hover:no-underline disabled:opacity-40 pointer-fine:min-h-7";
  const chip = (off: boolean) =>
    `inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-line bg-field px-3.5 text-sm font-medium text-ink hover:border-line-strong focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink pointer-fine:min-h-[34px] ${off ? "pointer-events-none opacity-50" : ""}`;

  return (
    <div className="flex w-full flex-1 flex-col break-words">
      <LandingHeader />

      <div className="mx-auto w-full max-w-[1200px] px-5">{notice}</div>

      <section aria-labelledby="hero-heading" className="mx-auto flex w-full max-w-[1000px] flex-col items-center px-5 pt-10 text-center sm:pt-14">
        <LandingHeadline />

        <div className={`${last ? "mt-5" : "mt-8"} flex w-full max-w-[720px] flex-col gap-3`}>
          {last && (
            <div data-continue className="flex items-center gap-x-3 pl-1 text-left text-sm">
              <Link href={last.href} prefetch={false} className="inline-flex min-h-11 min-w-0 flex-1 items-center gap-1 font-medium text-ink underline-offset-4 hover:underline pointer-fine:min-h-8">
                <span className="truncate">
                  <span className="font-normal text-muted">Continue:</span> {last.title}
                </span>
                <span aria-hidden>→</span>
              </Link>
              <Link href="/briefs" className="inline-flex min-h-11 items-center whitespace-nowrap text-muted underline-offset-4 hover:text-ink hover:underline pointer-fine:min-h-8">
                My briefs ({savedBriefs})
              </Link>
              <button type="button" aria-label="Dismiss" title="Dismiss" className="-ml-2 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-selected hover:text-ink pointer-fine:size-7" onClick={onDismissLast}>
                <X aria-hidden className="size-4" />
              </button>
            </div>
          )}
          <div id="mixed" className="relative scroll-mt-6 rounded-xl border border-line bg-white p-3.5 text-left shadow-lg focus-within:border-line-strong">
            {dropping && (
              <div data-drop className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-ink bg-white/95 text-center">
                <span className="text-lg font-semibold text-ink">Drop to add</span>
                <span className="text-sm text-muted">Screenshots, a voice note or a WhatsApp export (.zip or .txt)</span>
              </div>
            )}
            <label htmlFor="request" className="sr-only">
              Client request
            </label>
            <textarea
              id="request"
              className="block field-sizing-content max-h-[60vh] min-h-32 w-full resize-none rounded-lg bg-transparent px-2 py-1.5 text-[16px] leading-relaxed text-ink outline-none! placeholder:text-muted disabled:opacity-60"
              value={text}
              disabled={loading}
              aria-describedby="request-count request-privacy"
              onChange={(e) => paste.onChange(e.target.value)}
              onPaste={paste.onPaste}
              onKeyDown={(e) => {
                // Ctrl/Cmd+Enter: the same as the button below, off when it is off.
                if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey) || e.nativeEvent.isComposing) return;
                e.preventDefault();
                if (attached ? !loading : canAnalyze) (attached ? mixed.check : onAnalyze)();
              }}
              placeholder="Paste the client’s WhatsApp message, email or call notes…"
            />
            <p id="request-count" className={`px-2 pb-1 text-right text-xs text-muted ${text.length === 0 ? "sr-only" : ""}`}>
              {text.length} / {MAX_REQUEST_CHARS}
              {tooShort && ` · at least ${MIN_REQUEST_CHARS} needed`}
            </p>

            {paste.cut && (
              <p role="status" data-cut className="mx-1 mb-3 rounded-lg bg-unclear-bg px-3 py-2 text-sm leading-relaxed text-unclear-fg">
                That was longer than {MAX_REQUEST_CHARS.toLocaleString("en-US")} characters, so the end was cut off. For a long chat, add the WhatsApp export below instead.
              </p>
            )}

            {attached && (
              <ul aria-label="Added" className="flex flex-wrap gap-2 px-1 pb-3">
                {mixed.parts.map((p, i) => {
                  const name = partName(mixed.parts, i);
                  return (
                    <li key={name} className="inline-flex items-center gap-1.5 rounded-lg bg-missing-bg py-0.5 pr-1 pl-2.5 text-[13px] text-missing-fg">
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

            <div className="flex flex-wrap items-center gap-2">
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
              <div className="ml-auto flex items-center gap-4">
                <button
                  type="button"
                  className="inline-flex min-h-11 items-center text-sm text-body underline underline-offset-[3px] hover:text-ink disabled:opacity-40"
                  onClick={onExample}
                  disabled={loading}
                >
                  Try an example
                </button>
                {attached ? (
                  <button type="button" className={`${btnPrimary} px-5 pointer-fine:min-h-[42px]`} onClick={mixed.check} disabled={loading}>
                    Check conversation <span aria-hidden>→</span>
                  </button>
                ) : (
                  <button type="button" className={`${btnPrimary} px-5 pointer-fine:min-h-[42px]`} onClick={onAnalyze} disabled={!canAnalyze}>
                    Analyze <span aria-hidden>→</span>
                  </button>
                )}
              </div>
            </div>
            {/* No Hinglish voice note at hand (a judge, a first look): the same files, loaded here or downloaded to try the upload. */}
            <p data-samples className="mt-3 flex flex-wrap items-center gap-x-5 border-t border-line-soft px-1 pt-2 text-[13px] text-muted">
              {onTypeExample && (
                <span data-type-examples className="inline-flex flex-wrap items-center gap-x-2">
                  More examples:
                  {(Object.keys(TYPE_EXAMPLES) as TypeExample[]).map((k, i) => (
                    <Fragment key={k}>
                      {i > 0 && <span aria-hidden>·</span>}
                      <button type="button" className={sampleLink} aria-label={`Try the ${TYPE_EXAMPLES[k].name.toLowerCase()} example`} disabled={loading} onClick={() => onTypeExample(k)}>
                        {TYPE_EXAMPLES[k].name}
                      </button>
                    </Fragment>
                  ))}
                </span>
              )}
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
          </div>

          {mixed.chatNames && <ChatChoice names={mixed.chatNames} onPick={mixed.chooseClient} onCancel={mixed.cancelChat} />}
          {mixed.busy && <Busy>{mixed.busy}</Busy>}
          {openingExample && (
            <p role="status" data-opening-example className="font-medium text-ink">
              {OPENING_EXAMPLE_TEXT}
            </p>
          )}
          {analyzing && <LoadingSteps what="message" known={soundsLikeWork(text)} />}
          {mixed.error && problem(mixed.error)}
          {error &&
            problem(
              error,
              <span className="flex flex-wrap gap-2">
                {(error === NOT_A_REQUEST || error === NO_DETAILS) && (
                  <button type="button" className={`${btnSecondary} min-h-11`} onClick={editMessage}>
                    Edit message
                  </button>
                )}
                {error !== NOT_A_REQUEST && (
                  <button type="button" className={`${btnSecondary} min-h-11`} onClick={onAnalyze} disabled={!canAnalyze}>
                    Try again
                  </button>
                )}
              </span>,
            )}
          {capNote}
          <p className="text-[13px] leading-relaxed text-muted">
            You’ll check the combined conversation before anything is analysed.{" "}
            <button type="button" data-mixed-example className="whitespace-nowrap underline underline-offset-2 hover:text-ink disabled:opacity-40" disabled={loading} onClick={() => void mixed.tryExample()}>
              Try the mixed example
            </button>{" "}
            ·{" "}
            <button type="button" data-story-open className="whitespace-nowrap font-semibold text-ink underline underline-offset-2" onClick={() => setStory(true)}>
              <span aria-hidden className="mr-1 inline-block text-[10px]">▶</span>
              Watch the 60-second story
            </button>
          </p>
          {savedBriefs > 0 && !last && (
            <Link href="/briefs" className="inline-flex min-h-11 items-center self-center text-sm font-medium text-ink underline-offset-4 hover:underline pointer-fine:min-h-7">
              My briefs ({savedBriefs}) <span aria-hidden className="ml-1">→</span>
            </Link>
          )}
        </div>

        <ul data-pillars aria-label="What makes it different" className="mt-8 grid w-full gap-x-7 gap-y-5 text-left sm:grid-cols-2 lg:grid-cols-4">
          {PILLARS.map(({ title, body }, i) => (
            <li key={title} className="flex gap-3">
              <svg aria-hidden viewBox="0 0 24 24" className={`mt-0.5 size-[18px] shrink-0 ${PILLAR_ICONS[i].tone}`} fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
                <path d={PILLAR_ICONS[i].d} />
              </svg>
              <span>
                <span className="block text-[15px] leading-snug font-semibold text-ink">{title}</span>
                <span className="mt-0.5 block text-[13px] leading-snug text-muted">{body}</span>
              </span>
            </li>
          ))}
        </ul>

        {/* One line here; the full facts are in the Privacy section (#privacy). */}
        <p id="request-privacy" data-privacy-note className="mt-5 text-[13px] text-muted">
          {HERO_PRIVACY} ·{" "}
          <a href="#privacy" className="text-ink underline underline-offset-2">
            Privacy
          </a>
          <span data-contacts-hidden className="mt-1 block">
            {CONTACTS_HIDDEN} ({CONTACTS_HIDDEN_LIMIT}).
          </span>
          {/* The file inputs' descriptions: read out with them, not shown. */}
          <span id="screenshot-privacy" className="sr-only"> {SCREENSHOT_PRIVACY}</span>
          <span id="voice-privacy" className="sr-only"> {VOICE_PRIVACY}</span>
        </p>
      </section>

      {story && (
        <StoryTour
          onClose={() => setStory(false)}
          onExample={() => {
            setStory(false);
            onExample();
          }}
        />
      )}
      {below && (
      <>
      <Walkthrough />
      <PrivacySection />
      <Faq />

      {/* Closing call to action: the hero's "Try an example", same action. */}
      <section data-closing-cta aria-labelledby="closing-heading" className="mx-auto flex w-full max-w-[1000px] flex-col items-center gap-6 px-5 pt-8 pb-24 text-center">
        <h2 id="closing-heading" className={`${pageTitle} text-[38px] leading-[1.08] text-balance sm:text-[56px]`}>
          Try it on your next client message.
        </h2>
        <button type="button" className={`${btnPrimary} px-6 pointer-fine:min-h-[46px]`} onClick={onExample} disabled={loading}>
          Try an example
        </button>
      </section>

      <footer className="mx-auto w-full max-w-[1280px] px-5 pb-10">
        <div className="flex flex-wrap justify-between gap-x-8 gap-y-2 border-t border-line pt-5 text-[13px] text-muted sm:px-6">
          <span>BriefReady · built by Team Fine Print for CodeUnited India 2026</span>
          <span>
            <Link href="/trust" className={footerLink}>
              Trust report
            </Link>{" "}
            ·{" "}
            <a href={`${REPO}#ai-assistance-disclosure`} target="_blank" rel="noopener noreferrer" className={footerLink}>
              AI use disclosed in the README
            </a>{" "}
            ·{" "}
            <a href={REPO} target="_blank" rel="noopener noreferrer" className={footerLink}>
              GitHub
            </a>
          </span>
        </div>
      </footer>
      </>
      )}
    </div>
  );
}
