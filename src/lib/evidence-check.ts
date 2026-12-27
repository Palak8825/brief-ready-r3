import { reasonLabel, reasonLabels } from "./copy";
import type { ReviewStatus } from "./review";
import { NAMED_DAY_REASON, NEW_YEAR_REASON, type BriefItem } from "./status";

/**
 * "Exact words found ✓ · no hedging · AI review: kept": the three checks behind
 * an item, in one line. Read from what the pipeline recorded, so it says what
 * happened to this item and never more.
 */
export interface CheckPart {
  text: string;
  /** warn: this is what lowered the item. */
  tone: "ok" | "warn" | "plain";
}

const AI_REVIEW = "AI review: ";
const NOT_REVIEWED = "not reviewed";
const isDate = (r: string) => r.startsWith(`${NAMED_DAY_REASON}: `) || r.startsWith(`${NEW_YEAR_REASON}: `);
/** Facts about the wording that lower nothing. */
const NEUTRAL = /^(?:stated as |restated in |order channel|not online ordering|fulfilment without|both options of|possible later)/;

function wording(item: BriefItem): CheckPart[] {
  const own = item.reasons.filter((r) => !r.startsWith(AI_REVIEW) && r !== NOT_REVIEWED && !NEUTRAL.test(r) && !isDate(r) && r !== "settled by you" && r !== "decided by you");
  const dates = item.reasons.filter(isDate).map((r): CheckPart => ({ text: `date rule: ${reasonLabel(r)}`, tone: "ok" }));
  if (own.includes("explicit exclusion")) return [{ text: "clear “no” in the wording", tone: "ok" }, ...dates];
  const lowering = own.filter((r) => r !== "milestone condition");
  if (lowering.length === 0) return [...dates, { text: "no hedging", tone: "ok" }];
  const vague = lowering.flatMap((r) => /^vague: "(.+)"$/.exec(r)?.[1] ?? []);
  const rest = reasonLabels(lowering.filter((r) => !r.startsWith('vague: "')));
  return [
    ...dates,
    ...(vague.length ? [{ text: `vague ${vague.length === 1 ? "word" : "words"}: ${vague.map((v) => `“${v}”`).join(", ")}`, tone: "warn" as const }] : []),
    ...rest.map((text): CheckPart => ({ text: text[0].toLowerCase() + text.slice(1), tone: "warn" })),
  ];
}

function reviewed(item: BriefItem, status: ReviewStatus): CheckPart[] {
  if (item.decidedValue) return [{ text: "your choice", tone: "plain" }];
  if (item.settledByYou) return [{ text: "settled by you", tone: "plain" }];
  if (item.fromReply) return [{ text: "accepted by you", tone: "plain" }];
  if (item.reasons.some((r) => r.startsWith(AI_REVIEW))) return [{ text: "AI review: lowered to Unclear", tone: "warn" }];
  if (item.reasons.includes(NOT_REVIEWED)) return [{ text: "AI review: didn’t run", tone: "warn" }];
  // Who signs the work off is a fact, not a request: the review isn't asked about it. Nor about anything already unclear.
  if (item.status === "Confirmed" && item.decision !== "approval" && status === "done") return [{ text: "AI review: kept", tone: "ok" }];
  if (item.status === "Confirmed" && status === "disabled") return [{ text: "AI review: off", tone: "plain" }];
  return [];
}

export function evidenceCheck(item: BriefItem, status: ReviewStatus): CheckPart[] {
  if (item.status === "Rejected") return [{ text: "words not found in the message", tone: "warn" }];
  return [{ text: "Exact words found ✓", tone: "ok" }, ...wording(item), ...reviewed(item, status)];
}

export const evidenceLine = (parts: readonly CheckPart[]) => parts.map((p) => p.text).join(" · ");
