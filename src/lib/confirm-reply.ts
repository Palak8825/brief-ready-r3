import type { z } from "zod";
import { buildReplyText, type ConfirmShare, type Mark } from "./confirm-link";
import type { answerSchema, confirmReplySchema } from "./confirm-schema";
import { REPLY_TTL_SECONDS } from "./confirm-send";

export * from "./confirm-send";

/**
 * The client's answers on their way back: the one thing the confirmation link
 * stores on our server, for up to 7 days. Answers only (an item id, a mark and
 * the client's own words): never the brief, its title, its items or quotes.
 * Client-safe: shared by /confirm, the freelancer's tab and the API route.
 */

/** How often a shared brief looks for its reply while its tab is visible. */
export const POLL_MS = 20_000;
/** The same on the judges' split screen, where the client's page is right beside the brief. */
export const BESIDE_POLL_MS = 3_000;

export type Answer = z.infer<typeof answerSchema>;
export type ConfirmReplyRequest = z.infer<typeof confirmReplySchema>;
/** What is stored under the link id. */
export interface StoredReply {
  version: string;
  answers: Answer[];
  name?: string;
  /** ISO time the server received it. */
  at: string;
}

/** The stored answers as the same plain-text reply the client could have copied: one reader for both paths. */
export function replyTextOf(reply: StoredReply, share: Pick<ConfirmShare, "refs">): string {
  const marks: Record<string, Mark> = Object.fromEntries(
    reply.answers.map((a) => [a.id, a.kind === "confirm" || a.kind === "unsure" ? { kind: a.kind } : { kind: a.kind, note: a.note }]),
  );
  // An id the link never had keeps its line, so it is listed as Not matched.
  const known = new Set(share.refs.map((r) => r.id));
  const unknown = reply.answers.filter((a) => !known.has(a.id)).map((a) => ({ id: a.id, label: "Unknown item", status: "Confirmed" as const }));
  return buildReplyText({ h: reply.version, items: [...share.refs, ...unknown] }, marks, reply.name);
}

/** The links of a brief still worth asking about: with an id, and made or answered within the storage time. */
export function linksToCheck<T extends Pick<ConfirmShare, "linkId" | "sentAt" | "receivedAt" | "revokedAt">>(shares: readonly T[], now: number = Date.now()): T[] {
  return shares.filter((s) => s.linkId && !s.revokedAt && now - Date.parse(s.receivedAt ?? s.sentAt) < REPLY_TTL_SECONDS * 1000).slice(-3);
}

export const isNewReply = (reply: StoredReply, share: Pick<ConfirmShare, "sentAt" | "receivedAt">) => !share.receivedAt || reply.at > share.receivedAt;

/** The reply waiting for a link; null when there is none yet, or it can't be read now (the next check tries again). */
export async function fetchReply(linkId: string, fetcher: typeof fetch = fetch): Promise<StoredReply | null> {
  return (await fetchLink(linkId, fetcher)).reply;
}

/** What is known about a link: its reply, and when the client first opened it. */
export async function fetchLink(linkId: string, fetcher: typeof fetch = fetch): Promise<{ reply: StoredReply | null; seenAt: string | null }> {
  try {
    const res = await fetcher(`/api/confirm-reply?linkId=${encodeURIComponent(linkId)}`, { cache: "no-store" });
    if (!res.ok) return { reply: null, seenAt: null };
    const body = (await res.json()) as { reply?: unknown; seenAt?: unknown };
    // Nothing yet, the usual answer: no need to fetch the rules that check it.
    if (body.reply == null && body.seenAt == null) return { reply: null, seenAt: null };
    const { seenAtSchema, storedSchema } = await import("./confirm-schema");
    return { reply: storedSchema.safeParse(body.reply).data ?? null, seenAt: seenAtSchema.safeParse(body.seenAt).data ?? null };
  } catch {
    return { reply: null, seenAt: null };
  }
}

export type StopResult = "ok" | "no_storage" | "failed";

/** Stop sharing one link. `no_storage`: this app has nowhere to keep the "off" mark. */
export async function stopSharing(key: string, fetcher: typeof fetch = fetch): Promise<StopResult> {
  try {
    const res = await fetcher("/api/confirm-reply", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ key }),
      signal: AbortSignal.timeout(15_000),
    });
    if (res.ok) return "ok";
    const data = (await res.json().catch(() => null)) as { error?: unknown } | null;
    return data?.error === "not_configured" ? "no_storage" : "failed";
  } catch {
    return "failed";
  }
}
