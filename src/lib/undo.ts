import type { BriefEdits, EditAction } from "./brief-doc";
import type { ReplyAction, ReplyState } from "./reply";

/** "Accepted · Undo": one click takes back the last decision, for ten seconds. */
export const UNDO_MS = 10_000;

export interface UndoStep {
  label: string;
  /** What the action was about, for the decision history ("Launch date"). */
  about?: string;
  edits: BriefEdits;
  replies: ReplyState;
}

const REPLY_LABEL: Partial<Record<ReplyAction["type"], string>> = {
  accept: "Accepted",
  reject: "Rejected",
  keepOpen: "Kept open",
  useReply: "Reply used",
  keepOriginal: "Original kept",
  choose: "Answer chosen",
  acceptAnyway: "Accepted as the client said it",
  decide: "Decided by you",
};
const EDIT_LABEL: Partial<Record<EditAction["type"], string>> = {
  useSuggestion: "Suggestion used",
  dismissSuggestion: "Suggestion dismissed",
  decideItem: "Decided by you",
  chooseStatement: "Statement chosen",
};

/** The toast's words for an action; null for one with nothing to take back (typing, ticking, its own undo). */
export function undoLabel(action: ReplyAction | EditAction, accepted = 0): string | null {
  if (action.type === "acceptClear") return accepted > 0 ? `Accepted ${accepted}` : null;
  return REPLY_LABEL[action.type as ReplyAction["type"]] ?? EDIT_LABEL[action.type as EditAction["type"]] ?? null;
}

/** Everything as it was before the step, and a line for the decision history saying so. */
export function takeBack(step: UndoStep, at: string): { edits: BriefEdits; replies: ReplyState } {
  const label = step.about ? `${step.label}: ${step.about}` : step.label;
  return { edits: step.edits, replies: { ...step.replies, undone: [...(step.replies.undone ?? []), { label, at }] } };
}
