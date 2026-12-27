/** Voice note limits and messages. Shared by /api/transcribe and the UI: safe to import on the client. */
import { AI_BUSY } from "./rate-limit-message";

export const MAX_AUDIO_BYTES = 4 * 1024 * 1024;
export const MAX_AUDIO_SECONDS = 120;
/** Sarvam's synchronous speech-to-text takes up to 30 s per call (docs.sarvam.ai); longer notes go to Gemini. */
export const SARVAM_MAX_SECONDS = 30;
export const MAX_SCREENSHOTS = 3;

export const AUDIO_TYPES = ["audio/ogg", "audio/mpeg", "audio/mp4", "audio/wav", "audio/webm"] as const;
export type AudioType = (typeof AUDIO_TYPES)[number];
/** The file picker's accept list: WhatsApp voice notes are .opus / .ogg. */
export const AUDIO_ACCEPT = ".ogg,.opus,.mp3,.m4a,.wav,.webm,audio/ogg,audio/opus,audio/mpeg,audio/mp4,audio/x-m4a,audio/wav,audio/x-wav,audio/webm";

export const VOICE_PRIVACY =
  "The voice note is sent to Sarvam AI (Gemini if Sarvam can't take it) to be written out, and is not stored.";
export const VOICE_NOTE = "Text written out from the voice note. Check it before analysing.";
export const DEVANAGARI_FLAG = "Some words came back in Hindi script. Retype them in Latin letters before analysing.";

export type AudioProblem = "too_large" | "too_long" | "wrong_type" | "count" | "unreadable" | "silent" | "busy";

export const AUDIO_ERRORS: Record<AudioProblem, string> = {
  too_large: "That voice note is over 4 MB. Use a shorter one.",
  too_long: "That voice note is over 2 minutes. Use a shorter one, or type what it says.",
  wrong_type: "Use a voice note in OGG/Opus, MP3, M4A or WAV.",
  count: "Choose one voice note.",
  silent: "No speech was heard in that voice note. Try another one, or type what it says.",
  busy: AI_BUSY,
  unreadable: "Couldn't write out that voice note. Try again, or type what it says.",
};

export type SttEngineName = "sarvam" | "gemini";

export interface TranscribeResponse {
  text: string;
  /** The engine whose text this is. */
  engine: SttEngineName;
  /** Total time, every attempt included. */
  ms: number;
  /** The answer still holds Hindi (Devanagari) script after both engines: shown as a warning. */
  flagged?: "devanagari";
  /** Each engine tried, in order, and why the next one was tried. */
  attempts: { engine: SttEngineName; ms: number; outcome: "ok" | "devanagari" | "error" | "skipped"; detail?: string }[];
}

/** Hindi script (Devanagari block, plus its extension). */
export function hasDevanagari(text: string): boolean {
  return /[\u0900-\u097F\uA8E0-\uA8FF]/.test(text);
}

/** The real type from the file's first bytes: the browser's label is not trusted. */
export function sniffAudio(bytes: Uint8Array): AudioType | null {
  const at = (i: number, s: string) => [...s].every((c, k) => bytes[i + k] === c.charCodeAt(0));
  if (bytes.length < 12) return null;
  if (at(0, "OggS")) return "audio/ogg";
  if (at(0, "RIFF") && at(8, "WAVE")) return "audio/wav";
  if (at(4, "ftyp")) return "audio/mp4";
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return "audio/webm";
  if (at(0, "ID3") || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) return "audio/mpeg";
  return null;
}

/** The checks the browser can make before uploading; the server repeats size and type. Null when fine. */
export function checkAudioFile(file: { size: number; name: string }, seconds: number | null): AudioProblem | null {
  if (!/\.(?:ogg|opus|mp3|m4a|mp4|wav|webm)$/i.test(file.name)) return "wrong_type";
  if (file.size > MAX_AUDIO_BYTES) return "too_large";
  if (seconds !== null && seconds > MAX_AUDIO_SECONDS + 0.5) return "too_long";
  return null;
}
