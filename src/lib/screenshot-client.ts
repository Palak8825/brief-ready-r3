import { inTime, TOO_SLOW } from "./errors";
import { apiErrorMessage } from "./rate-limit-message";
import { checkScreenshotFile, SCREENSHOT_ERRORS, SCREENSHOT_NOTE, type ScreenshotResponse } from "./screenshot-limits";

/** Client-safe: uploads one screenshot and returns the text for the request box. Never analyses. */

export type ImportOutcome = { ok: true; text: string; note: string; bubbles?: ScreenshotResponse["bubbles"] } | { ok: false; error: string };

/**
 * Checks type and size first (no upload for a file the server would refuse),
 * then posts it to /api/read-screenshot. Only that route is called: the text
 * goes into the box for the user to check, and Analyze stays their choice.
 */
export async function importScreenshot(file: File, fetcher: typeof fetch = fetch): Promise<ImportOutcome> {
  const problem = checkScreenshotFile(file);
  if (problem) return { ok: false, error: SCREENSHOT_ERRORS[problem] };
  // A damaged file would come back as a vague AI error: the browser can tell first, without an upload.
  if (typeof createImageBitmap === "function") {
    try {
      (await createImageBitmap(file)).close();
    } catch {
      return { ok: false, error: SCREENSHOT_ERRORS.broken };
    }
  }
  const body = new FormData();
  body.append("image", file);
  let res: Response;
  try {
    res = await inTime(fetcher("/api/read-screenshot", { method: "POST", body }));
  } catch (e) {
    if (e instanceof Error && e.message === TOO_SLOW) return { ok: false, error: "This file is taking too long. Check your connection and try again." };
    return { ok: false, error: "Couldn't reach the server. Check your connection and try again." };
  }
  const data: unknown = await res.json().catch(() => null);
  // The server's message, or "Too many requests from this network…" for the rate limit.
  if (!res.ok) return { ok: false, error: apiErrorMessage(data, res.status) };
  if (typeof data !== "object" || data === null) return { ok: false, error: "That file couldn't be read. Try again." };
  const { text, truncated, bubbles } = data as ScreenshotResponse;
  const note = truncated ? `${SCREENSHOT_NOTE} The chat was longer than the box allows, so it stops at the last message that fits.` : SCREENSHOT_NOTE;
  return { ok: true, text, note, ...(bubbles && { bubbles }) };
}
