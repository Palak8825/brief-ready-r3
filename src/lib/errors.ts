/** Client-safe: what a failed request says on screen. Never a stack trace, raw JSON or the browser's own words. */

export const GENERIC_ERROR = "Something went wrong. Your text is still here: try again.";
export const TOO_SLOW = "This is taking too long. Check your connection and try again; your text is still here.";

/** Longer than any route may run (60 s), so a stalled connection ends in a message instead of a spinner. */
export const REQUEST_LIMIT_MS = 75_000;

/** Our own messages are plain Errors; a TypeError or SyntaxError is a bug's own words, never shown. */
export function plainError(e: unknown): string {
  return e instanceof Error && e.name === "Error" && e.message ? e.message : GENERIC_ERROR;
}

/** The request's result, or TOO_SLOW once the limit has passed. */
export async function inTime<T>(work: Promise<T>, ms: number = REQUEST_LIMIT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([work, new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error(TOO_SLOW)), ms)))]);
  } finally {
    clearTimeout(timer);
  }
}
