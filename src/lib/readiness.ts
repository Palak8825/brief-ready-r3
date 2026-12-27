import type { BriefEdits } from "./brief-doc";
import { decisionRows, type DecisionKey } from "./brief-document";
import type { Ratio } from "./checklist";
import { typeOf, type ProjectType } from "./project-type";
import { parkedKind } from "./status";
import type { AnalyzeResponse } from "./types";

/**
 * "Not ready to quote · 2 blockers: Pages (Missing) · Budget (Missing)".
 * The decisions a price depends on, still open. Code only: a decision is a
 * blocker when its row on the Brief is Missing or Unclear, so the verdict and
 * the document can't disagree. Something the client put off for later isn't one.
 */

/** The decisions whose question is High priority (questions.ts, project-type.ts), in document order. */
export const NEEDED_TO_QUOTE: Record<ProjectType, readonly DecisionKey[]> = {
  website: ["pages", "launch_date", "payment", "order_handling", "budget"],
  mobile_app: ["platforms", "core_screens", "user_accounts", "launch_date", "budget"],
  logo: ["logo_deliverables", "launch_date", "budget"],
};

export interface Blocker {
  key: DecisionKey;
  name: string;
  state: "Missing" | "Unclear";
}

export interface Readiness {
  ready: boolean;
  label: "Ready to quote" | "Not ready to quote";
  blockers: Blocker[];
  settled: Ratio;
}

/** "Order handling still open": what a price still waits for, in words that don't argue with "Client agreed". */
export function stillOpen(blockers: readonly Pick<Blocker, "name">[]): string {
  if (blockers.length > 3) return `${blockers.length} decisions still open before a quote`;
  const names = blockers.map((b) => b.name);
  return `${names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`} still open`;
}

export function readiness(analysis: AnalyzeResponse, edits: Pick<BriefEdits, "decisions" | "suggestions">): Readiness {
  const needed = NEEDED_TO_QUOTE[typeOf(analysis)];
  const byId = new Map(analysis.items.map((i) => [i.id, i]));
  const putOff = (key: DecisionKey) => {
    const items = (analysis.checklist.find((r) => r.decision === key)?.itemIds ?? []).map((id) => byId.get(id)).filter((i) => i !== undefined);
    return items.length > 0 && items.every((i) => parkedKind(i) === "deferred");
  };
  const rows = decisionRows(analysis, edits);
  const blockers = needed.flatMap((key): Blocker[] => {
    const row = rows.find((r) => r.key === key);
    if (!row || (row.status !== "Missing" && row.status !== "Unclear") || putOff(key)) return [];
    return [{ key, name: row.name, state: row.status }];
  });
  const ready = blockers.length === 0;
  return { ready, label: ready ? "Ready to quote" : "Not ready to quote", blockers, settled: analysis.resolution };
}
