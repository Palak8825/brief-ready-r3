import { ApiError, GoogleGenAI } from "@google/genai";
import { GEMINI_TIMEOUT_MS, ModelCallError } from "./gemini";
import { hasDevanagari, SARVAM_MAX_SECONDS, type AudioType, type SttEngineName, type TranscribeResponse } from "./transcribe-limits";

/**
 * Voice notes (server only). Sarvam speech-to-text first, Gemini as the
 * fallback; both must answer in Latin script (romanised Hinglish). An answer
 * with Hindi (Devanagari) script, or an error, sends the audio to the other
 * engine. The audio is held in memory for this request only and never stored
 * or logged.
 *
 * Sarvam (checked at docs.sarvam.ai, speech-to-text REST reference):
 * POST https://api.sarvam.ai/speech-to-text, header api-subscription-key,
 * multipart fields file, model "saaras:v4" (current; v3 is legacy),
 * mode "translit" ("Transliterates speech to Latin/Roman script only"),
 * language_code "unknown" (auto-detect). Up to 30 s of audio per call.
 */

export const SARVAM_URL = "https://api.sarvam.ai/speech-to-text";
export const SARVAM_MODEL = "saaras:v4";
export const SARVAM_MODE = "translit";
export const SARVAM_TIMEOUT_MS = 20_000;

export const GEMINI_TRANSCRIBE_INSTRUCTION = "Transcribe verbatim. Write Hindi words in Latin script as spoken. No translation.";
export const GEMINI_TRANSCRIBE_PROMPT =
  "Transcribe this voice note verbatim. Write Hindi words in Latin script as spoken (Hinglish). No translation, no summary, no speaker labels. Return only the words.";

export interface Audio {
  bytes: Uint8Array;
  mimeType: AudioType;
  /** Measured by the browser; null when unknown. */
  seconds: number | null;
}

export interface SttEngine {
  name: SttEngineName;
  /** False when this engine can't take this audio (Sarvam: over 30 s); it is skipped. */
  accepts?: (audio: Audio) => boolean;
  transcribe: (audio: Audio) => Promise<string>;
}

export class TranscribeError extends Error {
  /** silent: every engine that listened heard no words. busy: an engine was out of quota or overloaded. */
  constructor(message = "no engine could transcribe the audio", readonly problem: "silent" | "busy" | "unreadable" = "unreadable") {
    super(message);
    this.name = "TranscribeError";
  }
}

/** "<noise>", "[music]", "(silence)": what an engine writes for a sound, never the client's words. */
const SOUND_TAG = /<[^<>]{1,30}>|[[(](?:background |indistinct )?(?:noise|silence|silent|music|inaudible|no speech|blank[ _]audio)[\])]/gi;

const isBusy = (error: unknown) => error instanceof ModelCallError && (error.kind === "quota" || error.upstreamStatus === 503);

/** Plain text, one line: sound tags, the model's or the API's spacing and stray quotes cleaned up. */
const tidy = (text: string) => text.replace(SOUND_TAG, " ").replace(/\s+/g, " ").replace(/^["“]|["”]$/g, "").trim();

/**
 * Tries the engines in order. The first Latin-script answer wins. When every
 * answer holds Devanagari, the last one is returned flagged, for the
 * freelancer to fix in "Check the conversation". Throws when none answered.
 */
export async function transcribeAudio(audio: Audio, engines: readonly SttEngine[]): Promise<TranscribeResponse> {
  const startedAt = performance.now();
  const attempts: TranscribeResponse["attempts"] = [];
  let busy = false;
  let flagged: { text: string; engine: SttEngineName } | null = null;
  for (const engine of engines) {
    const t0 = performance.now();
    if (engine.accepts && !engine.accepts(audio)) {
      attempts.push({ engine: engine.name, ms: 0, outcome: "skipped", detail: "audio too long for this engine" });
      continue;
    }
    try {
      const text = tidy(await engine.transcribe(audio));
      const ms = Math.round(performance.now() - t0);
      if (!text) {
        attempts.push({ engine: engine.name, ms, outcome: "error", detail: "empty answer" });
        continue;
      }
      if (hasDevanagari(text)) {
        attempts.push({ engine: engine.name, ms, outcome: "devanagari" });
        flagged ??= { text, engine: engine.name };
        continue;
      }
      attempts.push({ engine: engine.name, ms, outcome: "ok" });
      return { text, engine: engine.name, ms: Math.round(performance.now() - startedAt), attempts };
    } catch (error) {
      if (isBusy(error)) busy = true;
      // Only the error's kind: never the audio or the key.
      attempts.push({ engine: engine.name, ms: Math.round(performance.now() - t0), outcome: "error", detail: error instanceof Error ? error.message.slice(0, 120) : "error" });
    }
  }
  if (flagged) return { ...flagged, ms: Math.round(performance.now() - startedAt), flagged: "devanagari", attempts };
  const heard = attempts.filter((a) => a.outcome !== "skipped");
  if (heard.length > 0 && heard.every((a) => a.detail === "empty answer")) throw new TranscribeError("no speech in the audio", "silent");
  if (busy) throw new TranscribeError("an engine was busy", "busy");
  throw new TranscribeError();
}

const extensionOf: Record<AudioType, string> = { "audio/ogg": "ogg", "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/wav": "wav", "audio/webm": "webm" };

/** Sarvam saaras:v4 in translit mode: romanised output. */
export function sarvamEngine(apiKey: string, fetcher: typeof fetch = fetch): SttEngine {
  return {
    name: "sarvam",
    accepts: (audio) => audio.seconds === null || audio.seconds <= SARVAM_MAX_SECONDS,
    transcribe: async (audio) => {
      const form = new FormData();
      form.append("file", new Blob([audio.bytes.slice()], { type: audio.mimeType }), `voice-note.${extensionOf[audio.mimeType]}`);
      form.append("model", SARVAM_MODEL);
      form.append("mode", SARVAM_MODE);
      form.append("language_code", "unknown");
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), SARVAM_TIMEOUT_MS);
      try {
        const res = await fetcher(SARVAM_URL, { method: "POST", headers: { "api-subscription-key": apiKey }, body: form, signal: controller.signal });
        if (res.status === 429 || res.status === 503) throw new ModelCallError(res.status === 429 ? "quota" : "upstream", res.status);
        if (!res.ok) throw new Error(`sarvam ${res.status}`);
        const body = (await res.json()) as { transcript?: unknown };
        if (typeof body.transcript !== "string") throw new Error("sarvam: no transcript");
        return body.transcript;
      } catch (error) {
        if (controller.signal.aborted) throw new Error("sarvam timeout");
        throw error;
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

/** Gemini with the audio inline, asked for romanised words only. */
export function geminiEngine(apiKey: string, model: string): SttEngine {
  const ai = new GoogleGenAI({ apiKey });
  return {
    name: "gemini",
    transcribe: async (audio) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);
      try {
        const response = await ai.models.generateContent({
          model,
          contents: [{ role: "user", parts: [{ inlineData: { mimeType: audio.mimeType, data: Buffer.from(audio.bytes).toString("base64") } }, { text: GEMINI_TRANSCRIBE_PROMPT }] }],
          config: { systemInstruction: GEMINI_TRANSCRIBE_INSTRUCTION, temperature: 0, abortSignal: controller.signal },
        });
        return response.text ?? "";
      } catch (error) {
        if (controller.signal.aborted) throw new ModelCallError("timeout");
        if (error instanceof ApiError) throw new ModelCallError(error.status === 429 ? "quota" : "upstream", error.status);
        throw new ModelCallError("upstream");
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
