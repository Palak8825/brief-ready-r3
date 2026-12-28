import type { DecisionKey, DecisionStatus, BriefDocument } from "./brief-document";
import { formatDay } from "./briefs";
import { isConfirmationReply } from "./confirmation";
import { sourceLabel } from "./conversation";
import { passagesOf, replyBase, type ReplyState } from "./reply";
import { isFreelancerLine } from "./sentences";
import { parkedKind, type BriefItem } from "./status";
import type { AnalyzeResponse } from "./types";

/**
 * "Ask your brief", the part with no AI: every line the client wrote about a
 * topic, oldest first, and what the brief says now. Also answers "what's still
 * open", "what's settled" and "what changed" from the brief itself. Pure and
 * client-safe; it reads the brief and never changes it.
 */

/** One thing the client wrote. */
export interface AskLine {
  /** Sentence id: S3, R2. */
  id: string;
  /** "S3", "V1", "SS2·L3", "R2". */
  source: string;
  text: string;
  /** The day it was added to the brief; absent when no time was saved. */
  date?: string;
  /** From their sign-off link. */
  viaLink?: boolean;
  /** The decisions the brief uses this line for. */
  about: string[];
  /** What happened to it, per decision: "replaced by R5", "waiting for you". */
  notes: Record<string, string>;
  /** Nothing in this line counts any more: struck through. */
  replaced?: boolean;
}

export type FactStatus = DecisionStatus | "Not included" | "Later";
/** What the brief says now about one decision or feature. */
export interface AskFact {
  /** "F1": how an AI answer points at it. */
  id: string;
  key: string;
  name: string;
  value: string | null;
  status: FactStatus;
  /** "Confirmed by client (Riya) · 28 Dec 2026", from the sign-off link. */
  confirmed?: string;
}

export interface AskBook {
  lines: AskLine[];
  facts: AskFact[];
  open: { text: string; key?: string }[];
  /** Decisions the client said more than one thing about. */
  changed: string[];
}

/** Values that need nothing more from the client. */
export const isSettled = (s: FactStatus) => s !== "Unclear" && s !== "Missing" && s !== "Later";

const itemKey = (i: Pick<BriefItem, "decision" | "label">) => (i.decision === "other" ? `other:${i.label.toLowerCase()}` : i.decision);

export function askBook(document: Pick<BriefDocument, "allDecisions" | "timelines">, analysis: AnalyzeResponse, replies: Pick<ReplyState, "texts" | "sentences" | "proposals" | "times">, questions: readonly { text: string; answeredIn: string | null; id: string }[], createdAt?: string): AskBook {
  const named = [...analysis.sentences, ...replies.sentences];
  const label = (id: string) => sourceLabel(named, id);
  const items = analysis.items.filter((i) => i.status !== "Rejected" && i.decision !== "project");
  const byId = new Map(items.map((i) => [i.id, i]));

  // Which reply each R line came in: replies follow the request, joined by a blank line.
  let end = replyBase(analysis);
  const ends = replies.texts.map((t) => (end += t.length + 2));
  const roundOf = (start: number) => ends.findIndex((e) => start < e) + 1;

  const lines: AskLine[] = [];
  const add = (id: string, text: string, date: string | undefined, viaLink = false) =>
    lines.push({ id, source: label(id), text: text.trim(), ...(date && { date: formatDay(date) }), ...(viaLink && { viaLink }), about: [], notes: {} });
  for (const s of analysis.sentences) if (!isFreelancerLine(s)) add(s.id, s.text, createdAt);
  for (const s of replies.sentences) {
    const round = roundOf(s.start);
    const text = replies.texts[round - 1] ?? "";
    const at = replies.times?.[round - 1] || undefined;
    if (!isConfirmationReply(text)) {
      add(s.id, s.text, at);
      continue;
    }
    // A sign-off reply repeats our own labels: only the words the client typed are theirs.
    const typed = replies.proposals.find((p) => p.sentenceId === s.id && p.confirmation && p.confirmation.action !== "confirm");
    if (typed) add(s.id, typed.quote, at, true);
  }
  const lineOf = new Map(lines.map((l) => [l.id, l]));

  const uses = (sentenceId: string, key: string, note?: string) => {
    const line = lineOf.get(sentenceId);
    if (!line) return;
    if (!line.about.includes(key)) line.about.push(key);
    if (note && !line.notes[key]) line.notes[key] = note;
  };
  const keysOf = (i: BriefItem) => [itemKey(i), ...(i.fulfilment?.length ? ["fulfilment"] : [])];
  for (const i of items) {
    const by = i.supersededBy ? byId.get(i.supersededBy) : undefined;
    // "We don't want online payments, we'll take cash": one half can be replaced while the other still counts.
    const stillUsed = items.some((o) => o.sentenceId === i.sentenceId && itemKey(o) === itemKey(i) && o.status !== "Superseded");
    const note = i.status === "Superseded" ? `${stillUsed ? "partly " : ""}replaced${by ? ` by ${label(by.sentenceId)}` : ""}` : undefined;
    for (const key of keysOf(i)) {
      uses(i.sentenceId, key, note);
      for (const again of i.also ?? []) uses(again.sentenceId, key);
    }
  }
  for (const l of lines) {
    const said = items.filter((i) => i.sentenceId === l.id);
    if (said.length > 0 && said.every((i) => i.status === "Superseded")) l.replaced = true;
  }
  const STATE: Partial<Record<string, string>> = { pending: "waiting for you", rejected: "rejected by you", kept_original: "you kept the original", kept_open: "kept open" };
  for (const p of replies.proposals) for (const x of passagesOf(p)) uses(x.sentenceId, itemKey(p), STATE[p.state]);

  const facts: AskFact[] = [];
  const fact = (f: Omit<AskFact, "id">) => facts.push({ id: `F${facts.length + 1}`, ...f });
  for (const row of document.allDecisions) {
    const link = document.timelines.find((t) => t.key === row.key)?.steps.findLast((s) => s.confirmed);
    fact({
      key: row.key,
      name: row.name,
      value: row.value,
      status: row.status,
      ...(link && isSettled(row.status) && { confirmed: `${link.note[0].toUpperCase()}${link.note.slice(1)}${link.date ? ` · ${link.date}` : ""}` }),
    });
  }
  // A settled feature is a deliverable, not a decision row: it is part of what the brief says too.
  const known = new Set(facts.map((f) => f.key));
  for (const i of items) {
    if (i.status === "Superseded" || known.has(itemKey(i)) || known.has(i.decision)) continue;
    const status: FactStatus = i.status === "OutOfScope" ? "Not included" : i.status === "Confirmed" ? (i.decidedValue ? "Decided by you" : i.settledByYou ? "Settled by you" : "Settled") : parkedKind(i) === "deferred" ? "Later" : "Unclear";
    fact({ key: itemKey(i), name: i.label, value: i.decidedValue ?? `“${i.quote}”`, status });
  }

  const asked = new Map(analysis.questions.map((q) => [q.id, q.decision]));
  const open = questions.filter((q) => !q.answeredIn).map((q) => ({ text: q.text, ...(asked.get(q.id) && { key: asked.get(q.id) as string }) }));
  const changed = document.timelines.filter((t) => t.steps.some((s) => s.replaced)).map((t) => t.key as string);
  return { lines, facts, open, changed };
}

/** Each topic, in the words people use for it: English and Hinglish. */
const TOPICS: [DecisionKey | "online_ordering" | "blog" | "analytics", RegExp][] = [
  ["payment", /\b(?:pay|pays|paid|paying|payments?|upi|gpay|phonepe|paytm|cod|cash|cards?|razorpay|cashfree|gateway|net\s?banking)\b/i],
  ["launch_date", /\b(?:launch\w*|deadline|go(?:es|ing)?\s+live|live|due|delivery\s+date|dates?|timeline|asap|urgent|jaldi|kab\s+tak|republic\s+day|diwali|christmas|holi|eid|new\s+year)\b/i],
  ["budget", /\b(?:budget|price\s+range|cost|quote|kharcha|paise|rupees|lakhs?)\b|₹/i],
  ["pages", /\b(?:pages?|screens|sections|menu|gallery|about\s+us)\b/i],
  ["visual_style", /\b(?:style|look|looks|design|theme|feel|vibe|modern|minimal)\b/i],
  ["domain_hosting", /\b(?:domain|hosting|url)\b/i],
  ["content_owner", /\b(?:content|photos?|pictures?|images?|copywriting)\b/i],
  ["fulfilment", /\b(?:pick\s?up|deliver(?:y|ies|ed)?|shipping|courier)\b/i],
  ["delivery_area", /\b(?:delivery\s+area|areas?|pin\s?codes?)\b/i],
  ["order_handling", /\b(?:notif\w+|order\s+(?:alerts?|handling|messages?))\b/i],
  ["online_ordering", /\b(?:order(?:s|ing)?|shop|cart|checkout)\b/i],
  ["approval", /\b(?:approv\w+|final\s+say|sign[\s-]?off)\b/i],
  ["done_criteria", /\b(?:done|finished|complete|success)\b/i],
  ["blog", /\bblogs?\b/i],
  ["analytics", /\banalytics\b/i],
  ["platforms", /\b(?:android|ios|iphone|platforms?)\b/i],
  ["user_accounts", /\b(?:log\s?in|sign\s?up|accounts?|otp)\b/i],
  ["notifications", /\bnotifications?\b/i],
  ["offline_mode", /\boffline\b/i],
  ["admin_panel", /\badmin\b/i],
  ["core_screens", /\bscreens?\b/i],
  ["colours", /\bcolou?rs?\b/i],
  ["typography", /\b(?:fonts?|typography|lettering)\b/i],
  ["file_formats", /\b(?:formats?|png|svg|pdf)\b/i],
  ["logo_deliverables", /\b(?:versions?|icon)\b/i],
  ["revision_rounds", /\b(?:revisions?|rounds?)\b/i],
  ["usage_rights", /\b(?:rights|ownership|source\s+files?)\b/i],
];

/**
 * What a question asks for when it doesn't name the topic: "in a hurry" is the
 * launch date, "how much money" the budget. Read in the question only: in the
 * client's lines "when" and "soon" mean anything.
 */
const HINTS: [DecisionKey, RegExp][] = [
  ["launch_date", /\b(?:hurry|hurried|rush\w*|urgen\w+|soon(?:er)?|fast|quick(?:ly)?|early|earlier|late(?:r|st)?|when|time|days|weeks|months|kab|jaldi)\b/i],
  ["budget", /\b(?:money|price[sd]?|pric(?:e|ing)|cheap\w*|expensive|afford\w*|spend\w*|how\s+much|kitn[aei]|paisa)\b/i],
  ["approval", /\b(?:who\s+decides|decision\s+maker|boss)\b/i],
];

/** Words of a question, not of its topic. */
const ASKING = new Set(
  "a an and any about above after again agree agreed all also am are as ask asked at be been before but by can client client's clients confirm confirmed could decide decided did didn't do does don't for from give given had has have he her hers him his how i if in is it its just know last let me mention mentioned more my need needs no not of on or our please project said say saying says she should show so some still summarise summarize tell than that the their them then there they they're this to up us want wanted wants was we were what what's when where whether which who whom why will with work would yes yet you your kya kab kaun kaise kitna hai hain ka ki ke ko se mein ne bola kaha client ne".split(" "),
);
const words = (s: string) => s.toLowerCase().replace(/[’]/g, "'").match(/[\p{L}\p{N}][\p{L}\p{N}'₹]*/gu) ?? [];
/** The words a question is about: "what did they say about parking?" → parking. */
export const topicWords = (question: string) => [...new Set(words(question).filter((w) => w.length > 1 && !ASKING.has(w)))];
/** "cake" and "cakes", "book" and "booking": one word starts the other and little is added. */
const sameWord = (a: string, b: string) => {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short === long || (short.length > 2 && long === `${short}s`) || (short.length > 3 && long.startsWith(short) && long.length - short.length <= 3);
};

export interface TopicResult {
  /** "payment": as the visitor wrote it. */
  topic: string;
  lines: AskLine[];
  /** For each line, what happened to it on this topic. */
  notes: Record<string, string>;
  facts: AskFact[];
  /** An open question already asks about it. */
  asked: string | null;
}

/** "Cash on delivery" is about paying, not about delivery. */
const asPaying = (text: string) => text.replace(/\bcash\s+on\s+delivery\b/gi, "cash");
const isAbout = (re: RegExp, text: string) => re.test(asPaying(text));

/** Every line about a topic, in the order it was said, and what the brief says now. */
export function searchBook(book: AskBook, question: string): TopicResult {
  const about = topicWords(question);
  const topics = TOPICS.filter(([, re]) => isAbout(re, question));
  const wanted = topicWords(asPaying(question));
  // Only when no topic is named: "when should customers pay?" is about paying.
  const hinted = topics.length === 0 ? HINTS.filter(([, re]) => re.test(question)).map(([k]) => k as string) : [];
  const asks = new Set<string>([...topics.map(([k]) => k as string), ...hinted]);
  const keys = new Set<string>(asks);
  const has = (text: string) => {
    const said = words(asPaying(text));
    return wanted.some((w) => w.length > 2 && said.some((s) => sameWord(w, s)));
  };
  for (const f of book.facts) if (has(f.name)) keys.add(f.key);
  const lines = book.lines.filter((l) => l.about.some((k) => keys.has(k)) || topics.some(([, re]) => isAbout(re, l.text)) || has(l.text));
  // Lines found by their words alone say which decision or feature they are used for.
  if (keys.size === 0) for (const l of lines) for (const k of l.about) keys.add(k);
  const notes: Record<string, string> = {};
  for (const l of lines) {
    const note = Object.entries(l.notes).find(([k]) => keys.has(k))?.[1];
    if (note) notes[l.id] = note;
  }
  return {
    topic: about.join(" ") || question.trim(),
    lines,
    notes,
    facts: book.facts.filter((f) => keys.has(f.key) && (f.status !== "Missing" || asks.has(f.key))),
    asked: book.open.find((q) => q.key && keys.has(q.key))?.text ?? null,
  };
}

/** "Add a question about it": worded like the app's own, so the Hinglish message has it too. */
export const questionAbout = (topic: string) => `Could you tell me a bit more about ${topic.slice(0, 60).trim()}?`;

export type AskPlan = "open" | "settled" | "changed" | "search" | "ai";
const OPEN = /\b(?:still\s+(?:open|missing|unclear|need|pending)|what(?:'s|\s+is|\s+are)?\s+(?:open|missing|unclear|pending|left|the\s+open)|open\s+questions?|blockers?|kya\s+baaki|baaki\s+hai)\b/i;
const SETTLED = /\b(?:summar\w+|what(?:'s|\s+is|\s+has\s+been)\s+(?:settled|confirmed|agreed|decided|final)|everything\s+settled)\b/i;
const CHANGED = /\b(?:chang(?:e|es|ed)|changed\s+(?:their|his|her)\s+mind|different\s+(?:from|now))\b/i;
const SAID = /\b(?:sa(?:y|ys|id)|mention(?:ed|s)?|told|wrote|bola|kaha)\b/i;
const QUESTION_FORM = /\?\s*$|^\s*(?:what|when|who|which|where|why|how|did|does|do|is|are|was|were|has|have|can|could|will|would|should|kya|kab|kaun|kaise)\b/i;

/** Who answers: the brief itself whenever it can. Only a real question about meaning goes to the AI. */
export function planFor(question: string): AskPlan {
  const q = question.replace(/[’]/g, "'");
  const topical = TOPICS.some(([, re]) => re.test(q));
  if (!topical && OPEN.test(q)) return "open";
  if (!topical && SETTLED.test(q)) return "settled";
  if (!topical && CHANGED.test(q)) return "changed";
  if (!QUESTION_FORM.test(q)) return "search";
  // "What did the client say about payment?" asks for the lines themselves.
  if (SAID.test(q) && /\babout\b/i.test(q) && topicWords(q).length <= 3) return "search";
  return "ai";
}

/** Beside a line whose answer you haven't accepted: what the AI is told, and the only thing that lets it say "waiting". */
export const NOT_ACCEPTED = "newer answer, not accepted by the freelancer yet";

/** What is sent for an AI answer: the client's lines, what the brief says and what is open. Never your notes, names or links. */
export function askRequestOf(book: AskBook, question: string) {
  return {
    question: question.trim(),
    lines: book.lines.map(({ id, text, notes }) => {
      const note = [...new Set(Object.values(notes))].map((n) => (n === "waiting for you" ? NOT_ACCEPTED : n)).join("; ");
      return { id, text, ...(note && { note }) };
    }),
    facts: book.facts.map(({ id, name, value, status, confirmed }) => ({ id, name, value: [value, confirmed && `(${confirmed})`].filter(Boolean).join(" ") || null, status })),
    open: book.open.map((q) => q.text),
  };
}
