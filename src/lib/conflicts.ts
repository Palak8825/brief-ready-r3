import type { BriefEdits } from "./brief-doc";
import { buildChecklist } from "./checklist";
import { SETTLED_BY_YOU_REASON } from "./clause";
import { buildQuestions } from "./questions";
import type { BriefItem } from "./status";
import type { AnalyzeResponse } from "./types";

/**
 * "The client said two different things. Pick the one that stands."
 * The client's own message disagrees with itself (status.ts marks both
 * statements); code never picks. Your choice is layered on the analysis: the
 * chosen statement settles the decision as yours, the other stays as evidence.
 */

export const CONFLICT_REASON = "conflicting statements";

export interface Conflict {
  decision: BriefItem["decision"];
  /** Two or more statements that can't all stand, in message order. */
  options: BriefItem[];
}

const live = (i: BriefItem) => i.status === "Unclear" || i.status === "OutOfScope";
const inOrder = (a: BriefItem, b: BriefItem) => (a.offsets?.start ?? 0) - (b.offsets?.start ?? 0);

/** Every conflict still waiting for a choice. Statements linked through each other form one conflict. */
export function openConflicts(items: readonly BriefItem[]): Conflict[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  const seen = new Set<string>();
  const out: Conflict[] = [];
  for (const first of items) {
    if (seen.has(first.id) || !first.conflictsWith?.length || !live(first)) continue;
    const group: BriefItem[] = [];
    const queue = [first.id];
    for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
      const item = byId.get(id);
      if (!item || seen.has(id) || !live(item)) continue;
      seen.add(id);
      group.push(item);
      queue.push(...(item.conflictsWith ?? []));
    }
    if (group.length > 1) out.push({ decision: first.decision, options: group.sort(inOrder) });
  }
  return out;
}

const firstWords = (text: string) => text.trim().split(/\s+/).slice(0, 3).join(" ");

/**
 * The analysis with changed items: a new checklist, the questions about the
 * touched decisions dropped once they are settled, and a question for anything
 * the change brings up. Other questions keep their ids and your edits.
 */
function recompute(analysis: AnalyzeResponse, items: BriefItem[], touched: ReadonlySet<string>): AnalyzeResponse {
  const { rows, coverage, resolution } = buildChecklist(items);
  const settled = new Set(rows.filter((r) => r.state === "Settled").map((r) => r.decision as string));
  const before = new Set(analysis.checklist.filter((r) => r.state !== "Dormant").map((r) => r.decision));
  const kept = analysis.questions.filter((q) => !(q.decision && touched.has(q.decision) && settled.has(q.decision)));
  const added = buildQuestions(items, rows, analysis.sentences)
    .filter((q) => q.decision && !before.has(q.decision))
    .map((q) => ({ ...q, id: `N:${q.decision}`, defaultIncluded: true }));
  return { ...analysis, items, checklist: rows, coverage, resolution, questions: [...kept, ...added] };
}

/** The analysis with your choices applied (edits.chosen: the kept item's id, and when you chose it). */
export function withChosen(analysis: AnalyzeResponse, edits: Pick<BriefEdits, "chosen">): AnalyzeResponse {
  const chosen = edits.chosen ?? {};
  let items = analysis.items;
  const touched = new Set<string>();
  for (const { decision, options } of openConflicts(analysis.items)) {
    const kept = options.find((o) => o.id in chosen);
    if (!kept) continue;
    touched.add(decision);
    const lost = new Set(options.filter((o) => o !== kept).map((o) => o.id));
    items = items.map((i): BriefItem => {
      if (i.id === kept.id) {
        const next: BriefItem = {
          ...i,
          status: i.status === "OutOfScope" ? "OutOfScope" : "Confirmed",
          reasons: [SETTLED_BY_YOU_REASON, ...i.reasons.filter((r) => r !== CONFLICT_REASON)],
          settledByYou: true,
          supersedes: [...(i.supersedes ?? []), ...lost],
        };
        delete next.conflictsWith;
        return next;
      }
      if (!lost.has(i.id)) return i;
      const next: BriefItem = { ...i, status: "Superseded", supersededBy: kept.id, correctionMarker: firstWords(kept.quote), reasons: [...i.reasons.filter((r) => r !== CONFLICT_REASON), `you chose ${kept.sentenceId}`] };
      delete next.conflictsWith;
      return next;
    });
  }
  return touched.size ? recompute(analysis, items, touched) : analysis;
}

/** "Chose R5 over S3", for the decision history. */
export function choicesMade(items: readonly BriefItem[], edits: Pick<BriefEdits, "chosen">): { id: string; kept: BriefItem; over: BriefItem[]; at: string }[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  return Object.entries(edits.chosen ?? {}).flatMap(([id, at]) => {
    const kept = byId.get(id);
    const over = (kept?.supersedes ?? []).map((x) => byId.get(x)).filter((x) => x !== undefined && x.reasons.some((r) => r.startsWith("you chose "))) as BriefItem[];
    return kept && over.length ? [{ id, kept, over, at }] : [];
  });
}
