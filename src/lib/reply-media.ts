import { dedupeScreenshots, normaliseMessage, type ScreenshotBubble } from "./conversation";
import { splitSentences, type Sentence } from "./sentences";

/**
 * A client's reply that came as a voice note or a chat screenshot, as text
 * for the reply box. Only the client's words go in: your own messages are
 * never an answer, and what the brief already read is not read twice.
 */

export interface ReplyLines {
  /** The client's new messages, in order. */
  lines: string[];
  /** Where each of those lines is: its screenshot, counted in this reply, and its line there. */
  at: { shot: number; line: number }[];
  /** Your own messages in the screenshot: left out. */
  yours: string[];
  /** The client's messages the brief already has: left out. */
  known: string[];
}

/** Shorter messages ("Yes", "Cash only") can be a new answer in the same words. */
const MIN_KNOWN_WORDS = 3;
const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

/**
 * The client's new messages in the screenshots just added. `earlier` holds
 * the ones added to this reply before, so an overlap is dropped;
 * `alreadyRead` the client's sentences the brief was made from.
 */
export function linesFromScreenshots(
  added: readonly (readonly ScreenshotBubble[])[],
  earlier: readonly (readonly ScreenshotBubble[])[],
  alreadyRead: readonly string[],
): ReplyLines {
  const read = new Set(alreadyRead.map(normaliseMessage));
  const isKnown = (text: string) => {
    if (normaliseMessage(text).split(" ").length < MIN_KNOWN_WORDS) return false;
    const parts = splitSentences(text).map((s) => normaliseMessage(s.text)).filter(Boolean);
    return parts.length > 0 && parts.every((p) => read.has(p));
  };
  const out: ReplyLines = { lines: [], at: [], yours: [], known: [] };
  for (const { bubble, shot, line } of dedupeScreenshots([...earlier, ...added]).slice(earlier.length).flat()) {
    const text = oneLine(bubble.text);
    if (!text) continue;
    if (bubble.speaker === "you") out.yours.push(text);
    else if (isKnown(text)) out.known.push(text);
    else {
      out.lines.push(text);
      out.at.push({ shot, line });
    }
  }
  return out;
}

/** Added below what the box already holds: nothing typed or pasted is lost. */
export const appendReply = (box: string, lines: readonly string[]) => [box.trimEnd(), ...lines].filter(Boolean).join("\n");

const messages = (n: number) => `${n} message${n === 1 ? "" : "s"}`;

/** "2 messages from the client · 1 of yours left out · 1 already in the brief left out" */
export function screenshotDetail({ lines, yours, known }: Pick<ReplyLines, "lines" | "yours" | "known">): string {
  return [
    lines.length ? `${messages(lines.length)} from the client` : "nothing new from the client",
    yours.length && `${yours.length} of yours left out`,
    known.length && `${known.length} already in the brief left out`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Words read from a voice note ("V2") or one message of a screenshot ("SS4·L2"), as they went into the reply box. */
export interface ReplySource {
  source: string;
  text: string;
}

/** How many voice notes and screenshots the brief already names: the next reply's go on from there. */
export function usedSources(sentences: readonly Pick<Sentence, "source">[]): { voice: number; shots: number } {
  const highest = (re: RegExp) => Math.max(0, ...sentences.map((s) => Number(re.exec(s.source ?? "")?.[1] ?? 0)));
  return { voice: highest(/^V(\d+)$/), shots: highest(/^SS(\d+)/) };
}

/** A small fix keeps the source ("bakry" to "bakery"); fewer words than this must match exactly. */
const MIN_FIXED_WORDS = 4;
const MIN_SHARED = 0.7;
/** Changing one of these changes what was said, so it is no small fix. */
const MEANING = /^(?:\p{N}+\p{L}*|not?|never|none|without|dont|don|doesnt|doesn|wont|won|cant|cannot|isnt|isn|nahi|nahin|nai|mat|na|bina)$/u;
const meaning = (words: readonly string[]) => words.filter((w) => MEANING.test(w)).join(" ");

/** The most words the two have in common, in order. */
function shared(a: readonly string[], b: readonly string[]): number {
  let row = new Array<number>(b.length + 1).fill(0);
  for (const x of a) {
    const next = [0];
    for (let j = 0; j < b.length; j++) next.push(x === b[j] ? row[j] + 1 : Math.max(row[j + 1], next[j]));
    row = next;
  }
  return row[b.length];
}

/** Is this sentence a small fix of that one, or a longer part of it with nothing that matters cut off? */
function isFixOf(words: readonly string[], from: readonly string[]): boolean {
  if (words.length < MIN_FIXED_WORDS || meaning(words) !== meaning(from)) return false;
  const same = shared(words, from);
  return same === words.length || same >= Math.max(words.length, from.length) * MIN_SHARED;
}

/**
 * The reply's sentences, each with the voice note or screenshot line its
 * words came from. What was typed, or rewritten, keeps its R-number: a source
 * is only named for words that are in it.
 */
export function labelReply<T extends Pick<Sentence, "text" | "source">>(sentences: readonly T[], sources: readonly ReplySource[]): T[] {
  const read = sources.flatMap(({ source, text }) => splitSentences(text).map((s) => ({ source, text: normaliseMessage(s.text) })));
  const texts = sentences.map((s) => normaliseMessage(s.text));
  return sentences.map((s, i) => {
    const text = texts[i];
    if (!text) return s;
    const same = read.filter((r) => r.text === text);
    // "Yes" typed and "Yes" in the screenshot: no telling which is which, so neither is named.
    if (same.length > 0 && texts.filter((t) => t === text).length > same.length) return s;
    const found = same[texts.slice(0, i).filter((t) => t === text).length] ?? read.find((r) => isFixOf(text.split(" "), r.text.split(" ")));
    return found ? { ...s, source: found.source } : s;
  });
}
