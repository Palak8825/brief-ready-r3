import { buildBriefDoc, EMPTY_EDITS } from "./brief-doc";
import { EXAMPLE_TITLE } from "./briefs";
import { buildLinkPayload, buildReplyText, confirmUrl, currentSnapshot, LINK_ID, makePayload, newLinkId, type ConfirmRef, type Mark } from "./confirmation";
import { EMPTY_REPLIES } from "./reply";
import type { AnalyzeResponse } from "./types";

/**
 * The bakery example's confirmation link, to try both sides without a client:
 * /confirm#sample is the client's page, /?demo=confirmation the freelancer's.
 * Built from the committed precomputed analysis: no AI call.
 */

/** The one item the sample client changes, and how. */
export const DEMO_CHANGE = { label: "Payment", note: "Cash or UPI at the counter" };

export interface ConfirmationDemo {
  version: string;
  refs: ConfirmRef[];
  /** What the link shows the client. */
  items: ReturnType<typeof makePayload>["items"];
  /** The reply the sample client sends: every item they can confirm, Payment changed. */
  replyText: string;
}

/** The bakery example's confirmation link snapshot and the sample client's reply, exactly as the Brief tab would make them. */
export function confirmationDemo(analysis: AnalyzeResponse): ConfirmationDemo {
  const doc = buildBriefDoc(analysis, EMPTY_EDITS);
  const snapshot = currentSnapshot({ title: EXAMPLE_TITLE, analysis, doc, edits: EMPTY_EDITS, replies: EMPTY_REPLIES });
  const payload = makePayload(EXAMPLE_TITLE, snapshot.items);
  const marks: Record<string, Mark> = Object.fromEntries(
    payload.items
      .filter((i) => i.status !== "Missing")
      .map((i) => [i.id, i.label === DEMO_CHANGE.label ? { kind: "change" as const, note: DEMO_CHANGE.note } : { kind: "confirm" as const }]),
  );
  return { version: snapshot.version, refs: snapshot.refs, items: payload.items, replyText: buildReplyText(payload, marks) };
}

/** The bakery example's confirmation link: what /confirm#sample opens. */
export async function confirmationDemoLink(analysis: AnalyzeResponse, origin: string): Promise<string> {
  const doc = buildBriefDoc(analysis, EMPTY_EDITS);
  const snapshot = currentSnapshot({ title: EXAMPLE_TITLE, analysis, doc, edits: EMPTY_EDITS, replies: EMPTY_REPLIES });
  const { fragment } = await buildLinkPayload(EXAMPLE_TITLE, snapshot.items, DEMO_FROM);
  return confirmUrl(origin, fragment, sampleLinkId());
}

/** An invented freelancer, for the sample link. */
export const DEMO_FROM = "Asha · freelance designer";

const SAMPLE_LINK_KEY = "briefready:sample-link";
/**
 * The sample link's id, one per browser: a reply sent from the sample page
 * arrives in the bakery brief opened with /?demo=confirmation in the same browser.
 */
export function sampleLinkId(): string {
  try {
    const saved = localStorage.getItem(SAMPLE_LINK_KEY);
    if (saved && LINK_ID.test(saved)) return saved;
    const id = newLinkId();
    localStorage.setItem(SAMPLE_LINK_KEY, id);
    return id;
  } catch {
    return newLinkId();
  }
}
