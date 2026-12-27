import type { ScreenshotBubble } from "./conversation";
import { parsePrefix } from "./speakers";
import { inTime, TOO_SLOW } from "./errors";
import { apiErrorMessage } from "./rate-limit-message";
import { importScreenshot } from "./screenshot-client";
import { AUDIO_ERRORS, checkAudioFile, type TranscribeResponse } from "./transcribe-limits";

/** Client-safe: uploads one voice note or one screenshot and returns its text for "Check the conversation". Never analyses. */

/** The voice note's length from its metadata, or null when the browser can't tell (the server still checks size). */
export function audioSeconds(file: Blob, timeoutMs = 4000): Promise<number | null> {
  if (typeof window === "undefined" || typeof Audio === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    const done = (value: number | null) => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      resolve(value);
    };
    const timer = setTimeout(() => done(null), timeoutMs);
    audio.preload = "metadata";
    audio.onloadedmetadata = () => done(Number.isFinite(audio.duration) ? audio.duration : null);
    audio.onerror = () => done(null);
    audio.src = url;
  });
}

export type VoiceOutcome = ({ ok: true } & TranscribeResponse) | { ok: false; error: string };

/** Checks type, size and length first (no upload for a file the server would refuse), then posts it to /api/transcribe. */
export async function transcribeVoiceNote(file: File, fetcher: typeof fetch = fetch, seconds?: number | null): Promise<VoiceOutcome> {
  const length = seconds === undefined ? await audioSeconds(file) : seconds;
  const problem = checkAudioFile(file, length);
  if (problem) return { ok: false, error: AUDIO_ERRORS[problem] };
  const body = new FormData();
  body.append("audio", file);
  if (length) body.append("seconds", String(Math.round(length * 10) / 10));
  let res: Response;
  try {
    res = await inTime(fetcher("/api/transcribe", { method: "POST", body }));
  } catch (e) {
    if (e instanceof Error && e.message === TOO_SLOW) return { ok: false, error: "This file is taking too long. Check your connection and try again." };
    return { ok: false, error: "Couldn't reach the server. Check your connection and try again." };
  }
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) return { ok: false, error: apiErrorMessage(data, res.status) };
  if (typeof data !== "object" || data === null) return { ok: false, error: "That file couldn't be read. Try again." };
  return { ok: true, ...(data as TranscribeResponse) };
}

/** The screenshot reader's "Name: text" lines as bubbles: "You" is yours, any other name (or none) the client's. */
export function bubblesFromText(text: string): ScreenshotBubble[] {
  return text
    .split("\n")
    .map((line) => {
      const { name, contentAt } = parsePrefix(line);
      const speaker: ScreenshotBubble["speaker"] = name && /^(?:you|me)$/i.test(name) ? "you" : "client";
      return { speaker, text: line.slice(name ? contentAt : 0).trim() };
    })
    .filter((b) => b.text);
}

export type ScreenshotOutcome = { ok: true; bubbles: ScreenshotBubble[] } | { ok: false; error: string };

/** One screenshot through the existing per-image route. */
export async function readScreenshotBubbles(file: File, fetcher: typeof fetch = fetch): Promise<ScreenshotOutcome> {
  const outcome = await importScreenshot(file, fetcher);
  if (!outcome.ok) return outcome;
  // The reader's structured bubbles (speaker from the bubble's side); older servers: the "Name: text" lines.
  return { ok: true, bubbles: outcome.bubbles?.length ? outcome.bubbles : bubblesFromText(outcome.text) };
}
