import { seenSchema } from "@/lib/confirm-schema";
import { replyStore } from "@/lib/confirm-store";
import { rateLimit } from "@/lib/rate-limit";

export const maxDuration = 15;

const json = (status: number, body: object) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

/**
 * The client opened the link: only the time is stored, under the link's random
 * id, for 7 days. The first time counts; opening it again changes nothing.
 */
export async function POST(request: Request): Promise<Response> {
  const limited = rateLimit(request, "confirm-seen");
  if (limited) return limited;
  const parsed = seenSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json(400, { error: "Unknown link" });
  const store = replyStore(request);
  if (!store) return json(503, { error: "not_configured" });
  try {
    await store.markSeen(parsed.data.linkId, new Date().toISOString());
    return json(200, { ok: true });
  } catch {
    console.error("confirm-reply: storage failed (seen)");
    return json(503, { error: "storage_down" });
  }
}
