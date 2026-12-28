import { briefStatus, formatDay, type BriefStatus, type SavedBrief } from "./briefs";
import { agreementOf } from "./confirmation";

/** My briefs as a home screen: where each brief stands with the client, and the last thing that happened. Read from what is saved, never stored. */

/** The brief's status, and "Agreed" once the client signed off. What they asked for since is counted beside it: "Agreed · 3 updates". */
export type Standing = BriefStatus | { kind: "agreed"; label: string; pending: number };

export function standingOf(brief: SavedBrief): Standing {
  const status = briefStatus(brief);
  if (agreementOf(brief.confirmation, brief.replies).stage !== "Agreed") return status;
  const pending = status.kind === "review" ? status.pending : 0;
  return { kind: "agreed", label: `Agreed${pending ? ` · ${pending} update${pending === 1 ? "" : "s"}` : ""}`, pending };
}

export const FILTERS = [
  { id: "all", label: "All", none: "" },
  { id: "waiting", label: "Waiting on client", none: "Nothing is waiting on a client." },
  { id: "review", label: "Updates to review", none: "No updates to review." },
  { id: "agreed", label: "Agreed", none: "No client has agreed to a brief yet." },
] as const;
export type FilterId = (typeof FILTERS)[number]["id"];

/** An agreed brief with updates waiting is under both: it is agreed, and it needs you. */
export const inFilter = (filter: FilterId, standing: Standing) => filter === "all" || standing.kind === filter || (filter === "review" && standing.kind === "agreed" && standing.pending > 0);

/** The latest thing that happened: "Meera replied", "Client opened the link", "Sign-off link made". */
export function lastActivity(brief: SavedBrief): { text: string; at: string } {
  const share = brief.confirmation?.shares.at(-1);
  // A reply through the link carries the client's name and its own time; a pasted one only when it was matched.
  const signed = brief.replies.last?.confirmation ? brief.confirmation?.replies.at(-1) : undefined;
  const replyAt = signed?.receivedAt ?? brief.lastReplyAt;
  const events = [
    { text: "Brief created", at: brief.createdAt },
    brief.messageCopiedAt && { text: "Questions copied for the client", at: brief.messageCopiedAt },
    share?.linkId && { text: "Sign-off link made", at: share.sentAt },
    share?.seenAt && { text: "Client opened the link", at: share.seenAt },
    replyAt && { text: `${signed?.name ?? "Client"} replied`, at: replyAt },
  ].filter((e): e is { text: string; at: string } => !!e);
  // At the same minute, the later step wins.
  return events.reduce((a, b) => (Date.parse(b.at) >= Date.parse(a.at) ? b : a));
}

/** "just now", "12 min ago", "2 h ago", "yesterday", "3 days ago", then the date. */
export function timeAgo(iso: string, now: Date = new Date()): string {
  const minutes = Math.floor((now.getTime() - Date.parse(iso)) / 60_000);
  if (!Number.isFinite(minutes)) return "";
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((midnight(now) - midnight(new Date(iso))) / 86_400_000);
  if (days <= 0) return `${Math.floor(minutes / 60)} h ago`;
  if (days === 1) return "yesterday";
  return days < 7 ? `${days} days ago` : formatDay(iso);
}
