import { buildBriefDocument, sourceText, type BriefDocument, type DecisionRow } from "./brief-document";
import { lineItemId, type BriefDoc, type BriefEdits } from "./brief-doc";
import type { ChecklistDecision } from "./checklist";
import { detectSignals, expandToClause } from "./clause";
import { matchContext, NEW_TARGET, type MatchQuestion, type MatchResult, type Proposal, type ProposalDraft, type ReplyState } from "./reply";
import { verifyMatches, type MatchOutput } from "./reply-verify";
import type { Modality } from "./schema";
import type { Sentence } from "./sentences";
import { easierOf } from "./easier";
import { wordsOf } from "./one-item";
import type { BriefItem } from "./status";
import type { AnalyzeResponse } from "./types";
import { type ConfirmStatus, STATUS_PREFIX, STATUS_ORDER, type ConfirmItem, type ConfirmRef, type LaterLine, type ConfirmShare, type ConfirmReplyRecord, type ConfirmationState, cleanName, makePayload, type MarkKind, BY_LINE, oneLine, pick } from "./confirm-link";

export * from "./confirm-link";

/**
 * Round 3 · Improvement 3: the client confirmation link.
 *
 * The freelancer shares a link (/confirm#<payload>). The payload is a small,
 * versioned snapshot of the brief: each item with a stable id, its status and
 * the client's own words. It lives in the URL fragment, so it is never sent
 * to our server. The client marks each item correct or to be changed and
 * sends ONE reply back. The answers alone wait on our server for up to 7 days
 * (confirm-reply.ts) and the freelancer's tab picks them up; the same reply as
 * plain text is the backup, sent by hand and pasted into Client reply. Both
 * are read by code alone (no AI call) and become proposals that go through
 * the existing accept / reject flow. Nothing changes until the freelancer
 * accepts, and code still sets every status.
 */

// ---------------------------------------------------------------- building the snapshot

export interface SnapshotInput {
  title: string;
  /** The analysis with accepted replies applied. */
  analysis: AnalyzeResponse;
  doc: BriefDoc;
  edits: BriefEdits;
  replies?: { texts: readonly string[]; sentences: readonly Sentence[] };
}

interface Draft {
  status: ConfirmStatus;
  item: Omit<ConfirmItem, "id" | "status">;
  ref: Omit<ConfirmRef, "id" | "status" | "label" | "kind">;
  kind: "row" | "line";
}

const decisionOf = (key: string): ChecklistDecision => (key === "fulfilment" ? "online_ordering" : (key as ChecklistDecision));
const live = (i: BriefItem) => i.status !== "Superseded" && i.status !== "Rejected";

/** The open question for a decision, as the freelancer worded it. */
function questionFor(document: BriefDocument, analysis: AnalyzeResponse, decision: ChecklistDecision): Pick<ConfirmItem, "question" | "options"> {
  const q = analysis.questions.find((x) => x.decision === decision && !x.answeredIn);
  if (!q) return {};
  const question = document.questions.find((d) => d.id === q.id)?.text ?? q.text;
  // Your own wording may ask something else: no buttons under it.
  const options = question === q.text ? easierOf(q)?.options : undefined;
  return { question, ...(options?.length && { options }) };
}

function rowDraft(r: DecisionRow, analysis: AnalyzeResponse, document: BriefDocument): Draft {
  const byId = new Map(analysis.items.map((i) => [i.id, i]));
  const decision = decisionOf(r.key);
  const checklistIds = r.key === "fulfilment" ? (analysis.checklist.find((c) => c.decision === "online_ordering")?.itemIds ?? []) : (analysis.checklist.find((c) => c.decision === r.key)?.itemIds ?? []);
  const items = checklistIds.map((id) => byId.get(id)).filter((i): i is BriefItem => !!i && live(i));
  const source = sourceText(r.sources) || undefined;
  switch (r.status) {
    case "Settled": {
      const settled = items.filter((i) => i.status === "Confirmed");
      // How orders reach the customer: only what says so ("Only pickup for now"), not the wish to order online.
      const says = r.key === "fulfilment" ? settled.filter((i) => i.fulfilment?.length) : settled;
      const confirmed = says.length ? says : settled;
      const targets = (confirmed.length ? confirmed : items.filter((i) => i.status === "OutOfScope")).map((i) => i.id);
      return { kind: "row", status: "Confirmed", item: { label: r.name, ...(r.value && { value: r.value }), ...(r.quote && { quote: r.quote }), ...(source && { source }) }, ref: { decision: r.key, itemIds: targets } };
    }
    case "Unclear": {
      const open = items.filter((i) => i.status === "Unclear");
      const quote = wordsOf(open.length ? open : items.slice(0, 1));
      const question = questionFor(document, analysis, decision);
      return { kind: "row", status: "Unclear", item: { label: r.name, ...(r.value && { value: r.value }), ...(quote && { quote }), ...(source && { source }), ...question }, ref: { decision: r.key, itemIds: open.map((i) => i.id) } };
    }
    case "Missing": {
      const question = questionFor(document, analysis, decision);
      return { kind: "row", status: "Missing", item: { label: r.name, ...question }, ref: { decision: r.key, itemIds: [] } };
    }
    default: {
      // "Settled by you" / "Set by you": your decision, never shown as the client's. Their words, if any, stay quoted.
      const quote = r.clientSaid[0];
      // "Domain: already bought; Hosting: …": what they settled and what you chose, to approve together.
      const value = [r.clientValue, r.value].filter(Boolean).join("; ");
      return { kind: "row", status: "Added", item: { label: r.name, ...(value && { value }), ...(quote && { quote }) }, ref: { decision: r.key, itemIds: items.map((i) => i.id) } };
    }
  }
}

/**
 * The link's items and their refs, from the same document the Brief tab
 * shows: settled deliverables and decisions (C), unclear (U), missing (M),
 * out of scope (X) and lines you added (A). Ids are numbered per group.
 */
export function buildSnapshot(input: SnapshotInput): { items: ConfirmItem[]; refs: ConfirmRef[]; later: LaterLine[] } {
  const { analysis } = input;
  const document = buildBriefDocument({ title: input.title, date: new Date(0), analysis, doc: input.doc, edits: input.edits, replies: input.replies ?? { texts: [], sentences: [] } });
  const byId = new Map(analysis.items.map((i) => [i.id, i]));
  const drafts: Draft[] = [];
  for (const l of [...document.deliverables, ...document.additions.deliverables]) {
    if (l.tag === "Added by you") {
      drafts.push({ kind: "line", status: "Added", item: { label: l.line.text }, ref: { decision: null, itemIds: [] } });
      continue;
    }
    const item = byId.get(lineItemId(l.line.id));
    // Pages are one decision row ("Pages: home, menu, contact"), not one line per page.
    if (!item || item.decision === "pages") continue;
    const source = sourceText(l.line.sources) || undefined;
    const status: ConfirmStatus = l.tag === "Settled" ? "Confirmed" : "Added";
    drafts.push({ kind: "line", status, item: { label: l.line.text, ...(l.quote && { quote: l.quote }), ...(source && { source }) }, ref: { decision: item.decision, itemIds: [item.id] } });
  }
  for (const r of document.allDecisions) drafts.push(rowDraft(r, analysis, document));
  for (const l of document.scope.outOfScope) {
    const item = byId.get(lineItemId(l.line.id));
    const source = sourceText(l.line.sources) || undefined;
    drafts.push({ kind: "line", status: "OutOfScope", item: { label: l.line.text, ...(l.quote && { quote: l.quote }), ...(source && { source }) }, ref: { decision: item?.decision ?? null, itemIds: item ? [item.id] : [] } });
  }

  const items: ConfirmItem[] = [];
  const refs: ConfirmRef[] = [];
  for (const status of STATUS_ORDER) {
    drafts
      .filter((d) => d.status === status)
      .forEach((d, k) => {
        const id = `${STATUS_PREFIX[status]}${k + 1}`;
        // Fixed key order: the hash is over this exact JSON.
        items.push({ id, label: d.item.label, status, ...pick(d.item) });
        refs.push({ id, label: d.item.label, status, ...d.ref, kind: d.kind });
      });
  }
  // Put off by the client: shown on their page, and nothing to agree to yet.
  const later = document.scope.later.map((l): LaterLine => ({ label: l.line.text, ...(l.quote && { quote: l.quote }) }));
  return { items, refs, later };
}

export interface ParsedLine {
  kind: MarkKind;
  id: string;
  label: string;
  /** The client's words (change or answer); null for a confirmation or "not sure". */
  note: string | null;
  /** Offsets in the reply of the note (or, for a confirmation, of the label or id). */
  start: number;
  end: number;
}

export interface ParsedReply {
  version: string;
  /** The name the client typed. */
  name?: string;
  lines: ParsedLine[];
  /** Non-empty lines after the header that aren't item lines: shown as not matched. */
  other: string[];
}

/** "BriefReady confirmation · v1a2b3c4d", tolerant of what chat apps do to "·" and spaces. */
const HEADER = /BriefReady\s*confirmation\s*[·•∙.\-–—:|,]*\s*v\s*([0-9a-f]{8})\b/i;
/** Optional "[27/12, 10:30] Name: " (a copied WhatsApp message), then the mark, then the id. */
const LINE = /^(\[[^\]]{1,40}\]\s*[^:]{0,40}:\s*)?([^\p{L}\p{N}]*?)\s*\b([CUMXAK]\d{1,3})\b[ \t]*(.*)$/u;
const CONFIRM_MARKS = /[✓✔✅☑√]/u;
const CHANGE_MARKS = /[✎✏✐✑✍📝✒]/u;
const ANSWER_MARKS = /[?？❓❔]/u;
/** `: "note"`, `: “note”` or a bare `: note`. */
const NOTE = /:\s*["“”]([\s\S]*?)["“”]?\s*$/u;

/** `: not sure`, never in quotes: the client pressed "Not sure". */
const UNSURE = /:\s*not (?:sure|now)\s*$/i;

/** Whether a pasted text is a confirmation-link reply (header with a version id). */
export function isConfirmationReply(text: string): boolean {
  return HEADER.test(text);
}

/**
 * Deterministic reader for the reply format. Marks a chat app replaced or
 * dropped are inferred from the line: words after a Missing item's id are an
 * answer, other words a change, no words a confirmation. Null without the header.
 */
export function parseConfirmationReply(text: string): ParsedReply | null {
  const header = HEADER.exec(text);
  if (!header) return null;
  const lines: ParsedLine[] = [];
  const other: string[] = [];
  let name = "";
  let at = header.index + header[0].length;
  const rest = text.slice(at);
  for (const rawLine of rest.split("\n")) {
    const lineStart = at;
    at += rawLine.length + 1;
    const line = rawLine.replace(/\r$/, "");
    if (!line.trim()) continue;
    // Only right under the header: a "From:" further down is the client's own text.
    const by = !name && lines.length + other.length === 0 ? BY_LINE.exec(line) : null;
    if (by) {
      name = cleanName(by[1]);
      continue;
    }
    const m = LINE.exec(line);
    if (!m) {
      other.push(line.trim());
      continue;
    }
    const [, prefix = "", mark, id, tail] = m;
    const tailStart = lineStart + line.length - tail.length;
    const noteMatch = NOTE.exec(tail);
    let label = tail.trim();
    let note: string | null = null;
    let start = tailStart;
    let end = tailStart + tail.trimEnd().length;
    if (noteMatch) {
      const inner = noteMatch[1];
      const quoted = /:\s*["“”]/.test(noteMatch[0]);
      const text = (quoted ? inner : noteMatch[0].replace(/^:\s*/, "")).replace(/["“”]\s*$/, "");
      const trimmed = text.trim();
      if (trimmed) {
        label = tail.slice(0, noteMatch.index).trim();
        const noteAt = tail.indexOf(trimmed, noteMatch.index);
        note = trimmed;
        start = tailStart + noteAt;
        end = start + trimmed.length;
      }
    }
    if (!note) {
      // A confirmation: the label (or the id) is the line's text.
      const labelAt = label ? tail.indexOf(label) : -1;
      start = labelAt >= 0 ? tailStart + labelAt : lineStart + prefix.length + line.slice(prefix.length).indexOf(id);
      end = labelAt >= 0 ? start + label.length : start + id.length;
    }
    const unsure = note === null && !id.startsWith("M") && !CONFIRM_MARKS.test(mark) && !CHANGE_MARKS.test(mark) && (ANSWER_MARKS.test(mark) || UNSURE.test(label));
    if (unsure) {
      label = label.replace(UNSURE, "").trim();
      const labelAt = label ? tail.indexOf(label) : -1;
      if (labelAt >= 0) end = tailStart + labelAt + label.length;
    }
    const kind: MarkKind = unsure
      ? "unsure"
      : CONFIRM_MARKS.test(mark)
      ? "confirm"
      : CHANGE_MARKS.test(mark)
        ? "change"
        : ANSWER_MARKS.test(mark)
          ? "answer"
          : note === null
            ? "confirm"
            : id.startsWith("M")
              ? "answer"
              : "change";
    // A change or answer needs the client's words; a "confirmation" of a Missing item says nothing.
    if ((kind !== "confirm" && kind !== "unsure" && note === null) || (kind === "confirm" && id.startsWith("M"))) {
      other.push(line.trim());
      continue;
    }
    lines.push({ kind, id, label, note: kind === "confirm" ? null : note, start, end });
  }
  // One line per id: the last one the client wrote wins.
  const lastById = new Map(lines.map((l) => [l.id, l]));
  return { version: header[1].toLowerCase(), ...(name && { name }), lines: lines.filter((l) => lastById.get(l.id) === l), other };
}

/** The marks and words of a reply, without spacing or line order: two copies of one reply are equal. */
const signature = (p: ParsedReply) => JSON.stringify([p.version, p.lines.map((l) => `${l.id} ${l.kind} ${oneLine(l.note ?? "")}`).sort(), p.other]);

/** Pasted after it arrived by itself, or pasted twice: the same reply as the latest one for that link. */
export function isAlreadyApplied(parsed: ParsedReply, texts: readonly string[]): boolean {
  const earlier = texts.map(parseConfirmationReply).filter((p) => p?.version === parsed.version).at(-1);
  return !!earlier && signature(earlier) === signature(parsed);
}

export const ALREADY_APPLIED = "Already applied: this is the same reply as before. Nothing was added twice.";

/**
 * A client can edit their reply and send it again: the new one replaces the
 * old. Its undecided updates go (`stale`), and a change you already decided on
 * is not asked again (`decided`, by line id).
 */
export function replaceEarlierReply(parsed: ParsedReply, state: ReplyState, records: readonly ConfirmReplyRecord[]): { state: ReplyState; decided: Set<string> } {
  const rounds = new Set(records.filter((r) => r.version === parsed.version).map((r) => r.round));
  const mine = (p: Proposal) => !!p.confirmation && rounds.has(p.round);
  const decided = new Set(
    parsed.lines
      .filter((l) => l.note !== null && state.proposals.some((p) => mine(p) && p.state !== "pending" && p.state !== "confirms" && p.confirmation!.line === l.id && oneLine(p.answer || p.quote) === oneLine(l.note!)))
      .map((l) => l.id),
  );
  const kept = state.proposals.filter((p) => !(mine(p) && p.state === "pending"));
  return { state: kept.length === state.proposals.length ? state : { ...state, proposals: kept }, decided };
}

// ---------------------------------------------------------------- reading the reply into proposals

/** Deterministic modality from the wording itself: the Evidence Lock then checks it again. */
function modalityOf(text: string): Modality {
  const signals = detectSignals(text, expandToClause(text, 0, text.length));
  if (signals.strongNegative) return "excluded";
  if (signals.weakNegative) return "weak_negative";
  if (signals.tentative) return "tentative";
  if (signals.conditional) return "conditional";
  return "required";
}

export interface NotMatched {
  id: string;
  label: string;
  reason: string;
}

export interface ConfirmationMatch {
  result: Pick<MatchResult, "sentences" | "proposals" | "unverified" | "unanswered" | "none">;
  version: string;
  /** The brief changed after the link was made: shown as a warning; ids are still mapped. */
  mismatch: boolean;
  notMatched: NotMatched[];
  /** Marked "Not sure": nothing changes, ask them. */
  unsure: { id: string; label: string; sentenceId: string; decision?: ChecklistDecision }[];
  /** Items the client left unmarked. */
  skipped: string[];
  /** Changes in a resent reply that you already decided on. */
  already: { id: string; label: string }[];
  record: Omit<ConfirmReplyRecord, "receivedAt" | "round">;
}

export interface ReadInput {
  reply: string;
  /** The analysis with accepted answers applied. */
  effective: AnalyzeResponse;
  /** The open questions as the client saw them (matchContext). */
  questions?: readonly MatchQuestion[];
  /** The links made for this brief; the reply's version picks one. */
  shares: readonly ConfirmShare[];
  /** The version the brief would have if shared now. */
  currentVersion: string;
  /** Refs of the brief as it is now: used when no stored link matches. */
  currentRefs: readonly ConfirmRef[];
  /** First reply sentence number (R…). */
  firstSentence: number;
  referenceDate?: Date;
  /** Line ids already decided in an earlier copy of this reply (replaceEarlierReply). */
  decided?: ReadonlySet<string>;
}

/**
 * The reply as proposals, by code alone. ✓ lines are "Client confirmed"
 * (information: the status is unchanged); ✎ lines change only that item,
 * through the usual accept / reject; ? lines answer that item's question.
 * Every ✎ and ? goes through the same quote and wording checks as any reply.
 */
export function readConfirmationReply(parsed: ParsedReply, input: ReadInput): ConfirmationMatch {
  const { reply, effective } = input;
  const share = input.shares.find((s) => s.version === parsed.version) ?? input.shares.at(-1);
  const refs = share?.refs ?? input.currentRefs;
  const mismatch = parsed.version !== input.currentVersion;
  const questions = input.questions ?? matchContext(effective, () => undefined);
  const byId = new Map(effective.items.map((i) => [i.id, i]));
  const notMatched: NotMatched[] = [];
  const unsure: ConfirmationMatch["unsure"] = [];
  const already: ConfirmationMatch["already"] = [];
  const sentences: Sentence[] = [];
  const confirms: ProposalDraft[] = [];
  const matches: MatchOutput["matches"] = [];
  const lineOf = new Map<string, { line: ParsedLine; ref: ConfirmRef; targets: string[] }>();
  const record = { version: parsed.version, ...(parsed.name && { name: parsed.name }), confirmed: [] as string[], changes: [] as string[], answers: [] as string[], unsure: [] as string[], notMatched: [] as string[], mismatch, total: refs.filter((r) => r.status !== "Missing").length };

  const questionFor = (decision: ChecklistDecision): MatchQuestion =>
    questions.find((q) => q.decision === decision && !q.settled && !q.dormant && !q.isNew) ??
    questions.find((q) => q.id === `D:${decision}`) ??
    questions.find((q) => q.isNew) ?? { id: NEW_TARGET, decision: "other", text: "Something new the brief doesn't cover yet", state: "Missing", evidence: [], isNew: true };

  for (const line of parsed.lines) {
    const ref = refs.find((r) => r.id === line.id);
    if (!ref) {
      notMatched.push({ id: line.id, label: line.label, reason: "No item with this id in the brief" });
      continue;
    }
    if (line.kind === "unsure") {
      const sentence: Sentence = { id: `R${input.firstSentence + sentences.length}`, text: reply.slice(line.start, line.end), start: line.start, end: line.end };
      sentences.push(sentence);
      unsure.push({ id: line.id, label: ref.label, sentenceId: sentence.id, ...(ref.decision && { decision: decisionOf(ref.decision) }) });
      record.unsure.push(line.id);
      continue;
    }
    if (line.kind !== "confirm" && input.decided?.has(line.id)) {
      already.push({ id: line.id, label: ref.label });
      (line.kind === "change" ? record.changes : record.answers).push(line.id);
      continue;
    }
    const targets = ref.itemIds.filter((id) => {
      const item = byId.get(id);
      return !!item && live(item);
    });
    const gone = ref.status !== "Missing" && ref.decision !== null && (ref.itemIds.length === 0 || targets.length === 0);
    if (gone || ref.decision === null) {
      notMatched.push({ id: line.id, label: ref.label, reason: ref.decision === null ? "A line you added: check it yourself" : "This item has changed since the link was made" });
      continue;
    }
    const decision = decisionOf(ref.decision);
    const question = questionFor(decision);
    const sentence: Sentence = { id: `R${input.firstSentence + sentences.length}`, text: reply.slice(line.start, line.end), start: line.start, end: line.end };
    sentences.push(sentence);
    lineOf.set(sentence.id, { line, ref, targets });
    if (line.kind === "confirm") {
      record.confirmed.push(line.id);
      confirms.push({
        questionId: question.id,
        decision: question.decision,
        question: question.text,
        label: `Client confirmed · ${ref.label}`,
        answer: "Correct",
        modality: "required",
        status: "Clear",
        modelStatus: "Clear",
        itemStatus: "Confirmed",
        reasons: ["confirmed by the client through the link"],
        sentenceId: sentence.id,
        quote: sentence.text,
        clause: sentence.text,
        offsets: { start: sentence.start, end: sentence.end },
        clauseOffsets: { start: sentence.start, end: sentence.end },
        aiContradiction: false,
        kind: "confirms",
        confirmation: { line: line.id, action: "confirm", targets, label: ref.label },
      });
      continue;
    }
    (line.kind === "change" ? record.changes : record.answers).push(line.id);
    const note = line.note ?? "";
    matches.push({
      questionId: question.id,
      sentenceId: sentence.id,
      quote: note,
      answer: note,
      // A decision keeps its name ("Launch date"); a deliverable is named by the client's new words.
      label: ref.kind === "line" && line.kind === "change" ? note.slice(0, 60) : ref.label,
      modality: modalityOf(note),
      status: "clear",
      contradicts: false,
      vagueTerms: [],
      kind: "answers",
    });
  }
  record.notMatched = notMatched.map((n) => n.id);

  // Each note is the client's whole answer to one item: read as one quote, never cut into pieces.
  const verified = verifyMatches(reply, sentences, { matches }, questions, input.referenceDate ?? new Date(), { wholeNotes: true });
  const proposals: ProposalDraft[] = [...confirms];
  for (const p of verified.proposals) {
    const first = (p.passages ?? [p])[0].sentenceId;
    const entry = lineOf.get(first);
    if (!entry) continue;
    proposals.push({
      ...p,
      confirmation: { line: entry.line.id, action: entry.line.kind === "change" ? "change" : "answer", targets: entry.line.kind === "change" ? entry.targets : [], label: entry.ref.label },
    });
  }
  const answered = new Set(parsed.lines.map((l) => l.id));
  const skipped = refs.filter((r) => r.status !== "Missing" && !answered.has(r.id)).map((r) => r.label);
  // Link replies answer what was asked of them: nothing is "unanswered".
  return { result: { sentences, proposals, unverified: verified.unverified, unanswered: [], none: [] }, version: parsed.version, mismatch, notMatched, unsure, skipped, already, record };
}

// ---------------------------------------------------------------- agreement state

export type AgreementStage = "Draft" | "Sent to client" | "Client replied" | "Agreed" | "Partially agreed";

export interface Agreement {
  stage: AgreementStage;
  /** "5 of 6 confirmed, 1 change requested"; "1 change accepted" once agreed. */
  detail: string | null;
}

/**
 * Draft → Sent to client → Client replied (updates waiting for you) →
 * Agreed (every item marked correct, or changed and the change accepted) / Partially agreed. From the latest reply.
 */
export function agreementOf(state: ConfirmationState | undefined, replies: Pick<ReplyState, "proposals">): Agreement {
  if (!state || state.shares.length === 0) return { stage: "Draft", detail: null };
  const last = state.replies.at(-1);
  // Turned off before anyone answered: nothing is out with the client.
  if (!last && state.shares.every((s) => s.revokedAt)) return { stage: "Draft", detail: null };
  if (!last) return { stage: "Sent to client", detail: null };
  const pending = replies.proposals.some((p: Proposal) => p.round === last.round && p.confirmation && p.state === "pending");
  const parts = [`${last.confirmed.length} of ${last.total} confirmed`];
  if (last.changes.length) parts.push(`${last.changes.length} change${last.changes.length === 1 ? "" : "s"} requested`);
  if (last.answers.length) parts.push(`${last.answers.length} answer${last.answers.length === 1 ? "" : "s"}`);
  if (last.unsure?.length) parts.push(`${last.unsure.length} not sure`);
  const detail = parts.join(", ");
  if (pending) return { stage: "Client replied", detail };
  // Every point was marked correct, or changed by the client and accepted by you: both sides now say the same.
  const own = replies.proposals.filter((p: Proposal) => p.round === last.round && p.confirmation?.action === "change");
  const changes = new Set(last.changes).size;
  if (changes > 0 && !last.unsure?.length && new Set(own.map((p) => p.confirmation!.line)).size === changes && own.every((p) => p.state === "accepted") && last.confirmed.length + changes === last.total)
    return { stage: "Agreed", detail: `${changes} change${changes === 1 ? "" : "s"} accepted` };
  const agreed = last.total > 0 && last.confirmed.length === last.total && last.changes.length === 0;
  return { stage: agreed ? "Agreed" : "Partially agreed", detail };
}

/** The brief's version now: what a link made now would carry. */
export function currentSnapshot(input: SnapshotInput): { version: string; items: ConfirmItem[]; refs: ConfirmRef[]; later: LaterLine[] } {
  const { items, refs, later } = buildSnapshot(input);
  return { version: makePayload(input.title, items).h, items, refs, later };
}

/** "Client replied · 1 change", "… · all correct", "… · 2 answers". */
export function replySummary(r: ConfirmReplyRecord): string {
  const count = (n: number, one: string) => (n ? `${n} ${one}${n === 1 ? "" : "s"}` : null);
  const parts = [count(r.changes.length, "change"), count(r.answers.length, "answer"), r.unsure?.length ? `${r.unsure.length} not sure` : null].filter(Boolean);
  if (parts.length) return parts.join(", ");
  return r.confirmed.length === r.total ? "all correct" : `${r.confirmed.length} of ${r.total} correct`;
}
