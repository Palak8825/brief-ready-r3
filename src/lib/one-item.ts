import type { Span } from "./clause";
import { decisionName } from "./copy";
import { pageNames } from "./pages";
import type { Sentence } from "./sentences";
import type { Decision } from "./schema";
import { parkedKind, PAYMENT_METHOD_MISSING, type BriefItem } from "./status";

/**
 * One decision, one item. The AI often splits a list the client gave in one
 * breath: "Home, Services and Contact" as three pages, "cash or UPI" as two
 * payments, "the signboard and our Instagram" as two uses. Code joins them again, so Review, the brief and the client's page
 * count the same things and show all of the client's words. Quotes stay exact:
 * a joined quote is one stretch of one sentence, and words from another
 * sentence are kept beside it.
 */

/** Between two quotes of one item, inside the curly quotes every screen puts around them: “Home and Contact” + “a gallery too”. */
export const QUOTE_JOIN = "” + “";

/** All the client's words behind these items, in the client's order. "The same again" from a later reply isn't repeated. */
export function wordsOf(items: readonly Pick<BriefItem, "quote" | "also">[]): string {
  const all = items.flatMap((i) => [i.quote, ...(i.also ?? []).filter((a) => a.adds).map((a) => a.quote)]);
  return [...new Set(all)].join(QUOTE_JOIN);
}

/** The pages an item names: as joined, or read from its quote. */
export const pagesOf = (i: Pick<BriefItem, "quote" | "pages">): string[] => i.pages ?? pageNames(i.quote);

const listOf = (xs: readonly string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const upperFirst = (t: string) => (t ? t[0].toLocaleUpperCase() + t.slice(1) : t);
const lowerFirst = (t: string) => (/^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t);

/** Settled by the client's words alone: your choices, conflicts and short answers keep their own items. */
const settled = (i: BriefItem) => i.status === "Confirmed" && !!i.offsets && !i.settledByYou && !i.decidedValue && !i.conflictsWith?.length && !i.shortAnswer && !i.answers && !i.derivedFrom && !(i.fromReply && (i.supersedes?.length || i.intoScope));

/** Only list words between two quotes: they are one stretch of one list. */
const LIST_GAP = /^(?:[\s,;&+/]|\b(?:and|aur|plus|or|ya|an?|the|page|pages)\b)*$/i;

const pageLabel = (i: BriefItem) => pagesOf(i).concat(pagesOf(i).length ? [] : [upperFirst(i.label.replace(/^pages?\s*:\s*/i, "").replace(/\s+pages?$/i, "").trim() || i.quote)]);

/** Every item pointing at one of `gone` now points at `kept`; what they replaced, `kept` replaced. */
function redirect(items: readonly BriefItem[], kept: BriefItem, gone: readonly BriefItem[]): void {
  const ids = new Set(gone.map((i) => i.id));
  for (const i of items) if (i.supersededBy && ids.has(i.supersededBy)) i.supersededBy = kept.id;
  const replaced = [...new Set([kept, ...gone].flatMap((i) => i.supersedes ?? []))];
  if (replaced.length) kept.supersedes = replaced;
}

/** Names a page we know, by its words or its label: "category filters on the Projects page" is a feature of one, not a page. */
const namesPage = (i: BriefItem) => pagesOf(i).length > 0 || pageNames(i.label).length > 0;

/** Several settled pages → one Pages item. */
export function joinPages(items: readonly BriefItem[], text: (sentenceId: string, at: Span) => string | null): BriefItem[] {
  const all = items.filter((i) => i.decision === "pages" && settled(i)).sort((a, b) => a.offsets!.start - b.offsets!.start);
  const listed = (a: BriefItem | undefined, b: BriefItem | undefined) => {
    const gap = a && b && a.sentenceId === b.sentenceId && a.offsets!.end <= b.offsets!.start ? text(a.sentenceId, { start: a.offsets!.end, end: b.offsets!.start }) : null;
    return gap !== null && LIST_GAP.test(gap);
  };
  // A name we don't know ("faculty profiles") counts as a page inside a list of them.
  const pages = all.filter((i, k) => namesPage(i) || listed(all[k - 1], i) || listed(i, all[k + 1]));
  if (pages.length < 2) return [...items];
  const [first, ...rest] = pages;
  const names = [...new Set(pages.flatMap(pageLabel))];
  const quotes: { sentenceId: string; quote: string; offsets: Span }[] = [];
  for (const i of pages) {
    const last = quotes.at(-1);
    const gap = last && last.sentenceId === i.sentenceId && last.offsets.end <= i.offsets!.start ? text(i.sentenceId, { start: last.offsets.end, end: i.offsets!.start }) : null;
    const joined = last && gap !== null && LIST_GAP.test(gap) ? text(i.sentenceId, { start: last.offsets.start, end: i.offsets!.end }) : null;
    if (last && joined !== null) quotes[quotes.length - 1] = { ...last, quote: joined, offsets: { start: last.offsets.start, end: i.offsets!.end } };
    // Two pages read from the same words: said once.
    else if (!last || last.sentenceId !== i.sentenceId || i.offsets!.end > last.offsets.end) quotes.push({ sentenceId: i.sentenceId, quote: i.quote, offsets: i.offsets! });
    for (const a of i.also ?? []) if (a.adds && a.offsets) quotes.push({ sentenceId: a.sentenceId, quote: a.quote, offsets: a.offsets });
  }
  const repeats = pages.flatMap((i) => (i.also ?? []).filter((a) => !a.adds));
  const also = [...quotes.slice(1).map((q) => ({ ...q, adds: true })), ...repeats];
  const one: BriefItem = { ...first, ...around(pages.filter((i) => i.sentenceId === first.sentenceId), first.sentenceId, text), label: `Pages: ${listOf(names)}`, pages: names, quote: quotes[0].quote, offsets: quotes[0].offsets, ...(also.length ? { also } : {}) };
  return swap(items, one, rest);
}

/**
 * Decisions that are never joined here: features (each its own deliverable),
 * how orders reach the customer, dates and budgets (two of them are a
 * conflict or a correction), and domain and hosting (two parts).
 */
const SEPARATE = new Set<Decision>(["project", "other", "online_ordering", "fulfilment", "blog", "analytics", "launch_date", "budget", "domain_hosting"]);

/** Open for its own wording ("modern", "warm"): not put off, not a choice between options. */
const vague = (i: BriefItem) => i.status === "Unclear" && !!i.offsets && !parkedKind(i) && !i.conflictsWith?.length && !i.shortAnswer && !i.answers && !i.options && !i.derivedFrom && !i.fromReply;

/** In a list, each value without what every one repeats: "android app for gym" → "Android app", "use on Instagram" → "Instagram". */
function inList(value: string, decision: Decision): string {
  if (decision === "platforms") return value.replace(/\s+for\s+.+$/i, "").replace(/\bandroid\b/gi, "Android").replace(/\bios\b/gi, "iOS").replace(/\biphone\b/gi, "iPhone");
  if (decision === "logo_usage") return value.replace(/^(?:(?:to\s+be\s+)?used?|using|usage)\s+(?:it\s+)?(?:on|in|for|at|as)\s+(?=\S)/i, "");
  return value;
}

/** "Modern style" → "modern", "Instagram usage" → "Instagram": the value, spelled as the client did. */
function valueIn(i: BriefItem, name: string): string {
  const bare = i.label.replace(new RegExp(`^${name}\\s*:\\s*`, "i"), "").replace(/\s+(?:usage|style|payments?|screens?|colou?rs?|formats?)$/i, "").replace(/^["“](.*)["”]$/, "$1").trim();
  const at = i.quote.toLowerCase().indexOf(bare.toLowerCase());
  return !bare ? i.quote : at >= 0 ? i.quote.slice(at, at + bare.length) : lowerFirst(bare);
}

/** Every other decision: several settled answers, or several vague words in one sentence → one item. */
export function joinDecisions(items: readonly BriefItem[], text: (sentenceId: string, at: Span) => string | null, only?: (d: Decision) => boolean): BriefItem[] {
  let out = [...items];
  for (const decision of new Set(items.map((i) => i.decision))) {
    if (SEPARATE.has(decision) || decision === "pages" || (only && !only(decision))) continue;
    const mine = out.filter((i) => i.decision === decision);
    const open = mine.filter(vague);
    const groups = [mine.filter(settled), ...[...new Set(open.map((i) => i.sentenceId))].map((id) => open.filter((i) => i.sentenceId === id))];
    for (const group of groups) {
      if (group.length < 2) continue;
      const [first, ...rest] = [...group].sort((a, b) => a.offsets!.start - b.offsets!.start);
      const quotes: { sentenceId: string; quote: string; offsets: Span }[] = [];
      for (const i of [first, ...rest]) {
        const last = quotes.at(-1);
        const at = last && last.sentenceId === i.sentenceId ? { start: last.offsets.start, end: Math.max(last.offsets.end, i.offsets!.end) } : null;
        // Someone else's words in between ("cash for the deposit, a blog, UPI"): two quotes, never one stretch over them.
        const crossed = at && out.some((o) => !group.includes(o) && o.offsets && o.offsets.start < at.end && o.offsets.end > at.start);
        const words = at && !crossed ? text(i.sentenceId, at) : null;
        if (at && words !== null) quotes[quotes.length - 1] = { sentenceId: i.sentenceId, quote: words, offsets: at };
        else quotes.push({ sentenceId: i.sentenceId, quote: i.quote, offsets: i.offsets! });
      }
      const name = decisionName(decision);
      const also = [...quotes.slice(1).map((q) => ({ ...q, adds: true })), ...group.flatMap((i) => i.also ?? [])];
      const hedges = group.flatMap((i) => i.hedgeOffsets ?? []);
      const one: BriefItem = {
        ...first,
        ...around(group.filter((i) => i.sentenceId === first.sentenceId), first.sentenceId, text),
        label: `${name}: ${listOf([...new Set([first, ...rest].map((i) => inList(valueIn(i, name), decision)))])}`,
        reasons: [...new Set(group.flatMap((i) => i.reasons))],
        quote: quotes[0].quote,
        offsets: quotes[0].offsets,
        ...(also.length ? { also } : {}),
        ...(hedges.length ? { hedgeOffsets: hedges } : {}),
      };
      out = swap(out, one, rest);
    }
  }
  return out;
}

/** The clause the joined words sit in: every joined clause of that sentence. */
function around(items: readonly BriefItem[], sentenceId: string, text: (sentenceId: string, at: Span) => string | null): Pick<BriefItem, "clause" | "clauseOffsets"> | Record<string, never> {
  const clauses = items.flatMap((i) => (i.clauseOffsets ? [i.clauseOffsets] : []));
  if (!clauses.length) return {};
  const at = { start: Math.min(...clauses.map((c) => c.start)), end: Math.max(...clauses.map((c) => c.end)) };
  const clause = text(sentenceId, at);
  return clause === null ? {} : { clause, clauseOffsets: at };
}

/** "Payment at the salon only, cash or UPI", split into a place with no method and two methods → one item with the whole phrase. */
export function joinPayments(items: readonly BriefItem[], text: (sentenceId: string, at: Span) => string | null): BriefItem[] {
  let out = [...items];
  /** Open only because these words name no method: the same sentence does. */
  const noMethod = (i: BriefItem) => i.status === "Unclear" && !!i.offsets && !i.derivedFrom && !i.conflictsWith?.length && i.reasons.every((r) => r === PAYMENT_METHOD_MISSING || r.startsWith("stated as ")) && i.reasons.includes(PAYMENT_METHOD_MISSING);
  for (const sentenceId of new Set(items.map((i) => i.sentenceId))) {
    const same = out.filter((i) => i.decision === "payment" && i.sentenceId === sentenceId && (settled(i) || noMethod(i)));
    const named = same.filter(settled);
    if (same.length < 2 || named.length === 0) continue;
    // Something ruled out or put off in the same sentence ("cash for now, UPI later") is its own item, never part of this phrase.
    const start = Math.min(...same.map((i) => i.offsets!.start));
    const end = Math.max(...same.map((i) => i.offsets!.end));
    if (out.some((i) => !same.includes(i) && i.sentenceId === sentenceId && i.offsets && i.offsets.start < end && i.offsets.end > start)) continue;
    const quote = text(sentenceId, { start, end });
    if (quote === null) continue;
    const said = lowerFirst(quote.replace(/^payments?\b\s*(?:is\s+|will\s+be\s+|[:,-]\s*)?/i, "").replace(/[.\s]+$/, ""));
    const clauses = same.flatMap((i) => (i.clauseOffsets ? [i.clauseOffsets] : []));
    const clauseOffsets = { start: Math.min(start, ...clauses.map((c) => c.start)), end: Math.max(end, ...clauses.map((c) => c.end)) };
    const also = same.flatMap((i) => i.also ?? []);
    const one: BriefItem = { ...named[0], label: `Payment: ${said || quote}`, quote, offsets: { start, end }, clause: text(sentenceId, clauseOffsets) ?? quote, clauseOffsets, ...(also.length ? { also } : {}) };
    out = swap(out, one, same.filter((i) => i !== named[0]));
  }
  return out;
}

function swap(items: readonly BriefItem[], one: BriefItem, gone: readonly BriefItem[]): BriefItem[] {
  const drop = new Set(gone.map((i) => i.id));
  const out = items.filter((i) => !drop.has(i.id)).map((i) => (i.id === one.id ? one : { ...i }));
  redirect(out, one, gone);
  return out;
}

/** Reads the exact words at offsets, inside one sentence only. */
export function textIn(sentences: readonly Sentence[]): (sentenceId: string, at: Span) => string | null {
  return (sentenceId, at) => {
    const s = sentences.find((x) => x.id === sentenceId);
    return s && s.start <= at.start && at.end <= s.end ? s.text.slice(at.start - s.start, at.end - s.start) : null;
  };
}

export function joinSplitItems(items: readonly BriefItem[], sentences: readonly Sentence[]): BriefItem[] {
  const text = textIn(sentences);
  return joinDecisions(joinPayments(joinPages(items, text), text), text);
}
