import { z } from "zod";
import { cleanName, LINK_ID, MAX_CLIENT_NAME } from "./confirm-link";
import { MAX_ANSWER_CHARS } from "./confirm-send";

/** What the server accepts and stores for a confirmation link. Apart from confirm-reply.ts: the browser loads it only when there is a link to check. */

const id = z.string().regex(/^[CUMXA]\d{1,3}$/);
const note = z.string().trim().min(1).max(MAX_ANSWER_CHARS);
// Strict on purpose: a field of the brief (label, quote, title…) is refused, never stored.
export const answerSchema = z.discriminatedUnion("kind", [
  z.strictObject({ id, kind: z.literal("confirm") }),
  z.strictObject({ id, kind: z.literal("unsure") }),
  z.strictObject({ id, kind: z.literal("change"), note }),
  z.strictObject({ id, kind: z.literal("answer"), note }),
]);
export const linkIdSchema = z.string().regex(LINK_ID);
export const confirmReplySchema = z.strictObject({
  linkId: linkIdSchema,
  version: z.string().regex(/^[0-9a-f]{8}$/),
  answers: z.array(answerSchema).min(1).max(200),
  /** The client's name, as they typed it. Their page asks for it; a page opened before it did sends none. */
  name: z.string().trim().min(1).max(MAX_CLIENT_NAME).optional(),
});

/** The link was opened: its id and nothing else. The server adds the time. */
export const seenSchema = z.strictObject({ linkId: linkIdSchema });

/** Stop sharing: the key the link's id was made from (confirm-link.ts, linkIdOf). */
export const stopSharingSchema = z.strictObject({ key: linkIdSchema });

/** What comes back for a link. */
export const storedSchema = z.object({ version: z.string(), answers: z.array(answerSchema), at: z.string(), name: z.string().transform(cleanName).optional() });

export const seenAtSchema = z.string().refine((s) => !Number.isNaN(Date.parse(s)));
