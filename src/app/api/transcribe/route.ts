import { DEFAULT_GEMINI_MODEL } from "@/lib/gemini";
import { rateLimit } from "@/lib/rate-limit";
import { geminiEngine, sarvamEngine, transcribeAudio, TranscribeError, type SttEngine } from "@/lib/transcribe";
import { AUDIO_ERRORS, MAX_AUDIO_BYTES, MAX_AUDIO_SECONDS, sniffAudio, type AudioProblem } from "@/lib/transcribe-limits";
import type { AnalyzeErrorResponse } from "@/lib/types";

// Sarvam (20 s) then Gemini (25 s) at most.
export const maxDuration = 60;

const STATUS: Record<AudioProblem, number> = { too_large: 413, too_long: 413, wrong_type: 415, count: 400, unreadable: 422, silent: 422, busy: 429 };

function errorResponse(status: number, error: string): Response {
  return Response.json({ error } satisfies AnalyzeErrorResponse, { status });
}
const problem = (p: AudioProblem) => errorResponse(STATUS[p], AUDIO_ERRORS[p]);

/** Swappable in tests: the engines, in the order they are tried. */
export const engines = {
  create: (env: { sarvamKey?: string; geminiKey?: string; geminiModel: string }): SttEngine[] => {
    const list: SttEngine[] = [];
    if (env.sarvamKey) list.push(sarvamEngine(env.sarvamKey));
    if (env.geminiKey) list.push(geminiEngine(env.geminiKey, env.geminiModel));
    return list;
  },
};

/**
 * POST multipart/form-data: "audio" (one voice note: OGG/Opus, MP3, M4A, WAV
 * or WebM, at most 4 MB) and optional "seconds" (its length, measured in the
 * browser; at most 2 minutes). Returns the words in Latin script for the
 * "Check the conversation" step; analyses nothing. The audio is held in memory
 * for this request only.
 */
export async function POST(request: Request): Promise<Response> {
  const limited = rateLimit(request, "transcribe");
  if (limited) return limited;

  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_AUDIO_BYTES + 64 * 1024) return problem("too_large");

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return errorResponse(400, 'Send the voice note as form data with one field "audio".');
  }
  const files = form.getAll("audio").filter((v): v is File => typeof v !== "string");
  if (files.length !== 1) return problem("count");
  const secondsField = Number(form.get("seconds"));
  const seconds = Number.isFinite(secondsField) && secondsField > 0 ? secondsField : null;
  if (seconds !== null && seconds > MAX_AUDIO_SECONDS + 0.5) return problem("too_long");

  const bytes = new Uint8Array(await files[0].arrayBuffer());
  if (bytes.length > MAX_AUDIO_BYTES) return problem("too_large");
  const mimeType = sniffAudio(bytes);
  if (!mimeType) return problem("wrong_type");

  const list = engines.create({
    sarvamKey: process.env.SARVAM_API_KEY?.trim() || undefined,
    geminiKey: process.env.GEMINI_API_KEY?.trim() || undefined,
    geminiModel: process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL,
  });
  if (list.length === 0) return errorResponse(500, "Server not configured");

  try {
    return Response.json(await transcribeAudio({ bytes, mimeType, seconds }, list));
  } catch (error) {
    // Only the error's kind: no audio, no text, no key.
    console.error("transcribe failed:", error instanceof TranscribeError ? error.message : "unknown error");
    return problem(error instanceof TranscribeError ? error.problem : "unreadable");
  }
}
