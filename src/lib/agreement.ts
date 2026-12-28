import { confirmedCount } from "./agreed-stamp";
import { formatDay, formatDayTime, shortTime } from "./briefs";
import { linkExpiry, type ConfirmReplyRecord, type ConfirmShare, type ConfirmationState } from "./confirmation";
import type { Proposal, ReplyState } from "./reply";

/**
 * The agreement record: what the client confirmed, when, and in which version
 * of the brief. Read from the reply itself and from what you accepted, never
 * typed in. It is stamped once nothing from that reply is waiting for you, and
 * says so if the brief changes afterwards.
 */

const fromReply = (r: ConfirmReplyRecord, replies: Pick<ReplyState, "proposals">) => replies.proposals.filter((p: Proposal) => p.round === r.round && p.confirmation);
const waiting = (r: ConfirmReplyRecord, replies: Pick<ReplyState, "proposals">) => fromReply(r, replies).some((p) => p.state === "pending");

/**
 * The latest reply's stamp, brought up to date: set to the brief's version
 * once every update in it is decided, removed again when one is reopened.
 * The same object when nothing changes.
 */
export function stampReply(state: ConfirmationState, replies: Pick<ReplyState, "proposals">, version: string): ConfirmationState {
  const last = state.replies.at(-1);
  if (!last || waiting(last, replies) === (last.appliedVersion === undefined)) return state;
  const next = { ...last, appliedVersion: last.appliedVersion === undefined ? version : undefined };
  return { ...state, replies: [...state.replies.slice(0, -1), next] };
}

/** "Client confirmed version v3f2a9c1b on 28 Dec 2026, 14:32 · 5 of 6 points agreed, 1 changed". */
export function recordLine(r: ConfirmReplyRecord, replies: Pick<ReplyState, "proposals">): string {
  const changes = fromReply(r, replies).filter((p) => p.confirmation!.action === "change");
  const changed = changes.filter((p) => p.state === "accepted").length;
  // A change you turned down is not agreed, and the record says so.
  const declined = new Set(r.changes).size - changed;
  const parts = [`${r.confirmed.length} of ${r.total} points agreed`, `${changed} changed`, ...(declined > 0 ? [`${declined} asked for but not accepted`] : [])];
  // Nothing marked correct: they replied, they didn't confirm.
  if (r.name) {
    const who = `${r.confirmed.length > 0 ? "Confirmed" : "Replied"} by ${r.name}`;
    return `${who} on ${formatDayTime(r.receivedAt)} · version v${r.version} · ${parts.join(", ")}`;
  }
  const verb = r.confirmed.length > 0 ? "Client confirmed version" : "Client replied to version";
  return `${verb} v${r.version} on ${formatDayTime(r.receivedAt)} · ${parts.join(", ")}`;
}

/** What follows "Agreed" in the stamp: "Meera", "28 Dec 2026", "6 of 6 points agreed". The name only when the client typed one. */
export function agreedParts(state: ConfirmationState | undefined): string[] {
  const last = state?.replies.at(-1);
  if (!last) return ["by the client"];
  return [...(last.name ? [last.name] : []), formatDay(last.receivedAt), confirmedCount(last.confirmed.length, last.total, new Set(last.changes).size)];
}

export const EDITED_AFTER = "Edited after the client confirmed · send for confirmation again";

export interface AgreementRecord {
  /** The record, then EDITED_AFTER when it applies: the Brief tab, Copy, .md and PDF print exactly these. */
  lines: string[];
  edited: boolean;
  /** Brief items the client marked correct as "Not included". */
  notIncluded: ReadonlySet<string>;
}

/** The latest applied reply's record; null until the client replied and you decided on every change. */
export function agreementRecord(state: ConfirmationState, replies: Pick<ReplyState, "proposals">, currentVersion: string): AgreementRecord | null {
  const last = state.replies.at(-1);
  if (!last || last.appliedVersion === undefined || waiting(last, replies)) return null;
  const refs = state.shares.find((s) => s.version === last.version)?.refs ?? [];
  const confirmed = new Set(last.confirmed);
  // Also when the brief had already moved on before the reply came in.
  const edited = last.mismatch || last.appliedVersion !== currentVersion;
  return {
    lines: [recordLine(last, replies), ...(edited ? [EDITED_AFTER] : [])],
    edited,
    notIncluded: new Set(refs.filter((r) => r.status === "OutOfScope" && confirmed.has(r.id)).flatMap((r) => r.itemIds)),
  };
}

// ---------------------------------------------------------------- the link itself

export interface LinkStatus {
  state: "live" | "off" | "expired";
  line: string;
  /** "Link made 10:02 · Seen 10:14 · Replied 14:32": only what happened, in the order it happened. */
  times: string;
  /** Out with the client and not answered yet. */
  waiting: boolean;
  /** Made in this browser with a key: "Stop sharing" can turn it off. */
  canStop: boolean;
}

/** The latest link, as the Brief tab says it; null when none was ever made. */
export function linkStatus(shares: readonly ConfirmShare[], now: number = Date.now()): LinkStatus | null {
  const last = shares.at(-1);
  if (!last?.linkId) return null;
  const until = linkExpiry(last.sentAt);
  const at = (time: string) => shortTime(time, new Date(now));
  const answered = [last.seenAt && `Seen ${at(last.seenAt)}`, last.receivedAt && `Replied ${at(last.receivedAt)}`].filter(Boolean);
  // "Make a fresh link" on an unchanged brief is the same link again: what the client did came first.
  const again = [last.seenAt, last.receivedAt].some((t) => t && Date.parse(t) < Date.parse(last.sentAt));
  const times = (again ? [...answered, `Link made again ${at(last.sentAt)}`] : [`Link made ${at(last.sentAt)}`, ...answered]).join(" · ");
  const base = { times, waiting: false };
  if (last.revokedAt) return { ...base, state: "off", line: `You turned the link off on ${formatDayTime(last.revokedAt)}. Share again to make a new one.`, canStop: false };
  if (now >= until) return { ...base, state: "expired", line: `The link expired on ${formatDay(new Date(until).toISOString())}. Share again to make a new one.`, canStop: false };
  return { ...base, state: "live", waiting: !last.receivedAt, line: `Link works until ${formatDay(new Date(until).toISOString())}`, canStop: !!last.key };
}
