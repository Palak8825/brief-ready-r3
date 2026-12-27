import { REPLY_TTL_SECONDS, type StoredReply } from "./confirm-reply";

/**
 * Server-only. Where a client's answers wait: Upstash Redis over its REST API,
 * each reply under its random link id, deleted by Redis after 7 days, a bare
 * "off" mark for a link its freelancer turned off, and the time a link was
 * first opened. Nothing else is ever written. Nothing here is logged.
 */
export const LINK_OFF = "off";

export interface ReplyStore {
  set(linkId: string, reply: StoredReply): Promise<void>;
  /** LINK_OFF once the link was turned off. */
  get(linkId: string): Promise<StoredReply | typeof LINK_OFF | null>;
  /** The reply (or LINK_OFF) together with when the client first opened the link. */
  read(linkId: string): Promise<LinkRecord>;
  /** The first time only; later calls change nothing. Expires with the link. */
  markSeen(linkId: string, at: string): Promise<void>;
  /** Stop sharing: the waiting reply is deleted and the link marked off for as long as it could have worked. */
  turnOff(linkId: string): Promise<void>;
}

export interface LinkRecord {
  reply: StoredReply | typeof LINK_OFF | null;
  seenAt: string | null;
}

const seenKey = (linkId: string) => `confirm-seen:${linkId}`;
const keyOf = (linkId: string) => `confirm-reply:${linkId}`;
const offKey = (linkId: string) => `confirm-off:${linkId}`;

export function upstashStore(url: string, token: string, fetcher: typeof fetch = fetch): ReplyStore {
  async function command(args: (string | number)[]): Promise<unknown> {
    const res = await fetcher(url, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(args),
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    const data = (await res.json().catch(() => null)) as { result?: unknown; error?: string } | null;
    if (!res.ok || !data || data.error) throw new Error(`storage answered ${res.status}`);
    return data.result;
  }
  const read = async (linkId: string): Promise<LinkRecord> => {
    const [value, off, seen] = (await command(["MGET", keyOf(linkId), offKey(linkId), seenKey(linkId)])) as unknown[];
    if (off) return { reply: LINK_OFF, seenAt: null };
    return { reply: typeof value === "string" ? (JSON.parse(value) as StoredReply) : null, seenAt: typeof seen === "string" ? seen : null };
  };
  return {
    read,
    async markSeen(linkId, at) {
      await command(["SET", seenKey(linkId), at, "EX", REPLY_TTL_SECONDS, "NX"]);
    },
    // Sent again: the new reply takes the old one's place, and the 7 days start over.
    async set(linkId, reply) {
      await command(["SET", keyOf(linkId), JSON.stringify(reply), "EX", REPLY_TTL_SECONDS]);
    },
    async get(linkId) {
      return (await read(linkId)).reply;
    },
    // The mark first: whatever happens to the second command, nothing is readable any more.
    async turnOff(linkId) {
      await command(["SET", offKey(linkId), "1", "EX", REPLY_TTL_SECONDS]);
      await command(["DEL", keyOf(linkId), seenKey(linkId)]);
    },
  };
}

const MEMORY_MAX = 500;

/** For running on your own computer without Upstash: this process's memory, gone when it stops. */
export function memoryStore(now: () => number = Date.now): ReplyStore {
  const replies = new Map<string, { reply: StoredReply | typeof LINK_OFF; until: number }>();
  const seen = new Map<string, { at: string; until: number }>();
  const put = (linkId: string, reply: StoredReply | typeof LINK_OFF) => {
    replies.delete(linkId);
    replies.set(linkId, { reply, until: now() + REPLY_TTL_SECONDS * 1000 });
    if (replies.size > MEMORY_MAX) replies.delete(replies.keys().next().value as string);
  };
  const get = (linkId: string) => {
    const entry = replies.get(linkId);
    if (!entry) return null;
    if (entry.until > now()) return entry.reply;
    replies.delete(linkId);
    return null;
  };
  return {
    async set(linkId, reply) {
      put(linkId, reply);
    },
    async turnOff(linkId) {
      put(linkId, LINK_OFF);
      seen.delete(linkId);
    },
    async markSeen(linkId, at) {
      if ((seen.get(linkId)?.until ?? 0) > now()) return;
      seen.set(linkId, { at, until: now() + REPLY_TTL_SECONDS * 1000 });
      if (seen.size > MEMORY_MAX) seen.delete(seen.keys().next().value as string);
    },
    async read(linkId) {
      const reply = get(linkId);
      const opened = seen.get(linkId);
      return { reply, seenAt: reply !== LINK_OFF && opened && opened.until > now() ? opened.at : null };
    },
    async get(linkId) {
      return get(linkId);
    },
  };
}

const local = globalThis as { briefReadyReplies?: ReplyStore };

/**
 * Upstash when its keys are set (KV_REST_API_* or UPSTASH_REDIS_REST_*: Vercel's
 * integration uses either pair of names). Without them: memory on localhost only, since a hosted app may answer
 * each request from another instance. Null means "not set up": the client's
 * page then offers the copy as its main way.
 */
export function replyStore(request: Request, env: Record<string, string | undefined> = process.env): ReplyStore | null {
  const url = env.KV_REST_API_URL?.trim() || env.UPSTASH_REDIS_REST_URL?.trim();
  const token = env.KV_REST_API_TOKEN?.trim() || env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (url && token) return upstashStore(url, token);
  const host = request.headers.get("host") ?? new URL(request.url).host;
  if (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) return (local.briefReadyReplies ??= memoryStore());
  return null;
}
