import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChangesToApprove } from "@/components/ConfirmChanges";
import { agreedMeera, laterQuestions } from "./change-demo";
import { LATER_MESSAGE, precomputedChange } from "./change-match";
import { applyView, changesOf, changesBudget, changeRows, keepAgreed, linkChange, placeTerms, putRecord, raiseRequest, waitingForYou } from "./changes";
import { buildBriefDoc, EMPTY_EDITS } from "./brief-doc";
import { currentSnapshot } from "./confirmation";
import { meeraBrief } from "./demo-precomputed";
import type { ConfirmPayload } from "./confirm-link";
import { addMatchResult, applyReplyAction, withReplies, type MatchResult } from "./reply";
import { lineTone, replyLineSpans } from "./reply-lines";
import { splitSentences } from "./sentences";
import { splitRequest } from "./speakers";
import { statesAmount, statesDate, withStatedTerms } from "./stated-terms";

const NOW = new Date("2026-12-28T10:00:00.000Z");
const meera = (await meeraBrief())!;
const demo = agreedMeera(meera.analysis, meera.title, NOW.toISOString());
const effective = withReplies(meera.analysis, demo.replies);
const snap = currentSnapshot({ title: meera.title, analysis: effective, doc: buildBriefDoc(effective, EMPTY_EDITS), edits: EMPTY_EDITS, replies: demo.replies });
const state = keepAgreed(demo.confirmation, demo.replies, snap.version, () => snap, effective);
const questions = laterQuestions(meera.analysis, demo);
const first = demo.replies.sentences.length + 1;

/** The AI placed nothing at all. */
const silent = (text: string): MatchResult => ({
  sentences: splitSentences(text).map((s, i) => ({ ...s, id: `R${first + i}` })),
  proposals: [],
  unanswered: [],
  unverified: [],
  none: [],
  meta: { model: "scripted", latencyMs: 0 },
}) as unknown as MatchResult;
const requests = (text: string, read = silent(text)) => {
  const replies = placeTerms(addMatchResult(demo.replies, effective, text, withStatedTerms(text, read, questions, NOW), undefined, true));
  return { replies, views: changesOf(state, replies, withReplies(meera.analysis, replies)) };
};
const kinds = (text: string) => requests(text).views.map((v) => [v.kind, v.label]);

describe("amounts and dates, by rule", () => {
  it("sees money however it is written", () => {
    for (const t of ["₹5000", "Rs. 500 more", "INR 20,000", "20k", "1.5 lakh", "do lakh", "twenty thousand", "bees hazaar", "20 hazaar", "500 rupees", "make it 25000", "18,500 is fine", "budget is 900"]) expect([t, statesAmount(t)]).toEqual([t, true]);
    for (const t of ["3 pages", "call 9876543210", "98765 43210", "in 2027", "24/7 support", "12 photos", "okay"]) expect([t, statesAmount(t)]).toEqual([t, false]);
  });
  it("sees dates and holidays, fixed or moving", () => {
    for (const t of ["10 Jan", "Jan 10th", "10/1", "10-01-2027", "by the 5th", "end of March", "March tak", "before Diwali", "Republic Day", "by Friday", "next week", "within 3 weeks", "2 hafte mein", "10 tarikh ko", "in February"]) expect([t, statesDate(t)]).toEqual([t, true]);
    for (const t of ["may I ask something", "march ahead", "24/7 support", "3 pages", "the 2 logos", "soon"]) expect([t, statesDate(t)]).toEqual([t, false]);
  });
});

describe("after the agreement, no amount or date is missed", () => {
  it("“My budget is only 20k now”, which the AI didn't place, changes the agreed budget", () => {
    const { views, replies } = requests("My budget is only 20k now");
    expect(views).toMatchObject([{ n: 0, mentions: "an amount", kind: "change", label: "Budget", words: "My budget is only 20k now", signed: { quote: "Around 30k" }, proposal: { byCode: true, state: "pending" } }]);
    expect(replies.last!.unused).toEqual([]);
    const live = withReplies(meera.analysis, applyView(replies, meera.analysis, views[0])).items.filter((i) => i.decision === "budget" && i.status === "Confirmed");
    expect(live.map((i) => i.quote)).toEqual(["My budget is only 20k now"]);
  });
  it("a new day changes the agreed launch, with its date read as usual", () => {
    expect(requests("Make it live by 5 February").views).toMatchObject([{ kind: "change", label: "Launch date", proposal: { parsedDate: "2027-02-05" } }]);
    expect(kinds("Site Republic Day se pehle chahiye")).toEqual([["change", "Launch date"]]);
    // A festival with no fixed date is still a request; its day is never guessed.
    const { views } = requests("Need it before Holi");
    expect(views).toMatchObject([{ kind: "change", label: "Launch date" }]);
    expect(views[0].proposal.parsedDate).toBeUndefined();
  });
  it("one message, both: two requests, each with its own words", () => {
    expect(requests("Budget ab 20k hai, and launch 5 February").views.map((v) => [v.label, v.words])).toEqual([
      ["Budget", "Budget ab 20k hai"],
      ["Launch date", "and launch 5 February"],
    ]);
  });
  it("money or a day for something else is a request of its own, never the budget or the launch", () => {
    const { views } = requests("Charge ₹50 for gift wrapping");
    expect(views).toMatchObject([{ kind: "new", words: "Charge ₹50 for gift wrapping" }]);
    // She never said 30k for gift wrapping: nothing she agreed to is quoted beside it.
    expect(views[0].signed).toBeUndefined();
    expect(views[0].proposal.decision).toBe("other");
    expect(requests("The shop is closed on Republic Day").views).toMatchObject([{ kind: "new", proposal: { decision: "other" } }]);
  });
  it("a later deadline is a change, though the agreed day would meet it; approving it replaces the old day", () => {
    const { views, replies } = requests("Make it live by 5 February");
    const live = withReplies(meera.analysis, applyView(replies, meera.analysis, views[0])).items.filter((i) => i.decision === "launch_date" && i.status === "Confirmed");
    expect(live.map((i) => i.parsedDate)).toEqual(["2027-02-05"]);
    expect(kinds("Budget is up to 50k")).toEqual([["change", "Budget"]]);
  });
  it("always: however it is said, at least one request, and no line left as not placed", () => {
    for (const t of [
      "My budget is only 20k now", "20k", "₹20,000 max please", "Can you do it in 20 thousand?", "budget ab bees hazaar hai", "Budget 1.5 lakh kar do",
      "Papa says 25000 only", "Can you share the design by Friday?", "Can we do it by the 10th?", "Holi se pehle ho jayega?", "Maybe Republic Day?", "I think 20k, not sure",
      "Not 30k, only 20k", "Can't pay more than 20k", "10/1", "after 2 weeks", "next month kar dete hain", "What if we launch in March?", "Delivery ₹50 extra", "Raksha Bandhan offer banner chahiye",
    ]) {
      const { views, replies } = requests(t);
      expect([t, views.length > 0, replies.last!.unused]).toEqual([t, true, []]);
      expect([t, views.every((v) => v.kind !== "same")]).toEqual([t, true]);
    }
  });
  it("your own lines in a pasted chat ask for nothing", () => {
    const text = "You: my price is 25k\nMeera: ok fine";
    const sentences = splitRequest(text).sentences.map((s, i) => ({ ...s, id: `R${first + i}` }));
    expect(sentences[0].speaker).toBe("freelancer");
    expect(requests(text, { ...silent(text), sentences }).views).toEqual([]);
  });
  it("the same amount or day again is already agreed: nothing to do", () => {
    expect(kinds("Budget is 30k").map(([k]) => k)).toEqual(["same"]);
    expect(kinds("Launch on 15 January").map(([k]) => k)).toEqual(["same"]);
  });
  it("what the AI already placed is left alone, and nothing is doubled", async () => {
    const read = (await precomputedChange(LATER_MESSAGE, questions, first))!;
    expect(withStatedTerms(LATER_MESSAGE, read, questions, NOW)).toBe(read);
  });
  it("a line with no amount or date is not made up into a request", () => {
    const { views, replies } = requests("Hindi version bhi chahiye");
    expect(views).toEqual([]);
    expect(replies.last!.unused).toHaveLength(1);
  });
});

describe("a line only the rule saw is a light one until you say otherwise", () => {
  const FRIDAY = "Can you share the design by Friday?";
  const read = (replies: ReturnType<typeof requests>["replies"], changes = state) => changesOf(changes, replies, withReplies(meera.analysis, replies));

  it("mentions a date: not a numbered change, but still waiting for you to look", () => {
    const { views } = requests(FRIDAY);
    expect(views).toMatchObject([{ n: 0, mentions: "a date" }]);
    expect(waitingForYou(views)).toHaveLength(1);
  });
  it("made a request, it becomes a full card with the next number", () => {
    const { replies, views } = requests(`${FRIDAY} My budget is only 20k now.`);
    const once = raiseRequest(replies, views[1].proposal.id);
    const [friday, budget] = read(once);
    expect([friday.mentions, budget.mentions, budget.n, budget.kind]).toEqual(["a date", undefined, 1, "change"]);
    // The one made a request later comes later: the first keeps its number.
    const twice = read(raiseRequest(once, views[0].proposal.id));
    expect(twice.map((v) => [v.proposal.id, v.n])).toEqual([[views[1].proposal.id, 1], [views[0].proposal.id, 2]]);
  });
  it("dismissed, it is gone from the requests and nothing in the brief moved", () => {
    const { replies, views } = requests(FRIDAY);
    const after = applyReplyAction(replies, meera.analysis, { type: "reject", id: views[0].proposal.id });
    expect(read(after)).toEqual([]);
    expect(withReplies(meera.analysis, after).resolution).toEqual(effective.resolution);
    expect(read(applyReplyAction(after, meera.analysis, { type: "undo", id: views[0].proposal.id }))).toHaveLength(1);
  });
  it("what the AI placed stays a full card", async () => {
    const placed = (await precomputedChange(LATER_MESSAGE, questions, first))!;
    expect(requests(LATER_MESSAGE, placed).views.map((v) => [v.n, v.mentions])).toEqual([[1, undefined], [2, undefined]]);
  });
  it("nothing they agreed to is quoted beside a new request: not on their page, not in the table", () => {
    const { replies, views } = requests("Charge ₹50 for gift wrapping");
    const [v] = read(raiseRequest(replies, views[0].proposal.id));
    const page = linkChange(v, {});
    expect(page).not.toHaveProperty("was");
    const html = renderToStaticMarkup(createElement(ChangesToApprove, { payload: { changes: [page] } as unknown as ConfirmPayload, marks: {}, disabled: false, onMark: () => {} }));
    expect(html).toContain("Not in the brief you agreed to");
    // Also for a link sent before this was fixed.
    const old = renderToStaticMarkup(createElement(ChangesToApprove, { payload: { changes: [{ ...page, was: "Around 30k" }] } as unknown as ConfirmPayload, marks: {}, disabled: false, onMark: () => {} }));
    expect(old).not.toContain("Around 30k");
    expect(changeRows(putRecord(state, v, { state: "free" }), [v])[0]).not.toHaveProperty("was");
  });
  it("a new budget has no fee of its own", () => {
    const [budget] = requests("My budget is only 20k now").views;
    const [launch] = requests("Make it live by 5 February").views;
    expect([changesBudget(budget), changesBudget(launch)]).toEqual([true, false]);
  });
  it("in the reply, every request is red, answers stay green", async () => {
    const placed = (await precomputedChange(LATER_MESSAGE, questions, first))!;
    const { replies, views } = requests(LATER_MESSAGE, placed);
    const items = withReplies(meera.analysis, replies).items;
    const mine = new Set(views.map((v) => v.proposal.id));
    const tones = replyLineSpans(replies, items, new Map([...mine].map((id) => [id, "out"] as const))).map((x) => [mine.has(x.itemId!.slice("proposal:".length)), x.tone]);
    expect(tones.filter(([asked]) => asked).map(([, t]) => t)).toEqual(["out", "out"]);
    expect(replies.proposals.filter((p) => !mine.has(p.id)).every((p) => lineTone(p, items) !== "out" || p.supersedes?.length)).toBe(true);
  });
});
