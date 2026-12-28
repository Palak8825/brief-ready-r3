import { relabel, sourceLabel } from "./conversation";
import { DECISION_LABELS, EMPTY_EDITS, lineItemId, projectName, type BriefDoc, type BriefEdits, type DocLine, type DocQuestion } from "./brief-doc";
import type { ChecklistDecision, ChecklistRow } from "./checklist";
import { formatIsoDate, primaryReason } from "./copy";
import { limitWord } from "./launch-range";
import type { Sentence } from "./sentences";
import { wordsOf } from "./one-item";
import { markedLines } from "./reply-lines";
import { lowerFirst, shownValue, upperFirst } from "./shown-value";
import { itemSources, parkedKind, type BriefItem, type FulfilmentMode } from "./status";
import type { AnalyzeResponse } from "./types";
import { TYPE_CORE, typeDecisionName, typeOf, type ProjectType } from "./project-type";
import type { AgreementRecord } from "./agreement";
import type { ChangeRow, ChangeTable } from "./changes";
import { buildTimelines, changedTimelines, stepLine, type DecisionTimeline, type TimelineInput } from "./decision-timeline";
import { SUGGESTION_DETAIL, usedSuggestions } from "./suggestions";

/**
 * The Brief tab as ONE project document. A view over the brief state: the
 * analysis (with accepted replies), the editable brief (BriefDoc) and the
 * edits. Nothing is copied or stored here. The screen renders this structure,
 * and Copy brief, Download .md and Download PDF all come from it, so every
 * section, label and edit is the same in all of them.
 */

/** Where a line or a decision's value comes from. Shown the same on screen and in every export. */
export type Provenance = "Settled" | "Settled by you" | "Set by you" | "Decided by you" | "Added by you";
export type DecisionStatus = Provenance | "Unclear" | "Missing";
/** The summary's own tag, once you edit it. */
export const SUMMARY_EDITED = "Edited by you";
/** A decision nobody gave a value for: exactly this text, with the Missing chip beside it (screen, Copy, PDF, .md). */
export const NO_VALUE = "To be confirmed";

/** The sections, in order on screen and in every export. Empty additions and notes are left out of exports. */
export const DOCUMENT_SECTIONS = [
  ["summary", "Summary"],
  ["decisions", "Decisions"],
  ["deliverables", "Deliverables"],
  ["scope", "Scope and pending items"],
  ["additions", "Your additions · not from the client"],
  ["questions", "Open questions"],
  ["notes", "Your notes"],
  ["original", "Original request"],
] as const;
export type DocumentSection = (typeof DOCUMENT_SECTIONS)[number][0];
export const SECTION_TITLE = Object.fromEntries(DOCUMENT_SECTIONS) as Record<DocumentSection, string>;

/** The scope section's parts, in order. */
export const NOT_INCLUDED = "Not included in this agreement";
export const NOT_INCLUDED_AGREED = "Not included in this agreement (agreed by client)";
/** The first one's heading is `scope.notIncluded`: it says when the client agreed to it. */
export const SCOPE_PARTS = [NOT_INCLUDED, "Later / future phase", "Waiting on the client"] as const;

/** Before the topics of the open questions, under Waiting on the client. */
export const OPEN_TOPICS = "Open questions:";

/** A decision row's key: a checklist decision, fulfilment (how orders reach the customer), or a business suggestion you used. */
export type DecisionKey = ChecklistDecision | "fulfilment" | `suggestion:${string}`;

export interface DecisionRow {
  key: DecisionKey;
  name: string;
  /** What the brief says now: your value when you set one. Null when nothing was said. */
  value: string | null;
  status: DecisionStatus;
  /** S/R ids of the evidence. */
  sources: string[];
  /** Request sentences a reply answer replaced ("replaces S1"). */
  replaces: string[];
  /** Unclear: the one main reason ("Vague: “modern”"). Missing rows have none. */
  reason: string | null;
  /** Set by you: what the client actually said, kept visible ("client said: “modern”"). */
  clientSaid: string[];
  /** The value the brief shows without your edit ("Reset" restores it). */
  original: string | null;
  /** Settled rows: each value the client settled, without the exclusions (the summary's words). */
  settledValues: string[];
  /** Settled rows: the client's words behind the value (the first quote; every source is cited). */
  quote: string | null;
  /** Decided by you: what the client did settle beside it ("Domain: already bought"); it stays theirs. */
  clientValue?: string;
  /** In the document's decisions: you set or used your own value; it is listed under Your additions, never here. */
  yours?: boolean;
}

export interface DocumentLine {
  line: DocLine;
  /** Deliverables always carry one; a scope line only when you changed or settled it (its quote is the client's evidence). */
  tag: Provenance | null;
  /** The client's words behind the line. */
  quote: string | null;
  /** It came with a change after the agreement: "Approved change · Meera · ₹2,000". */
  change?: string;
}

export interface OriginalText {
  id: string;
  text: string;
}

export interface BriefDocument {
  title: string;
  /** YYYY-MM-DD */
  date: string;
  settled: { num: number; den: number };
  openQuestions: number;
  summary: { text: string; generated: string; edited: boolean };
  /** The client's version only: a value of yours is never in this list. */
  decisions: DecisionRow[];
  /** What the client asked for; lines you added are in `additions`. */
  deliverables: DocumentLine[];
  /** Everything that is yours, not the client's: values you set, suggestions you used, deliverables you added. */
  additions: { decisions: DecisionRow[]; deliverables: DocumentLine[] };
  /** Every decision once, with your values in place (the confirmation link's rows). */
  allDecisions: DecisionRow[];
  scope: {
    /** The heading over `outOfScope`: NOT_INCLUDED, or NOT_INCLUDED_AGREED. */
    notIncluded: string;
    outOfScope: DocumentLine[];
    later: DocumentLine[];
    waiting: DocumentLine[];
    /** What the open questions are about ("Payment", "Pages"): the client still has to answer these. */
    openTopics: string[];
    /** Context the client gave (not a deliverable); listed only when there is some. */
    context: DocumentLine[];
    /** "Share some sample designs": for you to do; listed only when there is some. */
    askedYou: OriginalText[];
  };
  /** The ticked questions: what goes into the client message. */
  questions: DocQuestion[];
  /** Open questions not ticked (on Review). */
  unticked: number;
  notes: string;
  original: { request: OriginalText[]; replies: OriginalText[][] };
  /** Lines you hid: on screen only, never exported. */
  hidden: DocLine[];
  /** Your name, as on your confirmation links. */
  by?: string;
  /** The agreement record's lines (agreement.ts), at the foot of the screen and of every export. */
  agreement: readonly string[];
  /** What changed after the agreement, under its record. */
  changes: ChangeTable | null;
  /** How each decision got to its value ("History" on the Brief tab); exports list the ones that changed. */
  timelines: DecisionTimeline[];
}

export interface DocumentInput {
  /** The stored brief title. */
  title: string;
  date: Date;
  /** The analysis with accepted reply answers applied. */
  analysis: AnalyzeResponse;
  doc: BriefDoc;
  edits: BriefEdits;
  /** Matched replies, as pasted, and their sentences R1…. */
  replies: { texts: readonly string[]; sentences: readonly Sentence[] };
  by?: string;
  agreement?: AgreementRecord | null;
  changes?: ChangeTable | null;
  /** The saved replies, link replies and times behind the timelines. Absent: only what the brief itself holds. */
  history?: Pick<TimelineInput, "replies" | "confirmation" | "createdAt" | "lastReplyAt">;
}

/** The decisions every website needs, then the ones a feature triggers, in document order. */
const KEY_DECISIONS: readonly DecisionKey[] = [
  "pages",
  "visual_style",
  "launch_date",
  "content_owner",
  "domain_hosting",
  "payment",
  "order_handling",
  "fulfilment",
  "delivery_area",
  "done_criteria",
  "budget",
  "approval",
];
/** A mobile app's or a logo's rows: its core decisions, in checklist order. */
const keyDecisionsFor = (type: ProjectType): readonly DecisionKey[] => (type === "website" ? KEY_DECISIONS : TYPE_CORE[type]);
/** Features: a deliverable when settled; a decision row only while still open. */
const FEATURES = new Set<ChecklistDecision>(["online_ordering", "blog", "analytics", "other"]);
/** Confirmed items listed as deliverables: features and pages (an app's screens, a logo's versions). */
const DELIVERABLE_DECISIONS = new Set<string>([...FEATURES, "pages", "core_screens", "logo_deliverables"]);

const isoDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const unique = <T,>(xs: readonly T[]) => [...new Set(xs)];

/** "Actually we want both cash and UPI at the counter" → "Cash and UPI at the counter": the client's own words without the lead-in. The full quote stays beside it as evidence. */
export function plainValue(said: string): string {
  const text = said
    .replace(/^(?:(?:oh|hi|hello|sorry|actually|hmm+|no wait|no(?=[,.!])|wait|okay|ok|yes|also|and|but|so|well|please|then)\b[\s,.!:-]*)+(?=\S)/i, "")
    .replace(/^(?:(?:we|i)(?:['’]d| would)?(?: (?:really|now|just|also|still))? (?:want|need|like|prefer)|(?:please )?(?:make|change|switch) (?:it|this|that)(?: to)?|it should be)(?: to have)?\s+(?=\S)(?!to\b)/i, "")
    .replace(/^both\s+(?=.+\sand\s)/i, "")
    .replace(/[\s,]+(?:please|thanks|thank you)[.!]*$/i, "")
    .trim();
  if (text.length < 2 || text === said) return said;
  return text[0].toLocaleUpperCase() + text.slice(1);
}

/** Labels the AI writes that only name the decision in other words: they say nothing about what the client wants. */
const ONLY_NAMES: Partial<Record<string, RegExp>> = { content_owner: /^content provider$/i, order_handling: /^orders? (?:notifications?|handling|management)$/i };

/**
 * What an item says, as a value: its date; its words when the label only
 * names the decision ("Pages"); else its label without the decision's name
 * ('Visual style: "modern"' → modern).
 */
export function itemValue(i: Pick<BriefItem, "label" | "quote" | "parsedDate" | "decision" | "launch" | "decidedValue" | "fromReply">): string {
  if (i.decidedValue) return i.decidedValue;
  if (i.parsedDate) return [limitWord(i.parsedDate, i.launch), formatIsoDate(i.parsedDate)].filter(Boolean).join(" ");
  const name = i.decision in DECISION_LABELS ? DECISION_LABELS[i.decision as ChecklistDecision] : null;
  // "Pages: home, menu." → "home, menu": the row already says Pages.
  const bare = (text: string) =>
    (name && text.toLowerCase().startsWith(`${name.toLowerCase()}:`) ? text.slice(name.length + 1) : text).trim().replace(/^["“](.*)["”]$/, "$1").replace(/(?<!\.)\.$/, "");
  const namesOnly = name !== null && (norm(i.label) === norm(name) || (ONLY_NAMES[i.decision]?.test(i.label.trim()) ?? false));
  return (namesOnly ? "" : bare(i.label)) || (i.fromReply ? plainValue(bare(i.quote)) : bare(i.quote)) || i.quote;
}

function decisionName(key: ChecklistDecision | "fulfilment", items: readonly BriefItem[], type: ProjectType = "website"): string {
  if (key === "fulfilment") return "Fulfilment";
  if (key === "other") return items.map((i) => i.label).join(", ") || DECISION_LABELS.other;
  return typeDecisionName(key, type) ?? DECISION_LABELS[key];
}

/** "Settled" as the client stated it, or "Settled by you" when every settling item was your Accept anyway. */
function settledTag(items: readonly BriefItem[]): Provenance {
  const confirmed = items.filter((i) => i.status === "Confirmed");
  return confirmed.length > 0 && confirmed.every((i) => i.settledByYou) ? "Settled by you" : "Settled";
}

function replacedSentences(items: readonly BriefItem[], all: ReadonlyMap<string, BriefItem>): string[] {
  return unique(
    items.filter((i) => i.fromReply).flatMap((i) => (i.supersedes ?? []).map((id) => all.get(id)?.sentenceId).filter((s): s is string => !!s)),
  ).filter((s) => !items.some((i) => i.sentenceId === s));
}

function rowValue(
  items: readonly BriefItem[],
  state: ChecklistRow["state"],
): { value: string | null; settledValues: string[]; quote: string | null } {
  const confirmed = items.filter((i) => i.status === "Confirmed");
  const shown = state === "Settled" && confirmed.length ? confirmed : items.filter((i) => i.status !== "OutOfScope");
  const values = unique(shown.map(itemValue));
  const kept = values.join(", ");
  const excluded = unique(items.filter((i) => i.status === "OutOfScope").map((i) => i.label));
  const not = excluded.length ? `not wanted: ${excluded.join(", ")}` : "";
  const settled = state === "Settled";
  return {
    value: (kept && not ? `${kept} (${not})` : kept || not) || null,
    settledValues: settled ? values : [],
    // All the client's words behind a settled value, not only the first piece.
    quote: settled ? wordsOf(confirmed.length ? confirmed : items.slice(0, 1)) || null : null,
  };
}

type BaseRow = Omit<DecisionRow, "original">;
const openCodes = (items: readonly BriefItem[]) => items.flatMap((i) => i.reasons).filter((c) => !c.startsWith("stated as "));

function fulfilmentRow(analysis: AnalyzeResponse, byId: ReadonlyMap<string, BriefItem>): BaseRow | null {
  const ordering = analysis.checklist.find((r) => r.decision === "online_ordering");
  if (!ordering || ordering.state === "Dormant" || ordering.note === "Not wanted") return null;
  const items = ordering.itemIds.map((id) => byId.get(id)).filter((i): i is BriefItem => !!i && i.status !== "OutOfScope" && !parkedKind(i));
  const withModes = items.filter((i) => (i.fulfilment ?? []).length > 0);
  const modes = (xs: readonly BriefItem[]) => unique(xs.flatMap((i) => i.fulfilment ?? [])) as FulfilmentMode[];
  const settled = modes(withModes.filter((i) => i.status === "Confirmed"));
  const stated = modes(withModes);
  const evidence = settled.length ? withModes.filter((i) => i.status === "Confirmed") : withModes;
  const status: DecisionStatus = settled.length ? settledTag(evidence) : stated.length ? "Unclear" : "Missing";
  return {
    key: "fulfilment",
    name: "Fulfilment",
    value: (settled.length ? settled : stated).join(", ") || null,
    settledValues: settled,
    quote: settled.length ? (evidence[0]?.quote ?? null) : null,
    status,
    sources: unique(evidence.flatMap(itemSources)),
    replaces: [],
    reason: status === "Unclear" ? (primaryReason(openCodes(evidence)) ?? "Not stated clearly") : null,
    clientSaid: [],
  };
}

/** One row per decision: the core ones, the triggered ones, and any feature still open. */
export function decisionRows(analysis: AnalyzeResponse, edits: Pick<BriefEdits, "decisions" | "suggestions">): DecisionRow[] {
  const byId = new Map(analysis.items.map((i) => [i.id, i]));
  const type = typeOf(analysis);
  const rows: BaseRow[] = [];
  const fromChecklist = (row: ChecklistRow): BaseRow => {
    const items = row.itemIds.map((id) => byId.get(id)).filter((i): i is BriefItem => !!i);
    // "u decide" → your choice: the value is yours, their words stay beside it, and anything they did settle stays theirs.
    const decided = items.filter((i) => i.decidedValue);
    if (decided.length > 0) {
      const theirs = items.filter((i) => !i.decidedValue && i.status !== "Unclear");
      const clientValue = row.decision === "other" ? null : rowValue(theirs, "Settled").value;
      return {
        key: row.decision,
        name: decisionName(row.decision, decided, type),
        value: unique(decided.map(itemValue)).join(", "),
        settledValues: [],
        quote: null,
        status: "Decided by you",
        sources: unique(decided.flatMap(itemSources)),
        replaces: replacedSentences(decided, byId),
        reason: null,
        clientSaid: unique(decided.map((i) => i.quote)),
        ...(clientValue && { clientValue }),
      };
    }
    const evidence = row.state === "Settled" ? items.filter((i) => i.status !== "Unclear") : items;
    // Missing needs no reason: "To be confirmed" and the Missing chip say it.
    const reason = row.state === "Unclear" ? (primaryReason([...openCodes(items), ...(row.note ? [row.note] : [])]) ?? "Not stated clearly") : null;
    const status: DecisionStatus =
      row.state === "Settled" ? (row.note === "Not wanted" ? "Settled" : settledTag(evidence)) : row.state === "Unclear" ? "Unclear" : "Missing";
    // Still open after a reply answer: cite the reply only; the request sentences show as "replaces S1".
    const answers = row.state === "Unclear" ? evidence.filter((i) => i.fromReply) : [];
    const cited = answers.length ? answers : evidence;
    const replaced = answers.length
      ? unique([...evidence.filter((i) => !i.fromReply).map((i) => i.sentenceId), ...replacedSentences(answers, byId)]).filter((s) => !answers.some((a) => a.sentenceId === s))
      : replacedSentences(evidence, byId);
    return {
      key: row.decision,
      name: decisionName(row.decision, items, type),
      ...rowValue(evidence, row.state),
      status,
      sources: unique(cited.flatMap(itemSources)),
      replaces: replaced,
      reason,
      // Settled by you: the client's unclear words stay the evidence.
      clientSaid: status === "Settled by you" ? unique(evidence.filter((i) => i.settledByYou).map((i) => i.quote)) : [],
    };
  };
  for (const key of keyDecisionsFor(type)) {
    if (key === "fulfilment") {
      const f = fulfilmentRow(analysis, byId);
      if (f) rows.push(f);
      continue;
    }
    const row = analysis.checklist.find((r) => r.decision === key);
    if (row && row.state !== "Dormant") rows.push(fromChecklist(row));
  }
  // An open feature ("Maybe online ordering?") is an outstanding decision; once settled it is a deliverable.
  for (const row of analysis.checklist) {
    if (!FEATURES.has(row.decision)) continue;
    const items = row.itemIds.map((id) => byId.get(id)).filter((i): i is BriefItem => !!i);
    // Settled by the client: a deliverable. Decided by you: a row, listed under Your additions.
    if (row.state !== "Unclear" && !items.some((i) => i.decidedValue)) continue;
    if (items.every((i) => parkedKind(i))) continue; // listed under Later or Waiting on the client
    rows.push(fromChecklist(row));
  }
  // Business suggestions you used: yours ("Added by you"), never the client's words, with no source.
  const used = usedSuggestions(analysis, edits);
  for (const s of used) {
    if (s.kind === "pages" || s.kind === "style") {
      const at = rows.findIndex((r) => r.key === (s.kind === "pages" ? "pages" : "visual_style"));
      if (at === -1 || rows[at].status === "Settled" || rows[at].status === "Settled by you" || rows[at].status === "Decided by you") continue;
      rows[at] = { ...rows[at], value: s.value, status: "Added by you", reason: null, settledValues: [], quote: null, sources: [], replaces: [] };
      continue;
    }
    rows.push({ key: `suggestion:${s.id}`, name: s.label, value: s.value, status: "Added by you", sources: [], replaces: [], reason: null, clientSaid: [], settledValues: [], quote: null });
  }
  // Your value replaces what the brief shows, and is never presented as the client's: "Set by you", their words kept.
  return rows.map((r) => {
    const mine = edits.decisions?.[r.key]?.trim();
    if (!mine) return { ...r, original: r.value };
    // Your choice, reworded on the Brief: still your choice.
    if (r.status === "Decided by you") return { ...r, value: mine, original: r.value };
    const ids = r.key === "fulfilment" || r.key.startsWith("suggestion:") ? [] : (analysis.checklist.find((c) => c.decision === r.key)?.itemIds ?? []);
    const said = ids.map((id) => byId.get(id)?.quote).filter((q): q is string => !!q);
    return { ...r, value: mine, status: "Set by you", reason: null, clientSaid: unique(said), original: r.value, settledValues: [], quote: null };
  });
}

/** The quote behind a line: its item's, or the one in its detail (a client note). */
function lineQuote(line: DocLine, item: BriefItem | undefined): string | null {
  return (item && wordsOf([item])) ?? line.detail?.match(/^"(.*)"$/)?.[1] ?? null;
}

function documentLine(line: DocLine, byId: ReadonlyMap<string, BriefItem>, settled: boolean): DocumentLine {
  const item = byId.get(lineItemId(line.id));
  if (line.userAdded) return { line, tag: "Added by you", quote: null };
  if (line.edited) return { line, tag: "Set by you", quote: lineQuote(line, item) };
  if (item?.settledByYou) return { line, tag: "Settled by you", quote: wordsOf([item]) };
  return { line, tag: settled ? "Settled" : null, quote: lineQuote(line, item) };
}

const listOf = (xs: readonly string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/** Verbs a feature label can start with ("Order cakes online…"): such a label reads as what customers can do. */
const CUSTOMER_VERBS = new Set(
  "order book buy pay browse view see sign register subscribe contact download upload track reserve search read leave write chat apply join donate shop schedule request submit find compare check rate review share log create manage place pick choose select watch listen get send message call enquire inquire".split(" "),
);

/** "Order cakes online for pickup" → "Customers can order cakes online for pickup"; any other label as it is. */
export function featurePhrase(label: string): string {
  const text = label.trim().replace(/\.$/, "");
  const first = text.split(/\s+/)[0]?.toLowerCase() ?? "";
  return CUSTOMER_VERBS.has(first) ? `Customers can ${lowerFirst(text)}` : text;
}

/** "Website for our bakery" → "a bakery"; "Yoga studio website" → "a yoga studio". Null when it names no business. */
export function projectNoun(label: string): string | null {
  const text = label.trim().replace(/\.$/, "");
  const thing = String.raw`(?:web\s*site|site|(?:android\s+|ios\s+|mobile\s+)?app(?:lication)?|logo)`;
  const after = text.match(new RegExp(String.raw`^(?:an?\s+|the\s+)?(?:new\s+|modern\s+|simple\s+)*${thing}\s+(?:for|of)\s+(.+)$`, "i"))?.[1];
  const before = text.match(new RegExp(String.raw`^(.+?)\s+${thing}$`, "i"))?.[1];
  const noun = (after ?? before ?? text).replace(/^(?:our|my|their|the|a|an)\s+/i, "").trim();
  if (!noun || new RegExp(String.raw`^${thing}$`, "i").test(noun)) return null;
  const lower = lowerFirst(noun);
  // "Website for selling candles": an activity takes no article.
  if (/^(?:selling|ordering|offering|showing|sharing|tracking|managing|teaching|running|promoting|booking|making)\s/i.test(lower)) return lower;
  return `${/^[aeiou]/i.test(lower) ? "an" : "a"} ${lower}`;
}

/** "Cash payment at the counter" → "cash at the counter": the row already says Payment. */
const paymentPhrase = (value: string) => lowerFirst(value.replace(/\s+payments?\b(?=\s)/i, ""));

/** "Home, Menu, Order and Contact" keeps its capital: lowering only the first of a list of names reads as a slip. */
const inSentence = (value: string) => (/(?:,|\band)\s+\p{Lu}/u.test(value) ? value : lowerFirst(value));

/** One short sentence per settled decision: "Launch: 15 Jan 2027." "Payment: cash at the counter." "Pickup only." */
function decisionSentence(d: DecisionRow): string {
  const values = d.settledValues;
  switch (d.key) {
    case "launch_date":
      // A logo's launch date reads "Deadline" (typeDecisionName); a website and an app keep "Launch".
      return `${d.name === "Deadline" ? "Deadline" : "Launch"}: ${listOf(values.map(lowerFirst))}.`;
    case "payment":
      return `Payment: ${listOf(values.map((v) => paymentPhrase(shownValue(d.name, v))))}.`;
    case "fulfilment":
      return values.length === 1 ? `${upperFirst(values[0])} only.` : `${upperFirst(listOf(values))}.`;
    default:
      return `${d.name}: ${listOf(values.map((v) => inSentence(shownValue(d.name, v))))}.`;
  }
}

/**
 * The summary, built by code from settled facts only, in short plain
 * sentences: what is being built, up to 3 settled deliverables, one sentence
 * per settled decision, then what is excluded and what comes later. Nothing
 * Unclear or Missing is mentioned, and nothing you set yourself is
 * presented as the client's.
 */
export function generateSummary(analysis: AnalyzeResponse, decisions: readonly DecisionRow[]): string {
  const project = analysis.project[0]?.label;
  const noun = project ? projectNoun(project) : null;
  const thing = { website: "website", mobile_app: "mobile app", logo: "logo" }[typeOf(analysis)];
  const sentences = [noun ? `A ${thing} for ${noun}.` : `A ${thing} project.`];
  // Pages are a decision sentence ("Pages: home, menu, contact."), not a feature.
  const features = unique(
    analysis.items.filter((i) => i.status === "Confirmed" && !i.decidedValue && FEATURES.has(i.decision as ChecklistDecision)).map((i) => featurePhrase(i.label)),
  ).slice(0, 3);
  if (features.length) sentences.push(`${upperFirst(listOf(features.map((f, i) => (i === 0 ? f : lowerFirst(f)))))}.`);
  const said = features.join(" ").toLowerCase();
  for (const d of decisions) {
    if ((d.status !== "Settled" && d.status !== "Settled by you") || d.settledValues.length === 0) continue;
    // "Customers can order cakes online for pickup" already says pickup.
    if (d.key === "fulfilment" && d.settledValues.every((m) => said.includes(m.toLowerCase()))) continue;
    sentences.push(decisionSentence(d));
  }
  const excluded = unique(analysis.items.filter((i) => i.status === "OutOfScope").map((i) => lowerFirst(i.label)));
  const later = unique(analysis.items.filter((i) => parkedKind(i) === "deferred").map((i) => lowerFirst(i.label)));
  if (excluded.length) sentences.push(`Not included: ${listOf(excluded)}.`);
  if (later.length) sentences.push(`Later: ${listOf(later)}.`);
  return sentences.join(" ");
}

/** The client's request (S1…), then each reply (R1…), split back into the replies as pasted. */
function originalText(analysis: AnalyzeResponse, replies: DocumentInput["replies"], marks: ReadonlyMap<string, string>): BriefDocument["original"] {
  const request = analysis.sentences.map((s) => ({ id: s.id, text: s.text }));
  const grouped: OriginalText[][] = replies.texts.map(() => []);
  let reply = 0;
  let cursor = 0;
  for (const s of replies.sentences) {
    // Each reply's sentences come in order; one not found in this reply starts the next reply.
    while (reply < replies.texts.length - 1 && replies.texts[reply].indexOf(s.text, cursor) === -1) {
      reply++;
      cursor = 0;
    }
    const at = replies.texts[reply]?.indexOf(s.text, cursor) ?? -1;
    if (at >= 0) cursor = at + s.text.length;
    // "✓ marked correct · Pages": the item's name is ours, the tick is the client's.
    grouped[reply]?.push({ id: s.id, text: marks.has(s.id) ? `${marks.get(s.id)} · ${s.text}` : s.text });
  }
  return { request, replies: grouped };
}

/** What the client still owes an answer: every open decision, and a settled one only if you ticked a question about it. */
function waitingOn(questions: readonly DocQuestion[], analysis: AnalyzeResponse): DocQuestion[] {
  const settled = new Set<string>(analysis.checklist.filter((r) => r.state === "Settled").map((r) => r.decision));
  const decisionOf = new Map(analysis.questions.map((q) => [q.id, q.decision]));
  return questions.filter((q) => !q.answeredIn && (q.included || !settled.has(decisionOf.get(q.id) ?? "")));
}

/** The topics of the questions still open, each once, in question order; a question of your own by its words. */
function openTopics(open: readonly DocQuestion[], analysis: AnalyzeResponse): string[] {
  const decisionOf = new Map(analysis.questions.map((q) => [q.id, q.decision]));
  return unique(
    open.map((q) => {
      const decision = decisionOf.get(q.id);
      return decision && decision !== "other" ? (typeDecisionName(decision, typeOf(analysis)) ?? DECISION_LABELS[decision]) : q.text;
    }),
  );
}

/** "(agreed by client)" only when they marked every line in the list correct, as it still reads. */
export function notIncludedTitle(lines: readonly DocumentLine[], record: Pick<AgreementRecord, "notIncluded"> | null | undefined): string {
  const agreed = lines.length > 0 && lines.every((l) => l.tag !== "Set by you" && record?.notIncluded.has(lineItemId(l.line.id)));
  return agreed ? NOT_INCLUDED_AGREED : NOT_INCLUDED;
}

/** The one document builder: the screen, Copy brief, Download .md and Download PDF all use it. */
export function buildBriefDocument(input: DocumentInput): BriefDocument {
  const { analysis, doc, edits } = input;
  const byId = new Map(analysis.items.map((i) => [i.id, i]));
  const visible = (section: DocLine["section"]) => doc.lines.filter((l) => l.section === section && !l.hidden);
  const allDecisions = decisionRows(analysis, edits);
  const own = allDecisions.filter((r) => r.status === "Set by you" || r.status === "Decided by you" || r.status === "Added by you");
  const ownKeys = new Set(own.map((r) => r.key));
  const decisions = decisionRows(analysis, EMPTY_EDITS).map((r): DecisionRow => {
    if (!ownKeys.has(r.key)) return r;
    // The client's version of what you decided: what they left open, with their words.
    if (r.status === "Decided by you") return { ...r, value: r.clientValue ?? null, status: "Unclear", reason: LEFT_TO_YOU, yours: true };
    return { ...r, yours: true };
  });
  const generated = generateSummary(analysis, allDecisions);
  const mine = edits.summary?.trim();
  const deliverables = visible("deliverables")
    .filter((l) => {
      const item = byId.get(lineItemId(l.id));
      // Features and pages; or what "Use the reply" brought into scope (online payments), from the structured flag.
      return !!item && (DELIVERABLE_DECISIONS.has(item.decision) || !!item.intoScope);
    })
    .concat(visible("added"))
    .map((l) => documentLine(l, byId, true))
    .map((l) => {
      const change = input.changes?.rows.find((r) => r.itemId === lineItemId(l.line.id))?.tag;
      return change ? { ...l, change } : l;
    });
  const scopeLines = (section: DocLine["section"]) => visible(section).map((l) => documentLine(l, byId, false));
  const open = doc.questions.filter((q) => !q.answeredIn);
  const questions = doc.questions.filter((q) => q.included);
  const outOfScope = scopeLines("outOfScope");
  const by = input.by?.trim();
  const named = [...analysis.sentences, ...input.replies.sentences];
  return withSourceLabels(named, {
    title: input.title,
    date: isoDate(input.date),
    settled: { num: analysis.resolution.num, den: analysis.resolution.den },
    openQuestions: open.length,
    summary: { text: mine || generated, generated, edited: !!mine },
    decisions,
    deliverables: deliverables.filter((l) => l.tag !== "Added by you"),
    additions: { decisions: own, deliverables: deliverables.filter((l) => l.tag === "Added by you") },
    allDecisions,
    scope: {
      notIncluded: notIncludedTitle(outOfScope, input.agreement),
      outOfScope,
      later: scopeLines("later"),
      waiting: scopeLines("waiting"),
      openTopics: openTopics(waitingOn(doc.questions, analysis), analysis),
      context: scopeLines("notes"),
      askedYou: doc.notUsed.filter((n) => n.askedYou).map((n) => ({ id: n.sentenceId, text: n.text })),
    },
    questions,
    unticked: open.length - questions.length,
    notes: edits.notes ?? "",
    original: originalText(analysis, input.replies, markedLines(input.history?.replies.proposals ?? [], analysis.items)),
    // Only lines this document would otherwise show.
    hidden: doc.lines.filter((l) => l.hidden && (l.section === "deliverables" || l.section === "outOfScope" || l.section === "later" || l.section === "waiting" || l.section === "notes")),
    ...(by && { by }),
    agreement: input.agreement?.lines ?? [],
    changes: input.changes ?? null,
    // Already carries its sources' own labels ("V1").
    timelines: buildTimelines({ replies: { proposals: [] }, ...input.history, analysis, rows: allDecisions, named }),
  });
}

/**
 * Voice notes and screenshots: every sentence number in the document's sources,
 * reasons and original text becomes its source ("V1", "SS2·L3"), so the
 * screen, Copy, .md and PDF all show where each line came from. Client words
 * (quotes, values) are never touched. With only typed text it is returned as is.
 */
function withSourceLabels(sentences: readonly Sentence[], d: BriefDocument): BriefDocument {
  if (!sentences.some((s) => s.source)) return d;
  const id = (x: string) => sourceLabel(sentences, x);
  const ids = (xs: readonly string[] | undefined) => xs && unique(xs.map(id));
  const line = (l: DocumentLine): DocumentLine => ({ ...l, line: { ...l.line, sources: ids(l.line.sources)!, ...(l.line.replaces && { replaces: ids(l.line.replaces) }) } });
  const row = (r: DecisionRow): DecisionRow => ({ ...r, sources: ids(r.sources)!, replaces: ids(r.replaces)!, reason: r.reason && relabel(r.reason, sentences) });
  return {
    ...d,
    decisions: d.decisions.map(row),
    deliverables: d.deliverables.map(line),
    additions: { decisions: d.additions.decisions.map(row), deliverables: d.additions.deliverables.map(line) },
    allDecisions: d.allDecisions.map(row),
    scope: {
      notIncluded: d.scope.notIncluded,
      outOfScope: d.scope.outOfScope.map(line),
      later: d.scope.later.map(line),
      waiting: d.scope.waiting.map(line),
      openTopics: d.scope.openTopics,
      context: d.scope.context.map(line),
      askedYou: d.scope.askedYou.map((o) => ({ ...o, id: id(o.id) })),
    },
    original: {
      request: d.original.request.map((o) => ({ ...o, id: id(o.id) })),
      replies: d.original.replies.map((r) => r.map((o) => ({ ...o, id: id(o.id) }))),
    },
  };
}

/** "21 Dec 2026 · 3 of 9 decisions settled · 4 questions open". */
export function headerLine(d: Pick<BriefDocument, "date" | "settled" | "openQuestions">): string {
  const q = d.openQuestions;
  return `${formatIsoDate(d.date)} · ${d.settled.num} of ${d.settled.den} decisions settled · ${q} ${q === 1 ? "question" : "questions"} open`;
}

/** Beside a client decision you gave your own value for. */
export const YOURS_NOTE = "your value is under Your additions";

/** The client's side of a decision you made for them. */
export const LEFT_TO_YOU = "Client left it to you";

/** Nothing of yours to list: the section is left out of Copy, .md and PDF. */
export const noAdditions = (d: Pick<BriefDocument, "additions">) => d.additions.decisions.length + d.additions.deliverables.length === 0;

/** A row's value as it reads; a value of yours stays exactly as you typed it. */
export const rowValueShown = (r: Pick<DecisionRow, "name" | "value" | "status">) =>
  r.value && (r.status === "Settled" || r.status === "Settled by you" || r.status === "Unclear") ? shownValue(r.name, r.value) : r.value;

/** A decision row's status and evidence, after its value: the same on screen and in exports. */
export function decisionDetail(r: DecisionRow): string {
  const parts: string[] = [r.status];
  if (r.reason) parts.push(r.reason);
  if (r.status === "Settled" && r.quote) parts.push(`“${r.quote}”`);
  const said = r.clientSaid.map((q) => `“${q}”`).join(", ");
  if (r.status === "Set by you") parts.push(said ? `client said: ${said}` : "the client said nothing about this");
  if (r.status === "Settled by you" && said) parts.push(`client said: ${said}`);
  if ((r.status === "Decided by you" || r.reason === LEFT_TO_YOU) && said) parts.push(`client said ${said}`);
  if (r.status === "Added by you") parts.push(SUGGESTION_DETAIL);
  if (r.yours) parts.push(YOURS_NOTE);
  return parts.join(" · ");
}

export const sourceText = (sources: readonly string[], replaces: readonly string[] = []) =>
  sources.length ? `${sources.join(", ")}${replaces.length ? `; replaces ${replaces.join(", ")}` : ""}` : "";

/** A line's evidence: the client's quote; "client said" beside your own value; nothing for your own line. */
export function lineEvidence(l: DocumentLine): string | null {
  if (l.tag === "Added by you" || !l.quote) return null;
  if (l.tag === "Set by you") return `client said: “${l.quote}”`;
  if (l.tag === "Settled by you") return `settled by you, client said: “${l.quote}”`;
  return `“${l.quote}”`;
}

function lineMarkdown(l: DocumentLine, box: boolean): string {
  const check = box ? (l.line.checked ? "[x] " : "[ ] ") : "";
  const evidence = lineEvidence(l);
  const src = sourceText(l.line.sources, l.line.replaces);
  return `- ${check}${l.line.text}${evidence ? ` — ${evidence}` : ""}${src ? ` (${src})` : ""}${l.tag ? ` [${l.tag}]` : ""}${l.change ? ` [${l.change}]` : ""}`;
}

/** The question's label: your wording, or your question. */
export const questionTag = (q: Pick<DocQuestion, "edited" | "userAdded">): Provenance | null => (q.userAdded ? "Added by you" : q.edited ? "Set by you" : null);

/** Why the header's open count is higher than the questions listed ("+2 more open questions, not included in this brief."); null when they match. Screen, print, Copy and .md all use it. */
export function untickedLine(unticked: number): string | null {
  if (unticked <= 0) return null;
  return unticked === 1 ? "1 more question is open but wasn’t chosen for this list." : `${unticked} more questions are open but weren’t chosen for this list.`;
}

/** "- Pages: To be confirmed — Missing". */
function decisionMarkdown(r: DecisionRow): string {
  const src = sourceText(r.sources, r.replaces);
  return `- ${r.name}: ${rowValueShown(r) ?? NO_VALUE} — ${decisionDetail(r)}${src ? ` (${src})` : ""}`;
}

/** Over the changed decisions' history, in .md, Copy and the PDF. */
export const HOW_DECIDED = "How these decisions changed";

export const preparedBy = (name: string) => `Prepared by ${name}`;

export const CHANGES_TITLE = "Changes since agreement";

/** "Online payments: “…” (R7). Agreed before: “…”. ₹4,000 · +5 days. Approved by Meera on 28 Dec 2026". */
const changeMarkdown = (r: ChangeRow) => `- ${r.label}: “${r.words}” (${r.source})${r.was ? `. Agreed before: “${r.was}”` : ". Not in the agreed brief"}${r.terms ? `. ${r.terms}` : ""}${r.note ? `. ${r.note.replace(/[.\s]+$/, "")}` : ""}. ${r.outcome}`;

/** Copy brief and Download .md: the document as Markdown, section by section. */
export function documentToMarkdown(d: BriefDocument): string {
  const out = [`# ${d.title}`, "", headerLine(d), ...(d.by ? [preparedBy(d.by)] : [])];
  const section = (key: DocumentSection) => out.push("", `## ${SECTION_TITLE[key]}`);
  const none = (xs: readonly unknown[]) => (xs.length ? [] : ["- None"]);

  section("summary");
  out.push(d.summary.edited ? `${d.summary.text} [${SUMMARY_EDITED}]` : d.summary.text);

  section("decisions");
  out.push(...d.decisions.map(decisionMarkdown), ...none(d.decisions));
  const changed = changedTimelines(d.timelines);
  if (changed.length) out.push("", `### ${HOW_DECIDED}`, ...changed.flatMap((t) => [`- ${t.name}`, ...t.steps.map((s) => `  - ${stepLine(s)}`)]));

  section("deliverables");
  out.push(...d.deliverables.map((l) => lineMarkdown(l, true)), ...none(d.deliverables));

  section("scope");
  const parts = [d.scope.outOfScope, d.scope.later];
  [d.scope.notIncluded, SCOPE_PARTS[1]].forEach((title, i) => out.push("", `### ${title}`, ...parts[i].map((l) => lineMarkdown(l, false)), ...none(parts[i])));
  // Left out when the client owes you nothing: "None" beside open questions would be wrong.
  if (d.scope.waiting.length || d.scope.openTopics.length)
    out.push("", `### ${SCOPE_PARTS[2]}`, ...d.scope.waiting.map((l) => lineMarkdown(l, false)), ...(d.scope.openTopics.length ? [`- ${OPEN_TOPICS} ${d.scope.openTopics.join(", ")}`] : []));
  if (d.scope.context.length) out.push("", "### Context from the client", ...d.scope.context.map((l) => lineMarkdown(l, false)));
  if (d.scope.askedYou.length) out.push("", "### Client asked you to", ...d.scope.askedYou.map((n) => `- “${n.text}” (${n.id})`));

  if (!noAdditions(d)) {
    section("additions");
    out.push(...d.additions.decisions.map(decisionMarkdown), ...d.additions.deliverables.map((l) => lineMarkdown(l, true)));
  }

  section("questions");
  out.push(
    ...d.questions.map((q, i) => {
      const tag = questionTag(q);
      return `${i + 1}. ${q.text}${tag ? ` [${tag}]` : ""}`;
    }),
    ...none(d.questions),
  );
  const unticked = untickedLine(d.unticked);
  if (unticked) out.push("", unticked);

  // Empty notes are left out of every export (Copy, .md, PDF).
  if (d.notes.trim()) {
    section("notes");
    out.push(`${d.notes.trim()} [Added by you]`);
  }

  section("original");
  out.push(...d.original.request.map((s) => `${s.id} ${s.text}`));
  d.original.replies.forEach((r, i) => out.push("", `### Client reply ${i + 1}`, ...r.map((s) => `${s.id} ${s.text}`)));
  if (d.agreement.length) out.push("", "---", ...d.agreement);
  if (d.changes) out.push("", `## ${CHANGES_TITLE}`, d.changes.line, ...(d.changes.waiting ? [d.changes.waiting] : []), ...d.changes.rows.map(changeMarkdown));
  return out.join("\n");
}

/** The document as Markdown straight from a brief state: exactly what Copy brief gives. */
export function briefMarkdown(
  analysis: AnalyzeResponse,
  doc: BriefDoc,
  opts: { edits?: BriefEdits; title?: string; date?: Date; replies?: DocumentInput["replies"] } = {},
): string {
  return documentToMarkdown(
    buildBriefDocument({
      analysis,
      doc,
      edits: opts.edits ?? EMPTY_EDITS,
      title: opts.title ?? projectName(doc),
      date: opts.date ?? new Date(),
      replies: opts.replies ?? { texts: [], sentences: [] },
    }),
  );
}
