import { decisionName, formatIsoDate } from "./copy";
import { dayOf, extraDays, MAX_CHANGE_NOTE, rupees, termsLine, type AgreedVersion, type ChangeKind, type ChangeLink, type ChangeRecord, type ConfirmationState, type ConfirmItem, type ConfirmRef, type LinkChange, type SignedLine } from "./confirm-link";
import { sourceLabel } from "./conversation";
import { sameAmount } from "./budget-range";
import type { Answer } from "./confirm-reply";
import { agreementOf } from "./confirmation";
import { applyChange, asksOut, findContradictions, leftToYou, NEW_TARGET, passagesOf, type Proposal, type ReplyState } from "./reply";
import { STATED_BUDGET } from "./missed";
import { lowerFirst } from "./shown-value";
import { isFreelancerLine, type Sentence } from "./sentences";
import { statesAmount, statesTerm } from "./stated-terms";
import { parkedKind, type BriefItem } from "./status";
import { sameTopic } from "./topics";
import type { AnalyzeResponse } from "./types";

/**
 * Change requests after the agreement. Once the client has agreed, whatever
 * they ask for next is measured against the version they agreed to. The AI only
 * finds which decision a message is about, as for any reply; code decides
 * whether it is already agreed, a change, new, or something that was left out
 * or put off. A fee, extra days or a note exist only when you type them, and
 * the brief changes only when the client approves, or you accept it as it is.
 */

export type ChangeClass = "same" | ChangeKind;

/** One answer each: a second one replaces the first. */
const ONE_VALUE = new Set(["launch_date", "budget", "visual_style", "approval", "done_criteria", "order_handling"]);

const inRow = (line: SignedLine, decision: string) => line.decision === decision || (decision === "online_ordering" && line.decision === "fulfilment");

/** The agreed version, from the link's own items and what the brief had put off. */
export function agreedVersion(reply: { round: number; version: string; name?: string; receivedAt: string }, now: { items: readonly ConfirmItem[]; refs: readonly ConfirmRef[] }, effective: Pick<AnalyzeResponse, "items">, sentences: readonly Sentence[]): AgreedVersion {
  const stateOf = { Confirmed: "in", Added: "in", OutOfScope: "out", Unclear: "open" } as const;
  const refs = new Map(now.refs.map((r) => [r.id, r]));
  const lines = now.items.flatMap((i): SignedLine[] => {
    if (i.status === "Missing") return [];
    const ref = refs.get(i.id);
    return [{ decision: ref?.decision ?? null, state: stateOf[i.status], label: i.label, ...(i.value && { value: i.value }), ...(i.quote && { quote: i.quote }), ...(i.source && { source: i.source }), itemIds: ref?.itemIds ?? [] }];
  });
  const later = effective.items
    .filter((i) => parkedKind(i) === "deferred")
    .map((i): SignedLine => ({ decision: i.decision, state: "later", label: i.label, quote: i.quote, source: sourceLabel(sentences, i.sentenceId), itemIds: [i.id] }));
  const put = new Set(later.flatMap((l) => l.itemIds));
  return {
    round: reply.round,
    version: reply.version,
    ...(reply.name && { name: reply.name }),
    at: reply.receivedAt,
    lines: [...lines.filter((l) => l.state !== "open" || !l.itemIds.some((id) => put.has(id))), ...later],
  };
}

/**
 * The state with the agreed version kept, the first time the brief is agreed
 * and again after a later sign-off. The same object when there is nothing to do.
 */
export function keepAgreed(state: ConfirmationState, replies: ReplyState, versionNow: string, now: () => Parameters<typeof agreedVersion>[1], effective: AnalyzeResponse): ConfirmationState {
  const last = state.replies.at(-1);
  if (!last || last.appliedVersion !== versionNow || state.agreed?.at === last.receivedAt || agreementOf(state, replies).stage !== "Agreed") return state;
  return { ...state, agreed: agreedVersion(last, now(), effective, [...effective.sentences, ...replies.sentences]) };
}

/**
 * The updates that came after the agreement and ask for something. A reply from
 * a sign-off link, "you decide", "no idea" and "maybe later" ask for nothing to
 * be approved: they stay ordinary updates. An amount or a date always asks.
 */
export const isLaterRequest = (p: Proposal, agreed: AgreedVersion | undefined) => !!agreed && p.round > agreed.round && !p.confirmation && (passagesOf(p).some((x) => statesTerm(x.quote)) || (p.kind !== "later" && p.status !== "Ambiguous" && !leftToYou(p)));

const words = (p: Proposal) => {
  // Two dates in one message: the last one is the request.
  const xs = passagesOf(p);
  const kept = p.innerConflict?.length ? [xs[Math.max(...p.innerConflict)]] : xs;
  return kept.length === 1 ? kept[0].quote : [...new Set(kept.map((x) => x.quote))].join(", ");
};
const lineOf = (l: SignedLine) => ({ label: l.label, quote: l.quote ?? l.value ?? "" });

/** Where one request stands against the agreed version, and the agreed line it is about. */
export function classify(p: Proposal, agreed: AgreedVersion, items: readonly BriefItem[]): { kind: ChangeClass; signed?: SignedLine } {
  const asked = { label: p.label, quote: words(p) };
  const row = agreed.lines.filter((l) => inRow(l, p.decision));
  const about = (l: SignedLine) => sameTopic(asked, lineOf(l));
  const given = row.filter((l) => l.state === "in");
  const signed = given.find(about) ?? given[0];
  const dropped = asksOut(p);
  const left = agreed.lines.find((l) => (l.state === "out" || l.state === "later") && (inRow(l, p.decision) || p.decision === "other" || l.decision === "other") && about(l));
  if (p.state === "confirms" || (dropped && left)) return { kind: "same", ...((left ?? signed) && { signed: left ?? signed }) };
  if (left && !dropped) return { kind: left.state === "out" ? "out" : "later", signed: left };
  if (!signed) return { kind: "new" };
  const same = !dropped && p.decision === "launch_date" && !!p.parsedDate && signed.itemIds.some((id) => items.find((i) => i.id === id)?.parsedDate === p.parsedDate);
  const samePrice = !dropped && p.decision === "budget" && sameAmount(asked.quote, signed.quote ?? signed.value ?? "");
  if (same || samePrice) return { kind: "same", signed };
  const replaces = findContradictions({ ...p, status: "Clear" }, items).length > 0;
  if (dropped || replaces || ONE_VALUE.has(p.decision) || p.kind === "changes" || p.kind === "reopens") return { kind: "change", signed };
  // "Add a gallery page too", "₹50 for gift wrapping": they never agreed to anything about it, so nothing is quoted beside it.
  return { kind: "new" };
}

export interface ChangeView {
  proposal: Proposal;
  kind: ChangeClass;
  /** Its place among the changes since the agreement; 0 for something already agreed. */
  n: number;
  label: string;
  words: string;
  source: string;
  signed?: SignedLine;
  /** Only the rule saw it: a light line that mentions an amount or a date, until you say it is a request. */
  mentions?: "an amount" | "a date";
  /** Absent until you do something with it. */
  record?: ChangeRecord;
}

const isName = (label: string, decision: Proposal["decision"]) => label.trim().toLowerCase() === decisionName(decision).toLowerCase();

/**
 * The last safety net for amounts and dates: a line with one that still ended
 * up under "not placed" becomes a request in the client's own words.
 */
export function placeTerms(replies: ReplyState): ReplyState {
  const round = replies.last?.round;
  return (replies.last?.unused ?? []).reduce((r, id) => {
    const s = r.sentences.find((x) => x.id === id);
    if (!round || !s || isFreelancerLine(s) || !statesTerm(s.text)) return r;
    const next = asRequest(r, id);
    return next === r ? r : { ...next, proposals: next.proposals.map((p, i) => (i === next.proposals.length - 1 ? { ...p, byCode: true } : p)) };
  }, replies);
}

/** Every request since the agreement, in the order it was made. Code only. */
export function changesOf(state: ConfirmationState, replies: ReplyState, analysis: Pick<AnalyzeResponse, "items" | "sentences">): ChangeView[] {
  const { agreed } = state;
  if (!agreed) return [];
  // What a change has replaced still counts as what was agreed.
  const items = analysis.items.map((i): BriefItem => (i.status === "Superseded" ? { ...i, status: "Confirmed" } : i));
  let n = 0;
  const recorded = (p: Proposal) => state.changes?.some((c) => c.proposalId === p.id);
  const light = (p: Proposal) => !!p.byCode && !p.raised && !recorded(p);
  return replies.proposals
    // Dismissed: listed with the updates already reviewed, where it can be brought back.
    .filter((p) => isLaterRequest(p, agreed) && !(light(p) && p.state === "rejected"))
    .map((p): ChangeView => {
      const record = state.changes?.find((c) => c.proposalId === p.id);
      // Decided already: read as it was asked, not against the brief it has since changed.
      const found = classify(record && p.state !== "confirms" ? { ...p, state: "pending" } : p, agreed, items.filter((i) => i.id !== `R${p.id}`));
      const { signed } = found;
      const kind = record?.kind ?? found.kind;
      const label = kind === "later" || kind === "out" || (kind === "change" && signed) ? signed!.label : isName(p.label, p.decision) ? decisionName(p.decision) : p.label;
      return { proposal: p, kind, n: kind === "same" || light(p) ? 0 : ++n, label, words: words(p), source: sourceLabel([...analysis.sentences, ...replies.sentences], p.sentenceId), ...(signed && { signed }), ...(kind !== "same" && light(p) && { mentions: statesAmount(words(p)) ? "an amount" : "a date" }), ...(record && { record }) };
    });
}

/** "We agreed on 15 January, right?": nothing to decide, so it never waits for you. */
export function settleSame(replies: ReplyState, views: readonly ChangeView[]): ReplyState {
  const same = new Set(views.filter((v) => v.kind === "same" && v.proposal.state === "pending").map((v) => v.proposal.id));
  return same.size ? { ...replies, proposals: replies.proposals.map((p) => (same.has(p.id) ? { ...p, state: "confirms" } : p)) } : replies;
}

/**
 * A line the AI couldn't place, and you say it is a request: "Make it a change
 * request". The client's whole sentence, in their own words; code files it under
 * Budget when it states one, and under nothing otherwise.
 */
export function asRequest(replies: ReplyState, sentenceId: string): ReplyState {
  const s = replies.sentences.find((x) => x.id === sentenceId);
  if (!s || !replies.last || replies.proposals.some((p) => passagesOf(p).some((x) => x.sentenceId === sentenceId))) return replies;
  const budget = STATED_BUDGET.test(s.text);
  const span = { start: s.start, end: s.end };
  const p: Proposal = {
    id: `P${replies.nextProposal}`,
    round: replies.last.round,
    state: "pending",
    questionId: budget ? "D:budget" : NEW_TARGET,
    decision: budget ? "budget" : "other",
    question: "",
    label: budget ? "Budget" : s.text.replace(/[\s.!?]+$/, ""),
    answer: s.text,
    sentenceId,
    quote: s.text,
    clause: s.text,
    offsets: span,
    clauseOffsets: span,
    status: "Clear",
    modelStatus: "Clear",
    itemStatus: "Confirmed",
    modality: "required",
    reasons: [],
    aiContradiction: false,
  };
  return { ...replies, proposals: [...replies.proposals, p], nextProposal: replies.nextProposal + 1, last: { ...replies.last, unused: replies.last.unused.filter((id) => id !== sentenceId) } };
}

/** "Make it a change request" on a line only the rule saw. It goes last, so no request already sent changes its number. */
export function raiseRequest(replies: ReplyState, id: string): ReplyState {
  const p = replies.proposals.find((x) => x.id === id && x.byCode && !x.raised);
  return p ? { ...replies, proposals: [...replies.proposals.filter((x) => x !== p), { ...p, raised: true }] } : replies;
}

/** The project's own budget: the new amount is in the client's words, so there is no fee to add. */
export const changesBudget = (v: Pick<ChangeView, "kind" | "proposal">) => v.kind === "change" && v.proposal.decision === "budget";

/** Still for you to look at: not sent, not decided. */
export const waitingForYou = (views: readonly ChangeView[]) => views.filter((v) => v.kind !== "same" && v.proposal.state === "pending" && (!v.record || v.record.state === "draft"));

export type ChangeTerms = Pick<ChangeRecord, "fee" | "days" | "note">;

const MAX_FEE = 100_000_000;
const MAX_DAYS = 365;

/** "4,000" → 4000. Nothing typed: no value. null: not a number we can use. */
function whole(text: string, max: number): number | null | undefined {
  const t = text.replace(/[₹,\s]/g, "");
  if (!t) return undefined;
  return /^\d+$/.test(t) && Number(t) <= max ? Number(t) : null;
}

/** What you typed on a card. An error names the box; nothing is guessed. */
export function readTerms(typed: { fee: string; days: string; note: string }): { terms: ChangeTerms } | { error: string } {
  const fee = whole(typed.fee, MAX_FEE);
  if (fee === null) return { error: "Write the fee as a whole number of rupees, like 4000, or leave it empty." };
  const days = whole(typed.days, MAX_DAYS);
  if (days === null) return { error: "Write the extra days as a whole number, like 5, or leave it empty." };
  const note = typed.note.replace(/\s+/g, " ").trim().slice(0, MAX_CHANGE_NOTE);
  return { terms: { ...(fee !== undefined && { fee }), ...(days !== undefined && { days }), ...(note && { note }) } };
}

/** The records with this one put in, or replaced. */
export function putRecord(state: ConfirmationState, view: Pick<ChangeView, "n" | "label" | "kind" | "proposal">, patch: Omit<ChangeRecord, "n" | "proposalId" | "label" | "since" | "kind">): ConfirmationState {
  const record: ChangeRecord = { n: view.n, proposalId: view.proposal.id, label: view.label, kind: view.kind as ChangeKind, since: state.agreed!.at, ...patch };
  return { ...state, changes: [...(state.changes ?? []).filter((c) => c.proposalId !== view.proposal.id), record].sort((a, b) => a.since.localeCompare(b.since) || a.n - b.n) };
}

/** Taken back: as if you had not touched it. */
export const dropRecord = (state: ConfirmationState, proposalId: string): ConfirmationState => ({ ...state, changes: (state.changes ?? []).filter((c) => c.proposalId !== proposalId) });

const termsOf = (r: ChangeTerms): ChangeTerms => ({ ...(r.fee !== undefined && { fee: r.fee }), ...(r.days !== undefined && { days: r.days }), ...(r.note && { note: r.note }) });
const sameTerms = (a: ChangeTerms, b: ChangeTerms) => a.fee === b.fee && a.days === b.days && (a.note ?? "") === (b.note ?? "");

/** One change as the client's page shows it. */
export function linkChange(v: ChangeView, terms: ChangeTerms): LinkChange {
  return { id: `K${v.n}`, kind: v.kind as ChangeKind, label: v.label, words: v.words, source: v.source, ...(v.signed && { was: v.signed.quote ?? v.signed.value ?? v.signed.label }), ...termsOf(terms) };
}

/** The changes that belong on the next link: this one, and any other still with the client. */
export const onNextLink = (views: readonly ChangeView[], id: string) => views.filter((v) => v.proposal.id === id || (v.record?.state === "sent" && v.proposal.state === "pending"));

/** What a change comes to: "add online payments", "change the launch date to 10 Jan 2027". */
export function doing(v: Pick<ChangeView, "kind" | "label" | "proposal" | "words">): string {
  // "Leave out the menu page", or a line you marked yourself: their words say it best.
  if (asksOut(v.proposal) || v.words.toLowerCase().startsWith(v.label.toLowerCase())) return `do this: “${v.words.replace(/[\s.!?]+$/, "")}”`;
  if (v.kind !== "change") return `add ${lowerFirst(v.label)}`;
  return `change the ${lowerFirst(v.label)}${v.proposal.parsedDate ? ` to ${formatIsoDate(v.proposal.parsedDate)}` : ""}`;
}

/** The message that goes with the link: a fixed sentence, filled with your own terms. No AI. */
export function changeMessage(changes: readonly { view: ChangeView; terms: ChangeTerms }[], agreed: Pick<AgreedVersion, "at">, link: string): string {
  const cost = (t: ChangeTerms) => [t.fee !== undefined && rupees(t.fee), t.days !== undefined && `${extraDays(t.days)} extra`].filter(Boolean).join(" · ");
  const note = (t: ChangeTerms) => (t.note ? ` ${t.note}` : "");
  if (changes.length === 1) {
    const [{ view, terms }] = changes;
    const price = cost(terms);
    return `Happy to ${doing(view)}. It’s outside the brief we agreed on ${dayOf(agreed.at)}, so here’s a small change${price ? `: ${price}` : ""}.${note(terms)} Please approve here:\n${link}`;
  }
  const list = changes.map(({ view, terms }, i) => `${i + 1}. ${doing(view)[0].toUpperCase()}${doing(view).slice(1)}${cost(terms) ? `: ${cost(terms)}` : ""}.${note(terms)}`);
  return `Happy to make these changes. They’re outside the brief we agreed on ${dayOf(agreed.at)}:\n${list.join("\n")}\nPlease approve here:\n${link}`;
}

export interface Decided {
  replies: ReplyState;
  confirmation: ConfirmationState;
  approved: number;
  notNow: number;
}

/**
 * The client's answers from a change link. An answer counts only for the exact
 * terms that link showed, and only while the change is still with the client:
 * a link opened twice, or one you have since sent again with another fee,
 * changes nothing.
 */
export function readChangeAnswers(link: Pick<ChangeLink, "terms">, answers: readonly Answer[], who: { name?: string; at: string }, now: { confirmation: ConfirmationState; replies: ReplyState; base: AnalyzeResponse; views: readonly ChangeView[] }): Decided {
  let { confirmation, replies } = now;
  let approved = 0;
  let notNow = 0;
  for (const a of answers) {
    const sent = link.terms.find((t) => t.id === a.id);
    const view = sent && now.views.find((v) => v.proposal.id === sent.proposalId);
    const record = view?.record;
    if (!sent || !record || !sameTerms(record, sent) || (record.state !== "sent" && record.state !== "not_now")) continue;
    const said = { ...termsOf(record), ...(record.sentAt && { sentAt: record.sentAt }), at: who.at, ...(who.name && { by: who.name }) };
    if (a.kind === "confirm") {
      const next = applyView(replies, now.base, view);
      if (next === replies) continue;
      replies = next;
      confirmation = putRecord(confirmation, view, { ...said, state: "approved" });
      approved++;
    } else if (a.kind === "unsure" && record.state === "sent") {
      confirmation = putRecord(confirmation, view, { ...said, state: "not_now" });
      notNow++;
    }
  }
  return { replies, confirmation, approved, notNow };
}

/** The brief with one change in it. What was put off or left out, and the one answer it replaces, stay as evidence. */
export function applyView(replies: ReplyState, base: AnalyzeResponse, v: ChangeView): ReplyState {
  const replaces = v.kind === "out" || v.kind === "later" || (v.kind === "change" && ONE_VALUE.has(v.proposal.decision)) ? (v.signed?.itemIds ?? []) : [];
  // "Also add online payments na", put off before as "Online payments": the brief names it as the agreement did.
  const named = (v.kind === "out" || v.kind === "later") && !asksOut(v.proposal);
  const from = named ? { ...replies, proposals: replies.proposals.map((p) => (p.id === v.proposal.id ? { ...p, label: v.label } : p)) } : replies;
  const next = applyChange(from, base, v.proposal.id, v.n, replaces);
  return next === from ? replies : next;
}

/** The record stays "as agreed" through a change both sides agreed to: only your own edits make it "Edited after". */
export function restamp(state: ConfirmationState, before: string, after: string): ConfirmationState {
  const last = state.replies.at(-1);
  if (!last || last.appliedVersion !== before) return state;
  return { ...state, replies: [...state.replies.slice(0, -1), { ...last, appliedVersion: after }] };
}

export interface ChangeTally {
  approved: number;
  free: number;
  waiting: number;
  notNow: number;
  fee: number;
  days: number;
  /** 1 when the client agreed, and one more for each change since. */
  version: number;
}

const since = (state: ConfirmationState | undefined) => (state?.changes ?? []).filter((c) => c.since === state!.agreed?.at);

/** Only what was approved counts in the fee and the days. */
export function tallyOf(state: ConfirmationState | undefined): ChangeTally | null {
  const all = since(state);
  const of = (s: ChangeRecord["state"]) => all.filter((c) => c.state === s);
  const approved = of("approved");
  if (!all.some((c) => c.state !== "draft" && c.state !== "declined")) return null;
  const sum = (key: "fee" | "days") => approved.reduce((n, c) => n + (c[key] ?? 0), 0);
  return { approved: approved.length, free: of("free").length, waiting: of("sent").length, notNow: of("not_now").length, fee: sum("fee"), days: sum("days"), version: 1 + approved.length + of("free").length };
}

/** "Since agreement: 3 changes · 2 approved · +₹9,000 · +12 days", and what is still with the client. */
export function tallyLine(t: ChangeTally): { line: string; waiting: string | null } {
  const total = t.approved + t.free + t.waiting + t.notNow;
  const parts = [`${total} ${total === 1 ? "change" : "changes"}`, `${t.approved} approved`, t.free > 0 && `${t.free} without charge`, t.fee > 0 && `+${rupees(t.fee)}`, t.days > 0 && `+${extraDays(t.days)}`, t.notNow > 0 && `${t.notNow} not now`];
  return { line: `Since agreement: ${parts.filter(Boolean).join(" · ")}`, waiting: t.waiting > 0 ? `${t.waiting} waiting for the client` : null };
}

export interface ChangeRow {
  n: number;
  /** The brief item the change became, once it is in the brief. */
  itemId: string;
  /** Beside that item: "Approved change · Meera · ₹2,000". */
  tag?: string;
  label: string;
  words: string;
  source: string;
  was?: string;
  terms: string;
  note?: string;
  outcome: string;
}

const OUTCOME: Record<ChangeRecord["state"], (r: ChangeRecord) => string> = {
  draft: () => "Not sent",
  sent: (r) => `Sent on ${dayOf(r.sentAt ?? r.since)}, waiting`,
  approved: (r) => `Approved by ${r.by ?? "the client"} on ${dayOf(r.at!)}`,
  not_now: (r) => `Not now, said by ${r.by ?? "the client"} on ${dayOf(r.at!)}`,
  free: (r) => `Accepted without charge on ${dayOf(r.at!)}`,
  declined: (r) => `Not done, decided on ${dayOf(r.at!)}`,
};

/** "Changes since agreement", for the Brief, Copy, .md and the PDF. Drafts are yours alone. */
export function changeRows(state: ConfirmationState | undefined, views: readonly ChangeView[]): ChangeRow[] {
  return since(state)
    .filter((c) => c.state !== "draft")
    .map((c) => {
      const v = views.find((x) => x.proposal.id === c.proposalId);
      const tag = c.state === "approved" ? ["Approved change", c.by, c.fee && rupees(c.fee)].filter(Boolean).join(" · ") : c.state === "free" ? "Change accepted without charge" : null;
      return { n: c.n, itemId: `R${c.proposalId}`, ...(tag && { tag }), label: c.label, words: v?.words ?? "", source: v?.source ?? "", ...(v?.signed && { was: v.signed.quote ?? v.signed.value ?? v.signed.label }), terms: termsLine(c), ...(c.note && { note: c.note }), outcome: OUTCOME[c.state](c) };
    });
}

/** The same for the decision history: "Change approved by Meera · ₹4,000 · +5 days · Online payments". No number: the client never sees yours. */
export function changeEvents(state: ConfirmationState | undefined): { title: string; at: string; settled: boolean }[] {
  return (state?.changes ?? []).flatMap((c) => {
    const cost = termsLine(c);
    const tail = `${cost ? ` · ${cost}` : ""} · ${c.label}`;
    const sent = c.sentAt ? [{ title: `Change sent for approval${tail}`, at: c.sentAt, settled: false }] : [];
    if (!c.at) return sent;
    const did = { approved: `approved by ${c.by ?? "the client"}`, not_now: `not now, said by ${c.by ?? "the client"}`, free: "accepted without charge", declined: "not done, decided by you", sent: "", draft: "" }[c.state];
    return did ? [...sent, { title: `Change ${did}${tail}`, at: c.at, settled: c.state === "approved" || c.state === "free" }] : sent;
  });
}

/** What the Brief shows of the changes, and every export prints. */
export interface ChangeTable {
  line: string;
  waiting: string | null;
  version: number;
  rows: ChangeRow[];
}

export function changeTable(state: ConfirmationState | undefined, views: readonly ChangeView[]): ChangeTable | null {
  const tally = tallyOf(state);
  const rows = changeRows(state, views);
  return rows.length ? { ...(tally ? tallyLine(tally) : { line: "Since agreement: no changes", waiting: null }), version: tally?.version ?? 1, rows } : null;
}

/**
 * The link's changes go back to drafts, with what you typed: the link is off, so
 * nobody can approve terms you are about to change.
 */
export function withdrawLink(state: ConfirmationState, linkId: string, at: string): ConfirmationState {
  const link = state.changeLinks?.find((l) => l.linkId === linkId);
  if (!link) return state;
  const on = new Set(link.terms.map((t) => t.proposalId));
  return {
    ...state,
    changes: state.changes?.map((c): ChangeRecord => (on.has(c.proposalId) && c.state === "sent" ? { ...c, state: "draft", sentAt: undefined } : c)),
    changeLinks: state.changeLinks!.map((l) => (l.linkId === linkId ? { ...l, revokedAt: at } : l)),
  };
}
