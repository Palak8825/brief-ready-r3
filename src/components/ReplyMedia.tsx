"use client";

import { useRef, useState } from "react";
import { fetchFile, PlayButton, SourceIcon, voiceDetail } from "@/components/MixedConversation";
import { audioSeconds, readScreenshotBubbles, transcribeVoiceNote } from "@/lib/conversation-client";
import type { ScreenshotBubble } from "@/lib/conversation";
import { appendReply, linesFromScreenshots, screenshotDetail, usedSources, type ReplySource } from "@/lib/reply-media";
import type { Sentence } from "@/lib/sentences";
import { CONTACTS_HIDDEN, CONTACTS_HIDDEN_LIMIT } from "@/lib/contact-mask";
import { SCREENSHOT_PRIVACY, SCREENSHOT_TYPES } from "@/lib/screenshot-limits";
import { AUDIO_ACCEPT, hasDevanagari, MAX_SCREENSHOTS, VOICE_PRIVACY } from "@/lib/transcribe-limits";

export const REPLY_DEMO = { voice: "/demo/reply-voice-note.wav", screenshot: "/demo/reply-chat.png" };

interface Added {
  kind: "voice" | "screenshot";
  detail: string;
  /** "V2" or "SS4": numbered on from the brief's own. */
  name: string;
  /** What it put in the reply box, so the brief can say where each line came from. */
  sources: ReplySource[];
  /** Kept in this page only, so it can be played while the words are checked. */
  audio?: File;
  bubbles?: ScreenshotBubble[];
}

/**
 * The client's reply from a voice note or screenshots: written into the reply
 * box to check, never matched by itself.
 */
export function useReplyMedia({ setText, alreadyRead, named, onAdded }: { setText: (update: (box: string) => string) => void; alreadyRead: readonly string[]; /** Every sentence of the brief so far: which source names are taken. */ named: readonly Pick<Sentence, "source">[]; onAdded: () => void }) {
  const [added, setAdded] = useState<Added[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reading = useRef(false);

  async function run(work: () => Promise<void>) {
    if (reading.current) return;
    reading.current = true;
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn’t read that file. Try again, or type the reply.");
    } finally {
      reading.current = false;
      setBusy(null);
    }
  }

  async function voice(file: File) {
    setBusy("Writing out the voice note…");
    const seconds = await audioSeconds(file);
    const outcome = await transcribeVoiceNote(file, fetch, seconds);
    if (!outcome.ok) return setError(outcome.error);
    const text = outcome.text.trim();
    const name = `V${usedSources(named).voice + added.filter((a) => a.kind === "voice").length + 1}`;
    setText((box) => appendReply(box, [text]));
    setAdded((prev) => [...prev, { kind: "voice", name, sources: [{ source: name, text }], detail: voiceDetail(seconds, outcome.engine), audio: file }]);
    onAdded();
  }

  async function screenshots(files: File[]) {
    const seen = added.flatMap((a) => (a.bubbles ? [a.bubbles] : []));
    const before = usedSources(named).shots;
    const room = MAX_SCREENSHOTS - seen.length;
    if (files.length > room) setError(`Up to ${MAX_SCREENSHOTS} screenshots in one reply${room > 0 ? `: only the first ${room === 1 ? "one was" : `${room} were`} added` : ""}.`);
    for (const file of files.slice(0, room)) {
      setBusy(`Reading screenshot ${seen.length + 1}…`);
      const outcome = await readScreenshotBubbles(file);
      // The ones already read stay.
      if (!outcome.ok) return setError(outcome.error);
      const read = linesFromScreenshots([outcome.bubbles], seen, alreadyRead);
      seen.push(outcome.bubbles);
      setText((box) => appendReply(box, read.lines));
      setAdded((prev) => [...prev, { kind: "screenshot", name: `SS${before + seen.length}`, sources: read.lines.map((text, i) => ({ source: `SS${before + read.at[i].shot}·L${read.at[i].line}`, text })), detail: screenshotDetail(read), bubbles: outcome.bubbles }]);
      if (read.lines.length) onAdded();
    }
  }

  return {
    added,
    sources: added.flatMap((a) => a.sources),
    busy,
    error,
    addVoice: (file: File) => run(() => voice(file)),
    addScreenshots: (files: File[]) => run(() => screenshots(files)),
    addSample: (kind: "voice" | "screenshot") =>
      run(async () => {
        setBusy("Loading the sample…");
        if (kind === "voice") await voice(await fetchFile(REPLY_DEMO.voice, "reply-voice-note.wav", "audio/wav"));
        else await screenshots([await fetchFile(REPLY_DEMO.screenshot, "reply-chat.png", "image/png")]);
      }),
    /** The box was matched or emptied: the next file starts a new reply. */
    reset: () => {
      setAdded([]);
      setError(null);
    },
  };
}

const chip = (off: boolean) =>
  `inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-line bg-field px-3.5 text-sm font-medium text-ink hover:border-line-strong focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink pointer-fine:min-h-[34px] ${off ? "pointer-events-none opacity-50" : ""}`;
const sampleLink = "inline-flex min-h-11 items-center text-ink underline underline-offset-2 hover:no-underline disabled:opacity-40 pointer-fine:min-h-7";

/** "Voice note" and "Screenshots" under the reply box, and what was read from each. */
export function ReplyMedia({ media, text, disabled, samples }: { media: ReturnType<typeof useReplyMedia>; text: string; disabled: boolean; /** The built-in example: sample files to try. */ samples: boolean }) {
  const { added, busy, error } = media;
  const shots = added.filter((a) => a.kind === "screenshot").length;
  const off = disabled || !!busy;
  return (
    <div data-reply-media className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <label className={chip(off)} title="OGG/Opus, MP3, M4A or WAV, up to 2 minutes and 4 MB">
          <SourceIcon kind="voice" />
          Voice note
          <input
            type="file"
            accept={AUDIO_ACCEPT}
            className="sr-only"
            disabled={off}
            aria-label="Add the client’s voice note"
            aria-describedby="reply-privacy"
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              e.currentTarget.value = "";
              if (file) void media.addVoice(file);
            }}
          />
        </label>
        <label className={chip(off || shots >= MAX_SCREENSHOTS)} title={`PNG or JPG, up to ${MAX_SCREENSHOTS}, 4 MB each`}>
          <SourceIcon kind="screenshot" />
          Screenshots
          <input
            type="file"
            multiple
            accept={SCREENSHOT_TYPES.join(",")}
            className="sr-only"
            disabled={off || shots >= MAX_SCREENSHOTS}
            aria-label="Add screenshots of the client’s reply"
            aria-describedby="reply-privacy"
            onChange={(e) => {
              const files = [...(e.currentTarget.files ?? [])];
              e.currentTarget.value = "";
              if (files.length) void media.addScreenshots(files);
            }}
          />
        </label>
      </div>
      {samples && (
        <p className="flex flex-wrap items-center gap-x-3 text-[13px] text-muted">
          <span>No file at hand? Use a sample</span>
          <button type="button" className={sampleLink} disabled={off} onClick={() => void media.addSample("voice")}>
            voice note
          </button>
          <button type="button" className={sampleLink} disabled={off || shots >= MAX_SCREENSHOTS} onClick={() => void media.addSample("screenshot")}>
            screenshot
          </button>
        </p>
      )}
      <div role="status" className="flex flex-col gap-1 text-sm text-body empty:hidden">
        {busy && (
          <p className="flex items-center gap-3">
            <span aria-hidden className="size-2.5 animate-pulse rounded-full bg-ink" />
            {busy}
          </p>
        )}
        {added.map((a, i) => (
          <p key={i} data-reply-added={a.kind} className="flex items-start gap-x-2 [&>svg]:mt-0.5">
            <SourceIcon kind={a.kind} />
            <span className="min-w-0">
              {a.kind === "voice" ? "Voice note" : "Screenshot"} {a.name} <span className="text-muted">· {a.detail}</span> {a.audio && <PlayButton file={a.audio} name="the voice note" />}
            </span>
          </p>
        ))}
        {added.length > 0 && text.trim() && <p className="font-medium text-ink">Check the words above, then match the reply.</p>}
        {added.length > 0 && hasDevanagari(text) && <p className="text-unclear-fg">Some words are in Hindi script. Retype them in Latin letters before matching.</p>}
      </div>
      {error && (
        <p role="alert" className="rounded-lg border border-out-line bg-out-card px-3.5 py-2.5 text-[15px] text-out-fg">
          {error}
        </p>
      )}
      <span id="reply-privacy" className="sr-only">
        {CONTACTS_HIDDEN} ({CONTACTS_HIDDEN_LIMIT}). {VOICE_PRIVACY} {SCREENSHOT_PRIVACY}
      </span>
    </div>
  );
}
