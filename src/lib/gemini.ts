import { ApiError, GoogleGenAI, type Schema } from "@google/genai";
import { geminiClassifySchema, geminiResponseSchema, typeResponseSchema } from "./schema";
import { CLASSIFY_INSTRUCTION, SYSTEM_INSTRUCTION, TYPE_SYSTEM_INSTRUCTION } from "./prompt";

/** Server-only. Never import this module from client components. */

/**
 * Model id and structured-output support checked 2026-12-20 at
 * https://aistudio.google.com/docs/models/gemini-3.5-flash-lite (see DEVLOG).
 * Override with the GEMINI_MODEL env var.
 */
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

/**
 * GEMINI_FALLBACK_MODEL (optional): the model the one transient retry goes to.
 * Free-tier quota is per model, so a busy primary is often not a busy fallback.
 * Null when unset, blank or the same as the primary: then the retry stays on the primary.
 */
export function fallbackModelFor(primary: string, env: string | undefined = process.env.GEMINI_FALLBACK_MODEL): string | null {
  const fallback = env?.trim();
  return fallback && fallback !== primary ? fallback : null;
}

/** A call to GEMINI_FALLBACK_MODEL, with its id for the timing line. */
export interface Fallback {
  model: string;
  call: ModelCall;
}

/** The model a call went to, as the timing line shows it. */
export function modelLabel(model: string, usedFallback: boolean): string {
  return usedFallback ? `${model} (fallback)` : model;
}
/** Per attempt: every call starts its own timer. */
export const GEMINI_TIMEOUT_MS = 25_000;

export type ModelCallErrorKind = "quota" | "timeout" | "upstream";

export class ModelCallError extends Error {
  constructor(readonly kind: ModelCallErrorKind, readonly upstreamStatus?: number) {
    super(`Model call failed: ${kind}`);
    this.name = "ModelCallError";
  }
}

/**
 * Sends the prompt (numbered sentences, plus items for the review) and returns the raw JSON text.
 * `timeoutMs` is passed only when a time budget leaves less than GEMINI_TIMEOUT_MS.
 */
export interface ModelCall {
  (prompt: string, timeoutMs?: number): Promise<string>;
  /** "extraction · gemini-3.5-flash-lite": names the call in the server log and in `resting`. Scripted calls in tests have none. */
  key?: string;
}

export interface CallSpec {
  /** What the call is for, in the server log. */
  name?: string;
  systemInstruction: string;
  responseSchema: Schema;
}

export const EXTRACTION_SPEC: CallSpec = {
  name: "extraction",
  systemInstruction: SYSTEM_INSTRUCTION,
  responseSchema: geminiResponseSchema,
};

/** Round 3: extraction for a request the keyword rules read as a mobile app or a logo. */
export const TYPE_EXTRACTION_SPEC: CallSpec = {
  name: "extraction (app or logo)",
  systemInstruction: TYPE_SYSTEM_INSTRUCTION,
  responseSchema: typeResponseSchema,
};

/** Round 3: the small project-type / business call, run beside extraction. */
export const CLASSIFY_SPEC: CallSpec = {
  name: "project type",
  systemInstruction: CLASSIFY_INSTRUCTION,
  responseSchema: geminiClassifySchema,
};

/** One structured-output call, temperature 0, with its own 25s timeout. */
export function createGeminiCall(apiKey: string, model: string, spec: CallSpec = EXTRACTION_SPEC): ModelCall {
  const ai = new GoogleGenAI({ apiKey });

  const call: ModelCall = async (prompt, timeoutMs = GEMINI_TIMEOUT_MS) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(timeoutMs, GEMINI_TIMEOUT_MS));
    try {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction: spec.systemInstruction,
          responseMimeType: "application/json",
          responseSchema: spec.responseSchema,
          temperature: 0,
          abortSignal: controller.signal,
        },
      });
      return response.text ?? "";
    } catch (error) {
      if (controller.signal.aborted) throw new ModelCallError("timeout");
      if (error instanceof ApiError) {
        throw new ModelCallError(error.status === 429 ? "quota" : "upstream", error.status);
      }
      throw new ModelCallError("upstream");
    } finally {
      clearTimeout(timer);
    }
  };
  call.key = `${spec.name ?? "call"} · ${model}`;
  return call;
}

/** Busy (503), quota (429) and timeouts are worth one more try; other errors are not. */
export function isTransient(error: unknown): boolean {
  if (!(error instanceof ModelCallError)) return false;
  return error.kind === "quota" || error.kind === "timeout" || (error.kind === "upstream" && error.upstreamStatus === 503);
}

export const RETRY_BACKOFF_MS = 1_000;
export const RETRY_JITTER_MS = 500;
/** A retry that would get less time than this is skipped: the first error is thrown. */
export const MIN_RETRY_MS = 5_000;

/** Swappable in tests, so retries don't really wait. */
export const retryTiming = {
  sleep: (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
  random: () => Math.random(),
};

/** Logs what failed, never the prompt, the answer or the key. */
async function attempt(call: ModelCall, prompt: string, budgetMs: number): Promise<string> {
  const startedAt = call.key ? performance.now() : 0;
  try {
    return await (budgetMs < GEMINI_TIMEOUT_MS ? call(prompt, Math.floor(budgetMs)) : call(prompt));
  } catch (error) {
    if (call.key) {
      const what = error instanceof ModelCallError ? `${error.kind}${error.upstreamStatus ? ` ${error.upstreamStatus}` : ""}` : "unknown error";
      console.warn(`model call failed: ${call.key} · ${what} · ${Math.round(performance.now() - startedAt)} ms`);
    }
    throw error;
  }
}

/** How long a call that just failed is left alone when a fallback model can take its place. */
export const REST_MS = 60_000;
/** Call key → when it may be tried first again (per server instance). */
export const resting = new Map<string, number>();
const isResting = (call: ModelCall) => call.key !== undefined && (resting.get(call.key) ?? 0) > Date.now();

/**
 * One call, plus one retry when the failure is transient and the retry still
 * fits in `budgetMs` (counted from the first attempt, backoff included). The
 * retry goes to `fallback` at once when one is given (another model has its own
 * quota, so there is nothing to wait for), else to `call` again after 1–1.5s.
 *
 * A call that failed is then left alone for REST_MS: the next ones go straight
 * to the fallback instead of paying for the same failure again. If the
 * fallback fails meanwhile, the one retry goes back to `call`.
 *
 * `onRetry` is told when the model changes or a retry starts: whether the
 * fallback is used now, and `true` as well when it was the first choice (no
 * failed attempt in this request). If this resolves after `onRetry(true)`, the
 * fallback answered.
 */
export async function callWithRetry(
  call: ModelCall,
  prompt: string,
  budgetMs: number,
  onRetry?: (usingFallback: boolean, firstChoice?: true) => void,
  fallback?: ModelCall | null,
): Promise<string> {
  const startedAt = performance.now();
  const skipping = Boolean(fallback) && isResting(call);
  const [first, second] = skipping ? [fallback!, call] : [call, fallback ?? call];
  if (skipping) onRetry?.(true, true);
  try {
    return await attempt(first, prompt, budgetMs);
  } catch (error) {
    if (!isTransient(error)) throw error;
    if (!skipping && fallback && call.key) resting.set(call.key, Date.now() + REST_MS);
    const delay = first === second ? RETRY_BACKOFF_MS + Math.round(retryTiming.random() * RETRY_JITTER_MS) : 0;
    const left = budgetMs - (performance.now() - startedAt) - delay;
    if (left < MIN_RETRY_MS) throw error;
    onRetry?.(second === fallback);
    if (delay > 0) await retryTiming.sleep(delay);
    return attempt(second, prompt, left);
  }
}

/**
 * Like createGeminiCall, with one image sent before the prompt (screenshot
 * import). The image is sent inline for this call only and never stored.
 */
export function createGeminiImageCall(apiKey: string, model: string, image: { data: string; mimeType: string }, spec: CallSpec): ModelCall {
  const ai = new GoogleGenAI({ apiKey });

  const call: ModelCall = async (prompt, timeoutMs = GEMINI_TIMEOUT_MS) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(timeoutMs, GEMINI_TIMEOUT_MS));
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [{ role: "user", parts: [{ inlineData: { mimeType: image.mimeType, data: image.data } }, { text: prompt }] }],
        config: {
          systemInstruction: spec.systemInstruction,
          responseMimeType: "application/json",
          responseSchema: spec.responseSchema,
          temperature: 0,
          abortSignal: controller.signal,
        },
      });
      return response.text ?? "";
    } catch (error) {
      if (controller.signal.aborted) throw new ModelCallError("timeout");
      if (error instanceof ApiError) {
        throw new ModelCallError(error.status === 429 ? "quota" : "upstream", error.status);
      }
      throw new ModelCallError("upstream");
    } finally {
      clearTimeout(timer);
    }
  };
  call.key = `${spec.name ?? "call"} · ${model}`;
  return call;
}
