import { CONFIRM_PATH, linkExpiry, type ConfirmShare } from "./confirmation";
import { formatDay } from "./briefs";

/**
 * Two days without an answer: BriefReady suggests a reminder and writes it.
 * It never sends one. The message carries the same link, so whatever the
 * client already marked on their phone is still there.
 */
export const REMIND_AFTER_MS = 48 * 60 * 60 * 1000;

export type ReminderLanguage = "English" | "Hinglish";
export const REMINDER_LANGUAGES: readonly ReminderLanguage[] = ["English", "Hinglish"];

export interface Reminder {
  /** "No reply yet" / "Seen but no reply yet". */
  line: string;
  /** The link's fragment, with its id: the same link as before. */
  fragment: string;
  /** "4 Jan 2027": the last day the link works. */
  until: string;
}

/** The latest link is two days old and unanswered; null otherwise, and for a link this browser can't rebuild. */
export function reminderFor(shares: readonly ConfirmShare[], now: number = Date.now()): Reminder | null {
  const last = shares.at(-1);
  if (!last?.linkId || !last.fragment || last.revokedAt || last.receivedAt) return null;
  if (now - Date.parse(last.sentAt) < REMIND_AFTER_MS || now >= linkExpiry(last.sentAt)) return null;
  return { line: last.seenAt ? "Seen but no reply yet" : "No reply yet", fragment: `${last.fragment}.${last.linkId}`, until: formatDay(new Date(linkExpiry(last.sentAt)).toISOString()) };
}

export function reminderMessage(r: Pick<Reminder, "fragment" | "until">, language: ReminderLanguage, origin: string): string {
  const url = `${origin}${CONFIRM_PATH}#${r.fragment}`;
  return language === "English"
    ? `Hi, a small reminder: could you check the summary of what we agreed? It takes about 2 minutes. The link works until ${r.until}.\n${url}`
    : `Hi, ek chhota sa reminder: humne jo decide kiya tha uska summary ek baar check kar lijiye? 2 minute lagenge. Link ${r.until} tak chalega.\n${url}`;
}
