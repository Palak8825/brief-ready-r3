import { buildBriefDoc, EMPTY_EDITS } from "./brief-doc";
import { EXAMPLE_TITLE } from "./briefs";
import { buildLinkPayload, buildReplyText, confirmUrl, currentSnapshot, LINK_ID, makePayload, newLinkId, type ConfirmRef, type Mark } from "./confirmation";
import { EMPTY_REPLIES } from "./reply";
import { SAMPLE_ANSWERED_KEY, SAMPLE_LINK_KEY, SAMPLE_MADE_KEY, STORY_LINK_KEY, STORY_MADE_KEY } from "./sample-link";
import { TEST_COUNT } from "./test-count";
import type { AnalyzeResponse } from "./types";

/**
 * The "For judges" panel's demos. Pure and client-safe: no AI call here. The
 * bakery, the café logo and the mixed conversation all open on committed,
 * precomputed results of the real pipeline, so no demo depends on the AI being up.
 */

/** Chapter 2's comparison: the café logo request (the same words as the Round 3 fixture in r3-2-project-checklists.test.ts). */
export const CAFE_LOGO_REQUEST =
  "Hi! I need a logo for my new café, Chai Corner. Something modern but warm. Maybe brown and orange colours. It will go on the signboard and our Instagram. I need it before 15 January.";

/** What a sample client sends: one change, answers to some open questions, and everything else marked correct. */
export interface SampleClient {
  name?: string;
  change: { label: string; note: string };
  answers?: { label: string; note: string }[];
}

/** The bakery example: the one item the sample client changes, and how. */
export const DEMO_CHANGE = { label: "Payment", note: "Cash or UPI at the counter" };

/** Meera, whose bakery the judges' story follows. The pages are already settled in the chat, so what is still open is answered instead. */
export const MEERA = {
  name: "Meera",
  change: { label: "Launch date", note: "15 January please" },
  answers: [
    { label: "Order handling", note: "WhatsApp me for every order" },
    { label: "Budget", note: "Around 30k" },
  ],
} satisfies SampleClient;

/** Their reply to a link with these items, word for word as the client's page would send it. */
export function sampleClientReply(link: { h: string; items: readonly Pick<ConfirmRef, "id" | "label" | "status">[] }, client: SampleClient): string {
  const marks: Record<string, Mark> = {};
  for (const { id, label, status } of link.items) {
    const answer = client.answers?.find((a) => a.label === label);
    if (status === "Missing") {
      if (answer) marks[id] = { kind: "answer", note: answer.note };
    } else marks[id] = label === client.change.label ? { kind: "change", note: client.change.note } : { kind: "confirm" };
  }
  return buildReplyText(link, marks, client.name);
}

export interface ConfirmationDemo {
  version: string;
  refs: ConfirmRef[];
  /** What the link shows the client. */
  items: ReturnType<typeof makePayload>["items"];
  /** The reply the sample client sends. */
  replyText: string;
}

/** An untouched brief as its link would carry it, exactly as the Brief tab would make it. */
const untouched = (title: string, analysis: AnalyzeResponse) =>
  currentSnapshot({ title, analysis, doc: buildBriefDoc(analysis, EMPTY_EDITS), edits: EMPTY_EDITS, replies: EMPTY_REPLIES });

/** An example's confirmation link snapshot and the sample client's reply. The bakery example, unless another is named. */
export function confirmationDemo(analysis: AnalyzeResponse, title: string = EXAMPLE_TITLE, client: SampleClient = { change: DEMO_CHANGE }): ConfirmationDemo {
  const snapshot = untouched(title, analysis);
  const payload = makePayload(title, snapshot.items);
  return { version: snapshot.version, refs: snapshot.refs, items: payload.items, replyText: sampleClientReply(payload, client) };
}

/** An example's confirmation link. The bakery example, unless another is named. */
export async function confirmationDemoLink(analysis: AnalyzeResponse, origin: string, id: string = sampleLinkId(), title: string = EXAMPLE_TITLE): Promise<string> {
  const { items, later } = untouched(title, analysis);
  const { fragment } = await buildLinkPayload(title, items, DEMO_FROM, undefined, { later });
  return confirmUrl(origin, fragment, id);
}

/** An invented freelancer, for the sample link. */
export const DEMO_FROM = "Asha · freelance designer";

/** A sample link older than this starts over: a visit days later isn't met by the last visit's reply. */
const SAMPLE_FOR_MS = 24 * 60 * 60 * 1000;

/** Which example a sample link belongs to: each brief only ever gets its own reply. */
export type SampleOf = "bakery" | "story";
const KEYS: Record<SampleOf, { link: string; made: string }> = {
  bakery: { link: SAMPLE_LINK_KEY, made: SAMPLE_MADE_KEY },
  story: { link: STORY_LINK_KEY, made: STORY_MADE_KEY },
};

/**
 * An example's sample link, one per browser and day: a reply sent from the sample page
 * arrives in the brief opened with /?demo=confirmation (or signoff) in the same browser.
 */
export function sampleLink(now: number = Date.now(), of: SampleOf = "bakery"): { id: string; madeAt: string } {
  const keys = KEYS[of];
  const madeAt = new Date(now).toISOString();
  try {
    const saved = localStorage.getItem(keys.link);
    const made = localStorage.getItem(keys.made);
    const age = now - Date.parse(made ?? "");
    if (saved && LINK_ID.test(saved) && made && age >= 0 && age < SAMPLE_FOR_MS) return { id: saved, madeAt: made };
    const id = newLinkId();
    localStorage.setItem(keys.link, id);
    localStorage.setItem(keys.made, madeAt);
    return { id, madeAt };
  } catch {
    return { id: newLinkId(), madeAt };
  }
}

export const sampleLinkId = (): string => sampleLink().id;

/** True once this sample link was answered in this browser (the client page notes it: sample-link.ts). */
export function sampleAnswered(id: string): boolean {
  try {
    return localStorage.getItem(SAMPLE_ANSWERED_KEY) === id;
  } catch {
    return false;
  }
}

/** The client's page is opening: its link is the sample link now, and the freelancer's side waits for that reply. */
export function keepSampleLinkId(id: string, of: SampleOf = "bakery"): void {
  const keys = KEYS[of];
  try {
    // The same link opened again keeps the time it was first made.
    if (localStorage.getItem(keys.link) !== id) localStorage.setItem(keys.made, new Date().toISOString());
    localStorage.setItem(keys.link, id);
  } catch {
    // Storage blocked: the link still opens; the sample reply button shows the rest.
  }
}

export { isJudgeDemo, JUDGE_DEMOS, type JudgeDemo } from "./briefs";
import type { JudgeDemo } from "./briefs";
/** The app link that runs a demo from the judges' page. */
export const demoHref = (demo: JudgeDemo) => `/?demo=${demo}`;

/** The judges' page tells one story, in four chapters: one per Round 3 improvement, then what happens after the agreement. */
export const STORY_TITLE = "Meera’s bakery, from voice note to signed brief";

export interface JudgeChapter {
  id: "mixed" | "checklists" | "confirmation" | "changes";
  /** The improvement's name. */
  title: string;
  /** What happens to Meera's brief here. */
  story: string;
  /** The promise, word for word as made for Round 3. Chapter 4 was added beside the three, so it has none. */
  promise?: string;
  /** What it does, where there is no promise to quote. */
  about?: string;
  /** The pass condition: what to look for. */
  lookFor: string[];
}

export const JUDGE_CHAPTERS: JudgeChapter[] = [
  {
    id: "mixed",
    title: "Conversation Builder",
    story: "Meera sends a Hinglish voice note, then keeps chatting. Three screenshots later, she has changed her mind about payments.",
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
    story: "The same brief. BriefReady has worked out that it is a bakery website, and asks only what Meera hasn’t said yet.",
    promise:
      "BriefReady detects whether the request is for a website, mobile app or logo and uses the matching checklist, which you can change. For bakery, salon and clinic websites, it also suggests commonly missed decisions, always marked as suggestions, never as the client’s words.",
    lookFor: [
      "The brief says “Checklist: Website” and “Business: Bakery”. “change” switches the checklist, with no new AI call.",
      "The questions are about what a website still needs: order handling, budget, visual style. Pages and payment aren’t asked again, because Meera settled them.",
      "The Suggestions tab holds commonly missed bakery decisions and a warm design direction (palette, fonts, layout ideas), all marked as not from the client.",
    ],
  },
  {
    id: "confirmation",
    title: "Client Sign-off Link",
    story: "You share this brief with Meera. She reads it on her phone, changes one thing and signs off.",
    promise:
      "The client opens a link, sees each item beside their own words, marks it correct or to be changed, and sends one reply back. You accept or reject each change. No account needed.",
    lookFor: [
      "Meera’s page shows each item beside her own words, with ✓ Correct / ✎ Change / ? Not sure. No account.",
      "Change Launch date, mark the rest correct, type a name and press Send reply. It arrives in the brief by itself, and the brief still says “Before New Year” until you accept.",
      "Accept it, then open Brief: “Agreed · <the name you typed> · <today>”, a dated record of what was agreed and what changed, and Download PDF.",
    ],
  },
  {
    id: "changes",
    title: "After the agreement",
    story: "A day later Meera writes: “Also add online payments na, and can we do it by 10 Jan?” Is that in what she agreed to?",
    about:
      "Once the client has agreed, every new message is measured against the version they agreed to. What falls outside becomes a change request with their own agreed words beside it. You type the fee and the days; the client approves on the same kind of link.",
    lookFor: [
      "Two change cards: online payments, which she had put off for later, and the launch date, beside the “15 January” she agreed to.",
      "Fee, days and note start empty: BriefReady never suggests a price. Meera’s page shows her old words, her new words and your terms, with Approve and Not now.",
      "Then open Brief: “Since agreement: 2 changes · 2 approved”, with the fee and days added up. The brief changes only when she approves.",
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
