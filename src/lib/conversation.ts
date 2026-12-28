import type { Sentence } from "./sentences";
import { parsePrefix } from "./speakers";

/**
 * Round 3 · mixed conversations. Pure and client-safe.
 *
 * Voice notes (transcribed), up to 3 chat screenshots (read one by one), a
 * WhatsApp chat export and typed text become one ordered list of messages. Each message keeps where it
 * came from: V1 (voice note 1), SS2·L3 (screenshot 2, line 3), WA·L12 (message
 * 12 of the export), T4 (typed line 4). The freelancer checks and fixes the list ("Check the conversation"),
 * then it is sent as plain chat text through the existing pipeline; the
 * sentences that come back are mapped to their source by offset, so evidence
 * shows "V1" or "SS2·L3" instead of an S-number.
 */

export type ConversationSpeaker = "client" | "you";
export type SourceKind = "voice" | "screenshot" | "whatsapp" | "text";

export interface ConversationMessage {
  /** Stable within one conversation: "V1", "SS2·L3", "T4" (the source), unique. */
  id: string;
  speaker: ConversationSpeaker;
  text: string;
  /** Where it came from, as shown on evidence: "V1", "SS2·L3", "T4". */
  source: string;
  kind: SourceKind;
  /** When it was sent, where the source says so (a WhatsApp export): "2026-12-28T22:14". */
  at?: string;
  /** Position in the conversation, from 0. */
  order: number;
}

/** One bubble read from a screenshot. */
export interface ScreenshotBubble {
  speaker: ConversationSpeaker;
  text: string;
}

/** One message of a WhatsApp export (whatsapp-export.ts), with its number in the file. */
export interface ExportedMessage extends ScreenshotBubble {
  line: number;
  at: string;
}

export type ConversationPart =
  | { kind: "whatsapp"; messages: readonly ExportedMessage[] }
  | { kind: "voice"; transcript: string; speaker?: ConversationSpeaker }
  | { kind: "screenshot"; bubbles: readonly ScreenshotBubble[] }
  | { kind: "text"; text: string };

/** Case, accents, punctuation and spacing ignored: how two bubbles are compared. */
export function normaliseMessage(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** The previous screenshot's last bubbles that an overlapping screenshot may repeat. */
export const OVERLAP_TAIL = 8;
/** A cut-off bubble at the edge of a screenshot still matches when this much of it is shared. */
const PARTIAL_MIN_CHARS = 12;

/**
 * Same bubble? Same speaker, and the same normalised text, or one is the
 * other cut off at the screenshot's edge (the first bubble shown from its
 * end, the last from its start), when enough of it is visible to be sure.
 */
export function sameBubble(a: ScreenshotBubble, b: ScreenshotBubble): "same" | "partial" | null {
  if (a.speaker !== b.speaker) return null;
  const x = normaliseMessage(a.text);
  const y = normaliseMessage(b.text);
  if (!x || !y) return null;
  if (x === y) return "same";
  const [short, long] = x.length < y.length ? [x, y] : [y, x];
  if (short.length >= PARTIAL_MIN_CHARS && (long.startsWith(short) || long.endsWith(short))) return "partial";
  return null;
}

/**
 * Drops the bubbles a screenshot repeats from the one before it. Only its
 * leading run is checked, against the previous screenshot's tail: a later
 * "Ok" that happens to repeat an earlier "Ok" is a new message and is kept.
 * A cut-off bubble keeps its fuller copy. Returns the kept bubbles with
 * their 1-based line numbers in their own screenshot.
 */
export function dedupeScreenshots(shots: readonly (readonly ScreenshotBubble[])[]): { shot: number; line: number; bubble: ScreenshotBubble }[][] {
  const kept: { shot: number; line: number; bubble: ScreenshotBubble }[][] = [];
  shots.forEach((bubbles, s) => {
    const rows = bubbles.map((bubble, i) => ({ shot: s + 1, line: i + 1, bubble: { ...bubble } }));
    const previous = kept.at(-1) ?? [];
    const tail = previous.slice(-OVERLAP_TAIL);
    let drop = 0;
    let searchFrom = 0;
    while (drop < rows.length) {
      const row = rows[drop];
      // In order: the repeated bubbles follow each other in the tail too.
      let found = -1;
      let kind: "same" | "partial" | null = null;
      for (let t = searchFrom; t < tail.length; t++) {
        kind = sameBubble(tail[t].bubble, row.bubble);
        if (kind) {
          found = t;
          break;
        }
      }
      if (found === -1) break;
      // Keep the fuller text of a cut-off bubble, in its first place.
      if (kind === "partial" && row.bubble.text.length > tail[found].bubble.text.length) tail[found].bubble.text = row.bubble.text;
      searchFrom = found + 1;
      drop++;
    }
    kept.push(rows.slice(drop));
  });
  return kept;
}

/** "You: …" / "Me: …" is yours; any other "Name: …" or no name is the client's. */
function typedLine(line: string): { speaker: ConversationSpeaker; text: string } {
  const { name, contentAt } = parsePrefix(line);
  if (!name) return { speaker: "client", text: line.trim() };
  const speaker = /^(?:you|me)$/i.test(name) ? "you" : "client";
  return { speaker, text: line.slice(contentAt).trim() };
}

const oneLine = (text: string) => text.replace(/\s*\n\s*/g, " ").replace(/\s+/g, " ").trim();

/**
 * One ordered conversation from the parts, in the order given (screenshots
 * in upload order, voice notes and typed text where the user put them).
 * Overlapping screenshots are deduplicated; empty messages are dropped.
 */
export function buildConversation(parts: readonly ConversationPart[]): ConversationMessage[] {
  const shots = parts.filter((p): p is Extract<ConversationPart, { kind: "screenshot" }> => p.kind === "screenshot").map((p) => p.bubbles);
  const deduped = dedupeScreenshots(shots);
  const messages: Omit<ConversationMessage, "order">[] = [];
  let voice = 0;
  let shot = 0;
  let typed = 0;
  for (const part of parts) {
    if (part.kind === "voice") {
      voice++;
      const text = oneLine(part.transcript);
      if (text) messages.push({ id: `V${voice}`, source: `V${voice}`, kind: "voice", speaker: part.speaker ?? "client", text });
    } else if (part.kind === "screenshot") {
      for (const row of deduped[shot]) {
        const text = oneLine(row.bubble.text);
        const source = `SS${row.shot}·L${row.line}`;
        if (text) messages.push({ id: source, source, kind: "screenshot", speaker: row.bubble.speaker, text });
      }
      shot++;
    } else if (part.kind === "whatsapp") {
      for (const m of part.messages) {
        const text = oneLine(m.text);
        const source = `WA·L${m.line}`;
        if (text) messages.push({ id: source, source, kind: "whatsapp", speaker: m.speaker, text, at: m.at });
      }
    } else {
      for (const raw of part.text.split("\n")) {
        if (!raw.trim()) continue;
        typed++;
        const { speaker, text } = typedLine(raw);
        if (text) messages.push({ id: `T${typed}`, source: `T${typed}`, kind: "text", speaker, text });
      }
    }
  }
  return messages.map((m, order) => ({ ...m, order }));
}

// ---------------------------------------------------------------- editing ("Check the conversation")

export type ConversationEdit =
  | { type: "text"; id: string; text: string }
  | { type: "flip"; id: string }
  | { type: "move"; id: string; by: -1 | 1 }
  | { type: "delete"; id: string }
  /** "Undo" after a delete: the message back where it was. */
  | { type: "restore"; id: string; message: ConversationMessage };

/** The list after one edit; order numbers follow the new positions. Sources never change. */
export function editConversation(messages: readonly ConversationMessage[], edit: ConversationEdit): ConversationMessage[] {
  const at = messages.findIndex((m) => m.id === edit.id);
  if (edit.type === "restore") {
    if (at !== -1) return [...messages];
    const back = [...messages];
    back.splice(Math.min(edit.message.order, back.length), 0, edit.message);
    return back.map((m, order) => ({ ...m, order }));
  }
  if (at === -1) return [...messages];
  let next = [...messages];
  if (edit.type === "text") next[at] = { ...next[at], text: oneLine(edit.text) };
  if (edit.type === "flip") next[at] = { ...next[at], speaker: next[at].speaker === "client" ? "you" : "client" };
  if (edit.type === "delete") next.splice(at, 1);
  if (edit.type === "move") {
    const to = at + edit.by;
    if (to < 0 || to >= next.length) return [...messages];
    [next[at], next[to]] = [next[to], next[at]];
  }
  next = next.filter((m) => edit.type !== "text" || m.id !== edit.id || m.text);
  return next.map((m, order) => ({ ...m, order }));
}

// ---------------------------------------------------------------- into the pipeline and back

/** The name the client's lines carry in the chat text: never "You" or "Me". */
export const CLIENT_NAME = "Client";

/**
 * The text sent to the existing pipeline, one message per line, and where
 * each message sits in it. With any of your lines it is a chat ("Client: …" /
 * "You: …"), so your lines are context only; with only the client's lines it
 * is their words, one message per line, exactly as plain text.
 */
export function conversationText(messages: readonly ConversationMessage[]): { text: string; spans: { source: string; start: number; end: number }[] } {
  const chat = messages.some((m) => m.speaker === "you");
  const spans: { source: string; start: number; end: number }[] = [];
  let text = "";
  for (const m of messages) {
    if (text) text += "\n";
    const prefix = chat ? `${m.speaker === "you" ? "You" : CLIENT_NAME}: ` : "";
    const start = text.length + prefix.length;
    text += prefix + m.text;
    spans.push({ source: m.source, start, end: text.length });
  }
  return { text, spans };
}

/** Each sentence with the source of the message it came from (by offset into the conversation text). */
export function labelSentences<T extends Sentence>(sentences: readonly T[], spans: readonly { source: string; start: number; end: number }[]): T[] {
  return sentences.map((s) => {
    const span = spans.find((x) => s.start >= x.start && s.start < x.end);
    return span ? { ...s, source: span.source } : s;
  });
}

/** "V1" for a sentence from a voice note; its S-number otherwise. */
export function sourceLabel(sentences: readonly Pick<Sentence, "id" | "source">[] | undefined, id: string): string {
  return sentences?.find((s) => s.id === id)?.source ?? id;
}

/** Replaces every S- or R-number in app-written text (sources, reasons) with its source label. Quoted client words are left as they are. */
export function relabel(text: string, sentences: readonly Pick<Sentence, "id" | "source">[] | undefined): string {
  if (!sentences?.some((s) => s.source)) return text;
  return text.replace(/“[^”]*”|\b[SR]\d+\b/g, (x) => (x.startsWith("“") ? x : sourceLabel(sentences, x)));
}

/** What dedupeScreenshots dropped: the bubbles a screenshot repeated from the one before it. */
export function repeatedMessages(parts: readonly ConversationPart[]): { source: string; text: string }[] {
  const shots = parts.flatMap((p) => (p.kind === "screenshot" ? [p.bubbles] : []));
  const kept = dedupeScreenshots(shots);
  return shots.flatMap((bubbles, s) => bubbles.slice(0, bubbles.length - kept[s].length).map((b, i) => ({ source: `SS${s + 1}·L${i + 1}`, text: oneLine(b.text) })));
}

/**
 * The checked list after something more was added: `edited` as the freelancer
 * left it, then the messages of `all` that weren't in the list it came from
 * (`knownIds`), so fixes, order and deletions are kept.
 */
export function extendConversation(edited: readonly ConversationMessage[], knownIds: readonly string[], all: readonly ConversationMessage[]): ConversationMessage[] {
  return [...edited, ...all.filter((m) => !knownIds.includes(m.id))].map((m, order) => ({ ...m, order }));
}

/** A conversation with every source kind listed once: "1 voice note · 3 screenshots · 2 typed lines". */
export function conversationSummary(messages: readonly ConversationMessage[]): string {
  const voice = new Set(messages.filter((m) => m.kind === "voice").map((m) => m.source)).size;
  const shots = new Set(messages.filter((m) => m.kind === "screenshot").map((m) => m.source.split("·")[0])).size;
  const chat = messages.filter((m) => m.kind === "whatsapp").length;
  const typed = messages.filter((m) => m.kind === "text").length;
  const parts: string[] = [];
  if (voice) parts.push(`${voice} voice note${voice === 1 ? "" : "s"}`);
  if (shots) parts.push(`${shots} screenshot${shots === 1 ? "" : "s"}`);
  if (chat) parts.push(`${chat} WhatsApp message${chat === 1 ? "" : "s"}`);
  if (typed) parts.push(`${typed} typed line${typed === 1 ? "" : "s"}`);
  return parts.join(" · ");
}
