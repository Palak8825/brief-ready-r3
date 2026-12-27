import { MAX_REPLY_BYTES, type StoredReply } from "@/lib/confirm-reply";
import { confirmReplySchema, linkIdSchema, stopSharingSchema } from "@/lib/confirm-schema";
import { LINK_OFF, replyStore } from "@/lib/confirm-store";
import { linkIdOf } from "@/lib/confirmation";
import { rateLimit } from "@/lib/rate-limit";

export const maxDuration = 15;

const json = (status: number, body: object) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

/** The client's one reply: only its answers, version and the name they typed are stored, under the link's random id, for 7 days. */
export async function POST(request: Request): Promise<Response> {
  const limited = rateLimit(request, "confirm-reply");
  if (limited) return limited;

  if (Number(request.headers.get("content-length") ?? 0) > MAX_REPLY_BYTES) return json(413, { error: "This reply is too long." });
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_REPLY_BYTES) return json(413, { error: "This reply is too long." });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return json(400, { error: "Request body must be JSON" });
  }
  const parsed = confirmReplySchema.safeParse(body);
  if (!parsed.success) return json(400, { error: "This reply can’t be read." });

  const store = replyStore(request);
  if (!store) return json(503, { error: "not_configured" });
  const { linkId, version, answers, name } = parsed.data;
  try {
    if ((await store.get(linkId)) === LINK_OFF) return json(410, { error: "off" });
    await store.set(linkId, { version, answers, ...(name && { name }), at: new Date().toISOString() } satisfies StoredReply);
    return json(200, { ok: true });
  } catch {
    // No reply text, no link id.
    console.error("confirm-reply: storage failed (write)");
    return json(503, { error: "storage_down" });
  }
}

/** "Stop sharing": the waiting reply is deleted and the link marked off. Takes the key only the freelancer's browser has. */
export async function DELETE(request: Request): Promise<Response> {
  const limited = rateLimit(request, "confirm-reply");
  if (limited) return limited;
  const parsed = stopSharingSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json(400, { error: "Unknown link" });
  const store = replyStore(request);
  if (!store) return json(503, { error: "not_configured" });
  try {
    await store.turnOff(linkIdOf(parsed.data.key));
    return json(200, { ok: true });
  } catch {
    console.error("confirm-reply: storage failed (turn off)");
    return json(503, { error: "storage_down" });
  }
}

/** The freelancer's tab asks whether a link has been answered; with &state=1 the client's page asks only whether it is off. */
export async function GET(request: Request): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const linkId = linkIdSchema.safeParse(query.get("linkId"));
  const limited = rateLimit(request, "confirm-reply-read");
  if (limited) return limited;
  if (!linkId.success) return json(400, { error: "Unknown link" });
  const store = replyStore(request);
  if (!store) return json(503, { error: "not_configured" });
  try {
    const { reply: stored, seenAt } = await store.read(linkId.data);
    const off = stored === LINK_OFF;
    if (query.has("state")) return json(200, { off });
    return json(200, off ? { reply: null, off } : { reply: stored, ...(seenAt && { seenAt }) });
  } catch {
    console.error("confirm-reply: storage failed (read)");
    return json(503, { error: "storage_down" });
  }
}
