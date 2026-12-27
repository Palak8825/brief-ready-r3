import { buildBriefDoc, EMPTY_EDITS } from "./brief-doc";
import { EXAMPLE_TITLE } from "./briefs";
import { buildLinkPayload, buildReplyText, confirmUrl, currentSnapshot, LINK_ID, makePayload, newLinkId, type ConfirmRef, type Mark } from "./confirmation";
import { EMPTY_REPLIES } from "./reply";
import { SAMPLE_ANSWERED_KEY, SAMPLE_LINK_KEY, SAMPLE_MADE_KEY } from "./sample-link";
import { TEST_COUNT } from "./test-count";
import type { AnalyzeResponse } from "./types";

/**
 * The "For judges" panel's demos. Pure and client-safe: no AI call here. The
 * bakery, the café logo and the mixed conversation all open on committed,
 * precomputed results of the real pipeline, so no demo depends on the AI being up.
 */

/** Act 2: the café logo request (the same words as the Round 3 fixture in r3-2-project-checklists.test.ts). */
export const CAFE_LOGO_REQUEST =
  "Hi! I need a logo for my new café, Chai Corner. Something modern but warm. Maybe brown and orange colours. It will go on the signboard and our Instagram. I need it before 15 January.";

/** Act 3: the one item the sample client changes, and how. */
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

/** The bakery example's confirmation link, for the panel's "Open a sample confirmation link". */
export async function confirmationDemoLink(analysis: AnalyzeResponse, origin: string, id: string = sampleLinkId()): Promise<string> {
  const doc = buildBriefDoc(analysis, EMPTY_EDITS);
  const snapshot = currentSnapshot({ title: EXAMPLE_TITLE, analysis, doc, edits: EMPTY_EDITS, replies: EMPTY_REPLIES });
  const { fragment } = await buildLinkPayload(EXAMPLE_TITLE, snapshot.items, DEMO_FROM);
  return confirmUrl(origin, fragment, id);
}

/** An invented freelancer, for the sample link. */
export const DEMO_FROM = "Asha · freelance designer";

/** A sample link older than this starts over: a visit days later isn't met by the last visit's reply. */
const SAMPLE_FOR_MS = 24 * 60 * 60 * 1000;

/**
 * The sample link, one per browser and day: a reply sent from the sample page
 * arrives in the bakery brief opened with /?demo=confirmation in the same browser.
 */
export function sampleLink(now: number = Date.now()): { id: string; madeAt: string } {
  const madeAt = new Date(now).toISOString();
  try {
    const saved = localStorage.getItem(SAMPLE_LINK_KEY);
    const made = localStorage.getItem(SAMPLE_MADE_KEY);
    const age = now - Date.parse(made ?? "");
    if (saved && LINK_ID.test(saved) && made && age >= 0 && age < SAMPLE_FOR_MS) return { id: saved, madeAt: made };
    const id = newLinkId();
    localStorage.setItem(SAMPLE_LINK_KEY, id);
    localStorage.setItem(SAMPLE_MADE_KEY, madeAt);
    return { id, madeAt };
  } catch {
    return { id: newLinkId(), madeAt };
  }
}

export const sampleLinkId = (): string => sampleLink().id;

/** True once this sample link was answered in this browser (the client page notes it: sample-link.ts). */
function answered(id: string): boolean {
  try {
    return localStorage.getItem(SAMPLE_ANSWERED_KEY) === id;
  } catch {
    return false;
  }
}

/** The id "Open as the client" should carry: a link already answered is never opened again, so the next visit starts unanswered. */
export function nextSampleLinkId(): string {
  const id = sampleLinkId();
  return answered(id) ? newLinkId() : id;
}

/** "Open as the client" was pressed: its link is the sample link now, and the freelancer's side waits for that reply. */
export function keepSampleLinkId(id: string): void {
  try {
    // The same link opened again keeps the time it was first made.
    if (localStorage.getItem(SAMPLE_LINK_KEY) !== id) localStorage.setItem(SAMPLE_MADE_KEY, new Date().toISOString());
    localStorage.setItem(SAMPLE_LINK_KEY, id);
  } catch {
    // Storage blocked: the link still opens; the sample reply button shows the rest.
  }
}

export { isJudgeDemo, JUDGE_DEMOS, type JudgeDemo } from "./briefs";
import type { JudgeDemo } from "./briefs";
/** The app link that runs a demo from the judges' page. */
export const demoHref = (demo: JudgeDemo) => `/?demo=${demo}`;

export interface JudgeAct {
  id: "mixed" | "checklists" | "confirmation";
  title: string;
  /** The promise, word for word as made for Round 3. */
  promise: string;
  /** The pass condition: what to look for. */
  lookFor: string[];
}

export const JUDGE_ACTS: JudgeAct[] = [
  {
    id: "mixed",
    title: "Conversation Builder",
    promise:
      "Combine Hinglish or English voice notes and up to 3 chat screenshots into one ordered conversation. Later corrections replace earlier requests, and every item links to its source line. You can check and fix the text before analysis.",
    lookFor: [
      "Check the conversation lists the voice note (V1) and the screenshots (SS1·L1 …) in order, with the repeated bubbles of overlapping screenshots merged.",
      "After Analyze: Payment is Cash on delivery, Settled, from SS3·L2.",
      "Online payments sit under Later in Review and in the Brief, from SS3·L2; the voice note’s request is struck through, replaced by SS3·L2.",
    ],
  },
  {
    id: "checklists",
    title: "Project Checklists",
    promise:
      "BriefReady detects whether the request is for a website, mobile app or logo and uses the matching checklist, which you can change. For bakery, salon and clinic websites, it also suggests commonly missed decisions, always marked as suggestions, never as the client’s words.",
    lookFor: [
      "Bakery: “Checklist: Website · Business: Bakery” and questions about pages and payment. The Suggestions tab holds commonly missed bakery decisions and a warm design direction (palette, fonts, layout ideas), all marked as not from the client.",
      "Café logo: “Checklist: Logo”, with the quote it was detected from, and questions about file formats, rights and revision rounds; no pages, no payment. Its Suggestions tab offers logo checks and a logo direction.",
      "“change” beside the checklist name switches it, with no new AI call.",
    ],
  },
  {
    id: "confirmation",
    title: "Client Sign-off Link",
    promise:
      "The client opens a link, sees each item beside their own words, marks it correct or to be changed, and sends one reply back. You accept or reject each change. No account needed.",
    lookFor: [
      "The link opens the bakery brief for the client: each item beside their own words, with ✓ Correct / ✎ Change / ? Not sure.",
      "Change Payment, mark the rest correct, type a name and press Send reply. Then open the freelancer’s side: the reply is already there, as “Client confirmed” cards and one pending change.",
      "Nothing in the brief changes until you accept the change; then only Payment changes, and the Brief tab gets its agreement record: “Confirmed by <the name they typed> on … · 5 of 6 points agreed, 1 changed”.",
    ],
  },
];

export interface ProofPoint {
  stat: string;
  body: string;
  href?: string;
}

/** The results behind the claims. The counts come from the saved run, the one the trust report shows (judge-proof.ts). */
export const proofPoints = (run: { messages: number; injection: string }): ProofPoint[] => [
  { stat: `${TEST_COUNT} automated tests`, body: "They check the code’s rules on scripted model output." },
  { stat: `${run.injection} attempts to trick the AI kept out`, body: "Messages with instructions aimed at the AI, in the same run as the trust report.", href: "/trust" },
  { stat: `${run.messages} labelled test messages`, body: "Run on the real AI. Every result and every miss, beside a plain AI prompt.", href: "/trust" },
  { stat: "₹0 evaluation cost", body: "All tests above ran on Gemini’s free tier." },
];

/** "How BriefReady stays honest". */
export const HONEST_POINTS: [string, string][] = [
  ["Quotes are checked in code", "An item counts only when its exact words are found in the client’s message. The AI’s word is never enough."],
  ["AI can only lower certainty", "A second AI pass may mark an item less certain, never more. Code sets every status."],
  ["Suggestions are never the client’s words", "Business suggestions and your own edits are labelled “Added by you” or “Settled by you” on screen and in every export."],
  ["Nothing changes until you accept", "Client replies, corrections and confirmation-link changes arrive as proposals. You accept or reject each one, and can undo."],
];
