import { LINK_TTL_DAYS, type Mark } from "./confirm-link";
import type { Answer, ConfirmReplyRequest } from "./confirm-reply";

/** What the client's page does with the server: opened, sent, turned off? No zod here: the server checks what it gets. */

export const REPLY_TTL_DAYS = LINK_TTL_DAYS;
export const REPLY_TTL_SECONDS = REPLY_TTL_DAYS * 24 * 60 * 60;
export const MAX_REPLY_BYTES = 16 * 1024;
export const MAX_ANSWER_CHARS = 1000;
/** The marks worth sending: unmarked items and empty notes are left out. */
export function answersFrom(marks: Readonly<Record<string, Mark | undefined>>): Answer[] {
  return Object.entries(marks).flatMap(([id, m]): Answer[] => {
    if (!m) return [];
    if (m.kind === "confirm" || m.kind === "unsure") return [{ id, kind: m.kind }];
    const note = m.note.replace(/\s+/g, " ").trim();
    return note ? [{ id, kind: m.kind, note }] : [];
  });
}

export type SendResult = { ok: true } | { ok: false; message: string; off?: boolean };
export const SEND_FAILED = "We couldn’t deliver your reply from here. Please copy it and send it yourself: nothing you marked is lost.";

/** Sends the client's answers. Any failure (offline, storage down or not set up) falls back to the copy. */
export async function sendAnswers(body: ConfirmReplyRequest, fetcher: typeof fetch = fetch): Promise<SendResult> {
  try {
    const res = await fetcher("/api/confirm-reply", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    if (res.ok) return { ok: true };
    return { ok: false, message: SEND_FAILED, ...(res.status === 410 && { off: true }) };
  } catch {
    return { ok: false, message: SEND_FAILED };
  }
}

/** The client's page tells the server it was opened. Best effort: the page works the same without it. */
export async function reportSeen(linkId: string, fetcher: typeof fetch = fetch): Promise<void> {
  try {
    await fetcher("/api/confirm-reply/seen", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ linkId }), keepalive: true });
  } catch {
    // Offline or blocked: the freelancer just doesn't see "Seen".
  }
}

/** Whether the freelancer turned this link off. False when it can't be asked: the brief is inside the link, so it opens. */
export async function isTurnedOff(linkId: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  try {
    const res = await fetcher(`/api/confirm-reply?linkId=${encodeURIComponent(linkId)}&state=1`, { cache: "no-store", signal: AbortSignal.timeout(4_000) });
    return res.ok && ((await res.json()) as { off?: unknown }).off === true;
  } catch {
    return false;
  }
}
