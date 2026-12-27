import type { ExportedMessage } from "./conversation";
import { CLIENT_NAME } from "./conversation";

/**
 * WhatsApp's own "Export chat" file (without media), read in the browser:
 *   Android  28/12/26, 10:14 pm - Riya: Online payments chahiye
 *   iPhone   [28/12/26, 10:14:05 PM] Riya: Online payments chahiye
 * 12 or 24 hour clock, messages over several lines, day or month first.
 * Photos, voice notes, deleted messages and WhatsApp's own notices are left
 * out and counted. The names are shown so you can say who the client is; they
 * never go into the text that is analysed.
 */

/** Android shares a .txt, an iPhone a .zip with the .txt inside (whatsapp-zip.ts). */
export const CHAT_ACCEPT = ".zip,.txt,application/zip,text/plain";
export const MAX_EXPORT_BYTES = 5 * 1024 * 1024;
/** Room for the chat inside one analysis (4,000 characters in all): the latest messages are kept. */
export const MAX_EXPORT_CHARS = 3500;

export const EXPORT_ERRORS = {
  zip: "That .zip couldn’t be opened. Export the chat again “Without media”, or unzip it and add the .txt file.",
  zip_no_chat: "There is no WhatsApp chat in that .zip. In WhatsApp: open the chat, Export chat, “Without media”.",
  too_large: "That chat file is over 5 MB. Export a shorter chat.",
  not_whatsapp: "That doesn’t look like a WhatsApp chat export. In WhatsApp: open the chat, Export chat, “Without media”.",
  empty: "There are no written messages in that chat file.",
  second: "One WhatsApp chat at a time. Remove the one you added first.",
} as const;

export interface ChatMessage {
  name: string;
  text: string;
  /** Local time as written in the file: "2026-12-28T22:14". */
  at: string;
}

export interface WhatsAppExport {
  messages: ChatMessage[];
  /** Everyone who wrote something, most messages first. */
  names: string[];
  /** Photos, voice notes, stickers, calls and deleted messages: not in the file, so not read. */
  skipped: number;
}

const START = /^\[?(\d{1,4})[/.-](\d{1,2})[/.-](\d{2,4}),?\s+(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?\s*([ap]\.?\s?m\.?)?(?:\]\s*|\s+-\s+)(.*)$/i;
const NOT_TEXT =
  /^(?:<?media omitted>?|<attached: .+>|(?:image|video|audio|voice message|sticker|gif|document|contact card|video note) omitted|.*\bdocument omitted|this message was deleted\.?|you deleted this message\.?|null|(?:missed |silenced )?(?:voice|video) call(?:,.*|\. .*|\d.*)?|waiting for this message.*|(?:live )?location(?: shared)?: https?:\S+|messages and calls are end-to-end encrypted.*)$/i;
const ATTACHED = /^\S.*\.\w{2,5} \(file attached\)$/i;

const pad = (n: number) => String(n).padStart(2, "0");

export function parseWhatsAppExport(raw: string): WhatsAppExport | null {
  // Direction marks and narrow spaces that WhatsApp puts around names and times.
  const lines = raw.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "").replace(/[\u202f\u00a0]/g, " ").split(/\r?\n/);
  const rows: { date: [number, number, number]; time: string; rest: string }[] = [];
  let before = 0;
  for (const line of lines) {
    const m = START.exec(line);
    if (!m) {
      const last = rows.at(-1);
      if (last) last.rest += `\n${line}`;
      else if (line.trim()) before++;
      continue;
    }
    const half = m[6]?.[0].toLowerCase();
    let hour = Number(m[4]);
    if (half === "p" && hour < 12) hour += 12;
    if (half === "a" && hour === 12) hour = 0;
    if (hour > 23 || Number(m[5]) > 59) continue;
    rows.push({ date: [Number(m[1]), Number(m[2]), Number(m[3])], time: `${pad(hour)}:${m[5]}`, rest: m[7] });
  }
  if (rows.length === 0 || before > rows.length) return null;

  // 28/12 or 12/28: whichever the whole file allows; day first when both do.
  const monthFirst = rows.some((r) => r.date[1] > 12) && !rows.some((r) => r.date[0] > 12);
  const isoDay = ([a, b, c]: [number, number, number]) => {
    const [y, mo, d] = a > 31 ? [a, b, c] : monthFirst ? [c, a, b] : [c, b, a];
    return `${y < 100 ? 2000 + y : y}-${pad(mo)}-${pad(d)}`;
  };

  let skipped = 0;
  const messages: ChatMessage[] = [];
  for (const r of rows) {
    const m = /^([^:\n]{1,60}): ?([\s\S]*)$/.exec(r.rest);
    // No name: WhatsApp's own notice ("Riya joined").
    if (!m) continue;
    const kept = m[2]
      .replace(/<this message was edited>/gi, "")
      .split("\n")
      .filter((l) => !NOT_TEXT.test(l.trim()) && !ATTACHED.test(l.trim()));
    const text = kept.join("\n").trim();
    if (text) messages.push({ name: m[1].trim(), text, at: `${isoDay(r.date)}T${r.time}` });
    else if (!/end-to-end encrypted/i.test(m[2])) skipped++;
  }
  const count = new Map<string, number>();
  for (const m of messages) count.set(m.name, (count.get(m.name) ?? 0) + 1);
  // The file's order is kept for messages sent in the same minute.
  messages.sort((a, b) => a.at.localeCompare(b.at));
  return { messages, names: [...count.keys()].sort((a, b) => count.get(b)! - count.get(a)!), skipped };
}

/**
 * The chat with its client named: everyone else's messages are context only.
 * A long chat keeps its latest messages, whole; `left` says how many earlier
 * ones were left out.
 */
export function exportedMessages(chat: WhatsAppExport, client: string, room: number = MAX_EXPORT_CHARS): { messages: ExportedMessage[]; left: number } {
  const all = chat.messages.map((m, i): ExportedMessage => ({ line: i + 1, at: m.at, text: m.text.replace(/\s+/g, " "), speaker: m.name === client ? "client" : "you" }));
  let used = 0;
  let from = all.length;
  while (from > 0 && used + all[from - 1].text.length + CLIENT_NAME.length + 3 <= room) {
    from--;
    used += all[from].text.length + CLIENT_NAME.length + 3;
  }
  return { messages: all.slice(from), left: from };
}

/** "28 Dec, 22:14", as in the file. */
export function sentAt(at: string): string {
  const [day, time] = at.split("T");
  return `${new Date(`${day}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}, ${time}`;
}
