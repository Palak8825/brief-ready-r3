import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ClientMessage } from "@/components/ClientMessage";
import { InputScreen } from "@/components/InputScreen";
import { loadingWords, SLOW, SLOW_AT, STEP_AT } from "@/components/LoadingSteps";
import { ReplyScreen } from "@/components/ReplyScreen";
import { ReviewScreen } from "@/components/ReviewScreen";
import { linkStatus } from "./agreement";
import { buildBrief } from "./brief";
import { buildBriefDoc, EMPTY_EDITS } from "./brief-doc";
import { briefMarkdown, buildBriefDocument, plainValue } from "./brief-document";
import { briefIdFor, createBrief, DEMO_IDS, EMPTY_STORE } from "./briefs";
import { agreementOf, buildReplyText, currentSnapshot, parseConfirmationReply, readConfirmationReply, type ConfirmationState, type Mark } from "./confirmation";
import demo from "./demo-fixtures.json";
import { titleFor } from "./copy";
import { buildDecisionHistory } from "./decision-history";
import { toneSpans } from "./highlight";
import { clearlySmallTalk, NO_DETAILS, NOT_A_REQUEST, soundsLikeWork } from "./is-request";
import { judgeProof } from "./judge-proof";
import { addMatchResult, applyReplyAction, EMPTY_REPLIES, withReplies, type ReplyState } from "./reply";
import { withoutOldDate } from "./reply-verify";
import type { Candidate } from "./schema";
import { splitRequest } from "./speakers";
import { parseConcreteDate } from "./status";
import { TrustReport } from "@/components/TrustReport";
import { TEST_COUNT } from "./test-count";
import type { AnalyzeResponse } from "./types";

/** Found by using the deployed site: a salon's brief, signed off with one change. No network. */

const NOW = new Date(2026, 11, 28, 12);
const c = (sentenceId: string, quote: string, label: string, decision: Candidate["decision"], modality: Candidate["modality"] = "required"): Candidate => ({ sentenceId, quote, label, decision, modality });
function analyse(text: string, candidates: Candidate[]): AnalyzeResponse {
  const { sentences } = splitRequest(text);
  return { sentences, ...buildBrief(text, sentences, { candidates, vagueTerms: [] }, NOW), meta: { model: "m", ms: 1, reviewMs: null, reviewStatus: "disabled" } };
}

const SALON = analyse(
  "We need a website for our salon. Customers should book appointments online. We need Home, Services and Contact. Add a Gallery page too. Payment at the salon only, cash or UPI. Launch on 10 January. Actually, make the launch 25 January.",
  [
    c("S1", "We need a website for our salon", "Salon website", "project"),
    c("S2", "Customers should book appointments online", "Book appointments online", "other"),
    c("S3", "Home", "Home page", "pages"),
    c("S3", "Services", "Services page", "pages"),
    c("S3", "Contact", "Contact page", "pages"),
    c("S4", "Add a Gallery page too", "Gallery page", "pages"),
    c("S5", "cash", "Cash", "payment"),
    c("S5", "UPI", "UPI", "payment"),
    c("S5", "Payment at the salon only", "Payment at the salon only", "payment"),
    c("S6", "Launch on 10 January", "Launch date", "launch_date"),
    c("S7", "make the launch 25 January", "Launch date", "launch_date"),
  ],
);

const documentOf = (state: ReplyState = EMPTY_REPLIES, confirmation?: ConfirmationState, base = SALON) => {
  const analysis = withReplies(base, state);
  const doc = buildBriefDoc(analysis, EMPTY_EDITS);
  return { analysis, doc, document: buildBriefDocument({ title: "Salon", date: NOW, analysis, doc, edits: EMPTY_EDITS, replies: state, history: { replies: state, confirmation } }) };
};
const sent = (() => {
  const { analysis, doc } = documentOf();
  return currentSnapshot({ title: "Salon", analysis, doc, edits: EMPTY_EDITS });
})();
const idOf = (label: string) => sent.items.find((i) => i.label === label)!.id;
const row = (d: ReturnType<typeof documentOf>, key: string) => d.document.allDecisions.find((r) => r.key === key)!;

/** The client's marks, sent through the link and read back; everything else marked correct. */
function reply(marks: Record<string, Mark>) {
  const all: Record<string, Mark> = { ...Object.fromEntries(sent.items.filter((i) => i.status !== "Missing").map((i) => [i.id, { kind: "confirm" } as Mark])), ...marks };
  const text = buildReplyText({ h: sent.version, items: sent.items }, all, "Riya");
  const shares = [{ version: sent.version, sentAt: NOW.toISOString(), refs: sent.refs }];
  const read = readConfirmationReply(parseConfirmationReply(text)!, { reply: text, effective: SALON, shares, currentVersion: sent.version, currentRefs: sent.refs, firstSentence: 1, referenceDate: NOW });
  const state = addMatchResult(EMPTY_REPLIES, SALON, text, read.result);
  return { state, confirmation: { shares, replies: [{ ...read.record, receivedAt: NOW.toISOString(), round: 1 }] } as ConfirmationState };
}
const change = (label: string, note: string) => {
  const { state, confirmation } = reply({ [idOf(label)]: { kind: "change", note } });
  const p = state.proposals.find((x) => x.confirmation?.action === "change")!;
  const accepted = applyReplyAction(applyReplyAction(state, SALON, { type: "useReply", id: p.id }), SALON, { type: "accept", id: p.id });
  return { state, p, accepted, confirmation };
};

const NOTE = "Sorry, make it 1 February, we have a family wedding";

describe("a client's change note is one answer", () => {
  it("“Sorry, make it 1 February, we have a family wedding” settles Launch date, and only that changes", () => {
    const { p, accepted, confirmation } = change("Launch date", NOTE);
    expect(p.passages).toBeUndefined();
    expect(p).toMatchObject({ quote: NOTE, status: "Clear", itemStatus: "Confirmed", parsedDate: "2027-02-01" });

    const before = documentOf();
    const after = documentOf(accepted, confirmation);
    expect(row(after, "launch_date")).toMatchObject({ status: "Settled", value: expect.stringContaining("1 Feb 2027"), quote: NOTE });
    expect(after.document.settled).toEqual(before.document.settled);
    expect(after.document.summary.text).toContain("1 Feb 2027");
    const others = (d: typeof before) => d.document.allDecisions.filter((r) => r.key !== "launch_date").map((r) => [r.key, r.status, r.value]);
    expect(others(after)).toEqual(others(before));
  });

  it("the Decision Timeline has one entry for it, before and after you accept", () => {
    const { state, accepted, confirmation } = change("Launch date", NOTE);
    for (const s of [state, accepted]) {
      const steps = documentOf(s, confirmation).document.timelines.find((t) => t.key === "launch_date")!.steps.filter((x) => x.source.startsWith("R"));
      expect(steps.map((x) => x.quote)).toEqual([NOTE]);
    }
  });

  it.each([
    "Can we move it from 25 January to 1 February?",
    "1 February instead of 25 January please",
    "Not 25 January, make it 1 February",
    "We can't do 25 January, make it 1 February",
    "25 January won't work for us, 1 February please",
    "Hi! Thanks for this. Please make it 1 February. The photos will be late.",
  ])("“%s” is 1 February, not the date they are leaving", (note) => {
    const { accepted, confirmation } = change("Launch date", note);
    expect(row(documentOf(accepted, confirmation), "launch_date")).toMatchObject({ status: "Settled", value: expect.stringContaining("1 Feb 2027"), quote: note });
  });

  it.each(["Sorry, maybe 1 February, not sure yet", "Sorry, we need more time, we have a family wedding"])("“%s” still doesn't settle it", (note) => {
    expect(change("Launch date", note).p.status).not.toBe("Clear");
  });

  it("only a date is blanked, and only when another one is left", () => {
    const has = (t: string) => parseConcreteDate(t, NOW) !== null;
    expect(withoutOldDate("not 25 January", has)).toBe("not 25 January");
    expect(withoutOldDate("from 25 January to 1 February", has)).toHaveLength("from 25 January to 1 February".length);
  });

  it("the same for payment: small talk around the answer never opens it again", () => {
    const { accepted, confirmation } = change("Payment", "Sorry, card and UPI both please, many customers asked");
    expect(row(documentOf(accepted, confirmation), "payment")).toMatchObject({ status: "Settled", quote: "Sorry, card and UPI both please, many customers asked" });
  });

  it("“Cash only, no UPI” keeps both parts: what they want and what they ruled out", () => {
    const { accepted } = change("Payment", "Cash only, no UPI");
    const items = withReplies(SALON, accepted).items.filter((i) => i.decision === "payment" && i.fromReply);
    expect(items.map((i) => i.status).sort()).toEqual(["Confirmed", "OutOfScope"]);
  });
});

describe("one decision, one item", () => {
  it("“Payment at the salon only, cash or UPI” is one Confirmed payment, with nothing left to ask", () => {
    const pay = SALON.items.filter((i) => i.decision === "payment");
    expect(pay.map((i) => [i.status, i.quote])).toEqual([["Confirmed", "Payment at the salon only, cash or UPI"]]);
    expect(SALON.questions.some((q) => q.decision === "payment")).toBe(false);
  });

  it("a payment with no method anywhere in its sentence still asks", () => {
    const a = analyse("We need a website. Customers pay when they collect. We take UPI.", [c("S1", "We need a website", "Website", "project"), c("S2", "Customers pay when they collect", "Pay on collection", "payment")]);
    expect(a.items.find((i) => i.decision === "payment")!.status).toBe("Unclear");
  });

  it("a method ruled out in the same sentence keeps its own item", () => {
    const a = analyse("We need a website. We take cash and UPI, no cards.", [c("S1", "We need a website", "Website", "project"), c("S2", "cash", "Cash", "payment"), c("S2", "UPI", "UPI", "payment"), c("S2", "no cards", "Cards", "payment", "excluded")]);
    expect(a.items.filter((i) => i.decision === "payment").map((i) => [i.status, i.quote])).toEqual([["Confirmed", "cash and UPI"], ["OutOfScope", "no cards"]]);
  });

  it("four pages from two sentences are one Pages item, so Confirmed and settled count the same", () => {
    const pages = SALON.items.filter((i) => i.decision === "pages");
    expect(pages.map((i) => [i.label, i.quote, i.also?.map((a) => a.quote)])).toEqual([["Pages: Home, Services, Contact and Gallery", "Home, Services and Contact", ["Add a Gallery page too"]]]);
    expect(SALON.items.filter((i) => i.status === "Confirmed" && i.decision !== "other")).toHaveLength(SALON.checklist.filter((r) => r.state === "Settled" && r.decision !== "other").length);
    expect(documentOf().document.deliverables.map((l) => l.line.text)).toEqual(expect.arrayContaining(["Home", "Services", "Contact", "Gallery"]));
  });

  it("a filter on the Projects page is not a page of its own name", () => {
    const a = analyse("We need a website. We need a Projects page. The Projects page should have filters by category.", [c("S1", "We need a website", "Website", "project"), c("S2", "Projects page", "Projects page", "pages"), c("S3", "The Projects page should have filters by category", "Category filters on Projects page", "pages")]);
    expect(a.items.filter((i) => i.decision === "pages")).toHaveLength(2);
  });
});

describe("the client sees all of their words", () => {
  const all = "Home, Services and Contact” + “Add a Gallery page too";
  it("on the Brief and on the sign-off page", () => {
    expect(row(documentOf(), "pages").quote).toBe(all);
    expect(sent.items.find((i) => i.label === "Pages")).toMatchObject({ value: "Home, Services, Contact and Gallery", quote: all });
    expect(sent.items.find((i) => i.label === "Payment")!.quote).toBe("Payment at the salon only, cash or UPI");
    expect(briefMarkdown(documentOf().analysis, documentOf().doc)).toContain(`“${all}”`);
  });
});

describe("the Client reply tab", () => {
  it("a change names its item, never a question that wasn't sent; ticked items read “✓ marked correct”", () => {
    const { state } = change("Launch date", NOTE);
    const props = { replies: state, replyOpen: false, onReplyOpenChange: () => {}, onMatchReply: async () => {}, onReplyAction: () => {} };
    const text = renderToStaticMarkup(createElement(ReplyScreen, { result: SALON, reply: props })).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect(text).toContain("Change to Launch date");
    expect(text).not.toContain("Just to confirm: make the launch 25 January");
    expect(text).toContain("✓ marked correct · Pages");
  });

  it("an item marked correct shows all its words, from both sentences", () => {
    const { state } = change("Launch date", NOTE);
    expect(state.proposals.find((p) => p.decision === "pages")?.agreesWith?.map((e) => `${e.sentenceId} ${e.quote}`)).toEqual(["S3 Home, Services and Contact", "S4 Add a Gallery page too"]);
  });

  it("the brief's copy of the reply says it too", () => {
    const { state, confirmation } = change("Launch date", NOTE);
    expect(documentOf(state, confirmation).document.original.replies[0].map((l) => l.text)).toEqual(expect.arrayContaining(["✓ marked correct · Pages", NOTE]));
  });
});

describe("waiting on the client", () => {
  it("a Launch date the client corrected clearly is settled: not asked again, and not listed as open", () => {
    const { analysis, doc, document } = documentOf();
    expect(analysis.items.find((i) => i.decision === "launch_date" && i.status === "Confirmed")?.supersedes).toBeTruthy();
    expect(doc.questions.some((q) => /^Just to confirm/.test(q.text))).toBe(false);
    expect(document.scope.openTopics).not.toContain("Launch date");
  });
});

describe("fixes from the second live test", () => {
  const mixed = demo.mixed.analysis as unknown as AnalyzeResponse;
  it("the mixed demo never asks about cash on delivery again: it is Confirmed", () => {
    expect(mixed.items.find((i) => i.label === "Cash on delivery")?.status).toBe("Confirmed");
    expect(mixed.questions.some((q) => /COD|cash/i.test(q.text))).toBe(false);
  });
  it("“fulfilment” is spelled one way, whatever the AI wrote", () => {
    expect(titleFor("fulfilment", "Pickup fulfillment")).toBe("Pickup fulfilment");
    expect(JSON.stringify(demo)).not.toMatch(/fulfillment/i);
  });
  it("Later has its own colour in the client's message", () => {
    expect(toneSpans(mixed.sentences, mixed.items).filter((s) => s.tone === "later").map((s) => mixed.items.find((i) => i.id === s.itemId)?.quote)).toEqual(["online payments later"]);
  });
});

describe("one item for each decision", () => {
  const cafe = demo.cafe.analysis as unknown as AnalyzeResponse;

  it("the café logo demo: Confirmed items and settled decisions are the same number", () => {
    const confirmed = cafe.items.filter((i) => i.status === "Confirmed");
    expect(confirmed).toHaveLength(2);
    expect(cafe.resolution.num).toBe(2);
    expect(cafe.items.map((i) => i.decision)).toEqual([...new Set(cafe.items.map((i) => i.decision))]);
  });

  it("signboard + Instagram and modern + warm are one item each, and both vague words are asked about", () => {
    expect(cafe.items.find((i) => i.decision === "logo_usage")).toMatchObject({ status: "Confirmed", quote: "It will go on the signboard and our Instagram" });
    expect(cafe.items.find((i) => i.decision === "visual_style")).toMatchObject({ status: "Unclear", quote: "Something modern but warm" });
    expect(cafe.questions.map((q) => q.text)).toContain('You said "modern" and "warm". What do these mean to you? Are there logos you like?');
  });

  it("the mixed demo has one Pages item", () => {
    expect((demo.mixed.analysis as unknown as AnalyzeResponse).items.filter((i) => i.decision === "pages").map((i) => i.quote)).toEqual(["Home, menu, order and contact"]);
  });

  it("words from two sentences stay two exact quotes of one item", () => {
    const a = analyse("I need a logo. It goes on the signboard. Also on our packaging.", [
      c("S1", "I need a logo", "Logo", "project"),
      c("S2", "signboard", "Signboard", "logo_usage"),
      c("S3", "our packaging", "Packaging", "logo_usage"),
    ]);
    const used = a.items.filter((i) => i.decision === "logo_usage");
    expect(used.map((i) => [i.quote, i.also?.map((x) => x.quote)])).toEqual([["signboard", ["our packaging"]]]);
  });

  it("features stay apart, and so do a settled answer and an unclear one", () => {
    const a = analyse("We need online booking. We need a blog. Payment is cash. Maybe UPI payments.", [
      c("S1", "online booking", "Online booking", "other"),
      c("S2", "need a blog", "Blog", "other"),
      c("S3", "Payment is cash", "Cash", "payment"),
      c("S4", "Maybe UPI payments", "UPI", "payment", "tentative"),
    ]);
    expect(a.items.map((i) => i.status)).toEqual(["Confirmed", "Confirmed", "Confirmed", "Unclear"]);
  });
});

describe("off-topic messages", () => {
  it.each(["Hey bro, how was your weekend? Did you watch the cricket match?", "hi how are you", "Good morning! What's up?", "kaise ho bhai, kya haal", "Happy birthday! See you tomorrow"])("“%s” is told apart by code, with no AI call", (text) => {
    expect(clearlySmallTalk(text)).toBe(true);
  });

  it.each([
    "Hi, how are you? I need a website for my bakery.",
    "How are you? Can you help me?",
    "Good morning, logo ka kya hua",
    "Hey, how was the trip? What do you charge?  Budget 20k",
    "kaise ho? ek website chahiye",
    "hello",
    "नमस्ते, कैसे हो",
    "We sell cakes from home and people keep calling us",
  ])("“%s” goes to the AI", (text) => {
    expect(clearlySmallTalk(text)).toBe(false);
  });

  it("only “Reading the message…” until the words name a project", () => {
    expect(soundsLikeWork("We need a bakery website")).toBe(true);
    expect(soundsLikeWork("the weather is lovely")).toBe(false);
    for (const at of STEP_AT) expect(loadingWords("message", at, false)).toBe("Reading the message…");
    expect(loadingWords("message", SLOW_AT, false)).toBe(SLOW);
  });
});

describe("after an error", () => {
  const screen = (error: string) =>
    renderToStaticMarkup(createElement(InputScreen, { text: "hey bro, how was the match?", error, loading: false, onTextChange: () => {}, onExample: () => {}, onAnalyze: () => {} } as Parameters<typeof InputScreen>[0]));

  it("off-topic offers “Edit message”, not the same try again; a slow AI offers both", () => {
    expect(screen(NOT_A_REQUEST)).toContain("Edit message");
    expect(screen(NOT_A_REQUEST)).not.toContain("Try again");
    expect(screen(NO_DETAILS)).toMatch(/Edit message[\s\S]*Try again/);
    expect(screen("Something else")).not.toContain("Edit message");
  });
});

describe("small wording", () => {
  it("Review shows why this checklist was chosen, for everyone to see", () => {
    const analysis = demo.cafe.analysis as unknown as AnalyzeResponse;
    const html = renderToStaticMarkup(createElement(ReviewScreen, { result: analysis, doc: buildBriefDoc(analysis, EMPTY_EDITS), edits: EMPTY_EDITS, dispatch: () => {} } as unknown as Parameters<typeof ReviewScreen>[0]));
    const line = /<p data-detected[^>]*>([^<]*)/.exec(html)!;
    expect(line[0]).not.toContain("sr-only");
    expect(line[1]).toMatch(/^Detected from: /);
  });

  it("Decision history counts what you accepted, not what was proposed", () => {
    const { state } = change("Launch date", NOTE);
    const times = { createdAt: NOW.toISOString() };
    const pending = { ...state, proposals: state.proposals.map((p) => ({ ...p, state: p.state === "accepted" ? ("pending" as const) : p.state })) };
    expect(buildDecisionHistory(times, pending).decisions).toBe(0);
    const first = pending.proposals.find((p) => p.state === "pending")!;
    expect(buildDecisionHistory(times, { ...pending, proposals: pending.proposals.map((p) => (p === first ? { ...p, state: "accepted" as const } : p)) }).decisions).toBe(1);
  });

  it("a link that was only made says “Link made”, never “Sent”", () => {
    const share = { version: 1, sentAt: NOW.toISOString(), linkId: "abc", refs: {} } as unknown as Parameters<typeof linkStatus>[0][number];
    expect(linkStatus([share], NOW.getTime())!.times).toMatch(/^Link made \d/);
  });
});

describe("the numbers on the judges' page", () => {
  it("come from one place: the saved run and one test count, the same as the trust report and the README", () => {
    const stats = judgeProof().map((p) => p.stat);
    expect(stats[0]).toBe(`${TEST_COUNT} automated tests`);
    expect(stats[1]).toMatch(/^4 of 4 attempts to trick the AI/);
    expect(readFileSync("docs/FEATURES.md", "utf8").match(/[\d,]+\+ tests/g)).toEqual([`${TEST_COUNT} tests`, `${TEST_COUNT} tests`]);
    // The README gives the exact count, the same as the testing page.
    const exact = readFileSync("README.md", "utf8").match(/Unit tests \| \*\*([\d,]+) passing/)![1];
    expect(readFileSync("docs/r3-testing.md", "utf8")).toContain(`**${exact} tests pass**`);
    expect(Number(exact.replace(",", ""))).toBeGreaterThanOrEqual(Number(TEST_COUNT.replace(/\D/g, "")));
  });
});

describe("an accepted change", () => {
  it("shows a clean value, and keeps the whole quote beside it", () => {
    const { accepted } = change("Payment", "Actually we want both cash and UPI at the counter");
    const d = documentOf(accepted);
    expect(row(d, "payment")).toMatchObject({ value: "Cash and UPI at the counter", quote: "Actually we want both cash and UPI at the counter", status: "Settled" });
    expect(d.document.summary.text.toLowerCase()).not.toContain("actually");
  });

  it.each([
    ["Actually we want both cash and UPI at the counter", "Cash and UPI at the counter"],
    ["Sorry, please make it cash only", "Cash only"],
    ["We'd like UPI please", "UPI"],
    ["Home, menu, contact", "Home, menu, contact"],
    ["We don't want online payments", "We don't want online payments"],
    ["Both", "Both"],
    ["We want to decide later", "We want to decide later"],
  ])("“%s” reads “%s”", (said, value) => {
    expect(plainValue(said)).toBe(value);
  });

  it("“no” that belongs to the request is never dropped", () => {
    expect(plainValue("No online payments")).toBe("No online payments");
    expect(plainValue("No, cash only")).toBe("Cash only");
  });

  it("every change accepted: Agreed, with how many; one refused: still partly", () => {
    const { state, confirmation } = change("Launch date", NOTE);
    const set = (to: "accepted" | "rejected") => ({ ...state, proposals: state.proposals.map((p) => (p.confirmation?.action === "change" ? { ...p, state: to } : p)) });
    expect(agreementOf(confirmation, set("accepted"))).toEqual({ stage: "Agreed", detail: "1 change accepted" });
    expect(agreementOf(confirmation, set("rejected")).stage).toBe("Partially agreed");
  });
});

describe("a demo opened again", () => {
  it("is the same brief in My briefs, started afresh; your own text always gets a new one", () => {
    const input = { request: "Logo please, for a café", analysis: SALON };
    let store = EMPTY_STORE;
    for (const demo of ["cafe", "mixed", "cafe"] as const) store = createBrief(store, input, NOW, briefIdFor(input.request, demo)).store;
    expect(store.briefs.map((b) => b.id)).toEqual([DEMO_IDS.cafe, DEMO_IDS.mixed]);
    expect(store.currentId).toBe(DEMO_IDS.cafe);
    expect(briefIdFor(input.request)).not.toBe(briefIdFor(input.request));
  });
});

describe("the client's message", () => {
  const html = (sentences: Parameters<typeof ClientMessage>[0]["sentences"]) => renderToStaticMarkup(createElement(ClientMessage, { sentences, items: [] }));
  it("says each chat line's source once, and each plain sentence's own", () => {
    const [a, b, d] = SALON.sentences;
    const chat = html([{ ...a, source: "SS1·L1" }, { ...b, source: "SS1·L1" }, { ...d, source: "SS1·L2" }]);
    expect(chat.match(/SS1·L1/g)).toHaveLength(1);
    expect(chat.match(/SS1·L2/g)).toHaveLength(1);
    expect(html([a, b]).match(/>S[12]</g)).toHaveLength(2);
  });

  it("never scrolls inside the page", () => {
    expect(html(SALON.sentences)).not.toContain("overflow-y-auto");
  });
});

describe("the trust report", () => {
  const text = renderToStaticMarkup(createElement(TrustReport)).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  it("shows what it got wrong in the open, and why a message is missing from the run", () => {
    const run = JSON.parse(readFileSync("docs/eval/results.json", "utf8")) as { actuals: unknown[] };
    const total = (JSON.parse(readFileSync("data/eval/cases.json", "utf8")) as { cases: unknown[] }).cases.length;
    expect(text).toContain("What it got wrong");
    if (run.actuals.length < total) expect(text).toContain(`${run.actuals.length} of our ${total} messages are in this run`);
  });
});
