import type { Span } from "./clause";
import type { MessageTone, ToneSpan } from "./highlight";
import { findContradictions, type Proposal, type ReplyState } from "./reply";
import { isFreelancerLine, type Sentence } from "./sentences";
import type { BriefItem } from "./status";

/**
 * The Client reply tab's left column, display only: what each reply line did,
 * and which of the client's earlier words it replaces or would replace. Exact
 * offsets only, as toneSpans; statuses and proposals are never changed here.
 */

/** The earlier items a waiting proposal would replace: code-detected contradictions, or the item a confirmation-link change names. */
export function changedItems(p: Proposal, items: readonly BriefItem[]): BriefItem[] {
  const conflicts = findContradictions(p, items);
  if (conflicts.length > 0) return conflicts;
  if (p.confirmation?.action !== "change" || p.status !== "Clear" || p.kind) return [];
  return p.confirmation.targets.map((id) => items.find((i) => i.id === id)).filter((i): i is BriefItem => !!i && i.status !== "Superseded");
}

/** The client marked "Not included: Online payments" correct: they agreed to leave it out. */
export function confirmsExcluded(p: Pick<Proposal, "confirmation">, items: readonly BriefItem[]): boolean {
  const targets = p.confirmation?.action === "confirm" ? p.confirmation.targets : [];
  return targets.length > 0 && targets.every((id) => items.find((i) => i.id === id)?.status === "OutOfScope");
}

/** The name on a "marked correct" line: "Payment", and "No online payments" for something left out. */
export function confirmedName(p: Pick<Proposal, "confirmation" | "label">, items: readonly BriefItem[]): string {
  const name = p.label.replace(/^Client confirmed · /, "");
  if (!confirmsExcluded(p, items) || /\b(?:no|not|without|never|don[’']?t)\b/i.test(name)) return name;
  return `No ${/^[A-Z][a-z]/.test(name) ? name[0].toLowerCase() + name.slice(1) : name}`;
}

/** What the client did on the sign-off link, where a reply line holds the item's name and not their words: "✓ marked correct". */
export function markedLines(proposals: readonly Pick<Proposal, "confirmation" | "sentenceId">[], items: readonly BriefItem[], unsure: readonly { sentenceId: string }[] = []): Map<string, string> {
  return new Map([
    ...proposals.filter((p) => p.confirmation?.action === "confirm").map((p) => [p.sentenceId, confirmsExcluded(p, items) ? "✓ marked correct as not included" : "✓ marked correct"] as const),
    ...unsure.map((u) => [u.sentenceId, "? marked not sure"] as const),
  ]);
}

/** Green: answers or confirms. Red: changes a decision. Amber: still vague. Null: you rejected it. */
export function lineTone(p: Proposal, items: readonly BriefItem[]): MessageTone | null {
  if (p.state === "rejected") return null;
  if (p.state === "confirms") return "confirmed";
  if (p.state === "kept_original" || p.supersedes?.length) return "out";
  if (p.state === "kept_open") return "unclear";
  if (p.state === "pending" && (p.innerConflict?.length || changedItems(p, items).length > 0)) return "out";
  if (p.settledByYou) return "confirmed";
  return p.status === "Clear" && p.kind !== "reopens" && p.kind !== "later" ? "confirmed" : "unclear";
}

/** True when the words at these offsets are exactly the quote, in one of the client's own sentences. */
function exact(sentences: readonly Sentence[], at: Span | null, quote: string): at is Span {
  if (!at || at.start >= at.end) return false;
  const s = sentences.find((x) => x.start <= at.start && at.end <= x.end);
  return !!s && !isFreelancerLine(s) && s.text.slice(at.start - s.start, at.end - s.start) === quote;
}

/** The reply's words, coloured by what they did; each leads to its proposal. */
export function replyLineSpans(replies: Pick<ReplyState, "sentences" | "proposals">, items: readonly BriefItem[], /** After the agreement: "out" for a request, whatever it says; "unclear" for a line only the rule saw. */ since?: ReadonlyMap<string, MessageTone>): ToneSpan[] {
  return replies.proposals.flatMap((p) => {
    const did = lineTone(p, items);
    if (!did) return [];
    const tone = since?.get(p.id) ?? did;
    return (p.passages?.length ? p.passages : [p])
      .filter((x) => exact(replies.sentences, x.offsets, x.quote))
      .map((x) => ({ ...x.offsets, tone, itemId: `proposal:${p.id}`, link: { kind: "proposal" as const, id: p.id } }));
  });
}

/** The request's words a reply replaced ("→ R5"), or would replace if you use it ("→ R5?"). */
export function replacedSpans(
  request: readonly Sentence[],
  replies: Pick<ReplyState, "proposals">,
  items: readonly BriefItem[],
): (ToneSpan & { by: string })[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  const out: (ToneSpan & { by: string })[] = [];
  for (const i of items) {
    const later = i.status === "Superseded" ? byId.get(i.supersededBy ?? "") : undefined;
    if (later && exact(request, i.offsets, i.quote)) out.push({ ...i.offsets, tone: "replaced", itemId: i.id, by: later.sentenceId });
  }
  for (const p of replies.proposals) {
    if (p.state !== "pending") continue;
    for (const i of changedItems(p, items)) {
      if (exact(request, i.offsets, i.quote) && !out.some((x) => x.itemId === i.id)) out.push({ ...i.offsets, tone: "out", itemId: i.id, by: `${p.sentenceId}?` });
    }
  }
  return out;
}
