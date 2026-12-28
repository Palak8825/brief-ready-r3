import { describe, expect, it } from "vitest";
import { agreedMeera, isAgreed, laterQuestions } from "./change-demo";
import { LATER_MESSAGE, precomputedChange } from "./change-match";
import { matchReply } from "./reply-match";
import { applyView, changeTable, dropRecord, settleSame, withdrawLink } from "./changes";
import { changeEvents, changeMessage, changeRows, changesOf, classify, asRequest, keepAgreed, linkChange, onNextLink, putRecord, readChangeAnswers, readTerms, tallyLine, tallyOf, waitingForYou, type ChangeView } from "./changes";
import { buildBriefDoc, EMPTY_EDITS } from "./brief-doc";
import { buildLinkPayload, buildReplyText, currentSnapshot, decodePayload, makePayload, parseConfirmationReply, payloadHash, type AgreedVersion, type ConfirmationState, type SignedLine } from "./confirmation";
import { meeraBrief } from "./demo-precomputed";
import { buildBriefDocument, documentToMarkdown } from "./brief-document";
import { parkedKind } from "./status";
import { addMatchResult, withReplies, type Proposal, type ReplyState } from "./reply";

const AT = "2026-12-28T10:00:00.000Z";
const LATER = "2026-12-29T09:00:00.000Z";

const meera = (await meeraBrief())!;
const base = meera.analysis;
const snap = (replies: ReplyState) => {
  const effective = withReplies(base, replies);
  const doc = buildBriefDoc(effective, EMPTY_EDITS);
  return { effective, ...currentSnapshot({ title: meera.title, analysis: effective, doc, edits: EMPTY_EDITS, replies }) };
};
const views = (confirmation: ConfirmationState, replies: ReplyState) => changesOf(confirmation, replies, withReplies(base, replies));

/** Meera agreed, and her later message has been matched. */
async function asked() {
  const demo = agreedMeera(base, meera.title, AT);
  const now = snap(demo.replies);
  const confirmation = keepAgreed(demo.confirmation, demo.replies, now.version, () => now, now.effective);
  const match = await precomputedChange(LATER_MESSAGE, laterQuestions(base, demo), demo.replies.sentences.length + 1);
  const replies = addMatchResult(demo.replies, now.effective, LATER_MESSAGE, match!);
  return { demo, confirmation, replies };
}
const typed = (fee: string, days: string, note = "") => {
  const read = readTerms({ fee, days, note });
  if ("error" in read) throw new Error(read.error);
  return read.terms;
};
/** Both changes sent on one link. */
async function sentBoth() {
  const { confirmation, replies } = await asked();
  const [pay, date] = views(confirmation, replies);
  let state = putRecord(confirmation, pay, { ...typed("4,000", "5"), state: "sent", sentAt: LATER });
  state = putRecord(state, date, { ...typed("5000", ""), state: "sent", sentAt: LATER });
  const link = { terms: [{ id: "K1", proposalId: pay.proposal.id, fee: 4000, days: 5 }, { id: "K2", proposalId: date.proposal.id, fee: 5000 }] };
  return { state, replies, link };
}
const answer = (at: { state: ConfirmationState; replies: ReplyState; link: { terms: { id: string; proposalId: string; fee?: number; days?: number }[] } }, answers: Parameters<typeof readChangeAnswers>[1]) =>
  readChangeAnswers(at.link, answers, { name: "Meera", at: LATER }, { confirmation: at.state, replies: at.replies, base, views: views(at.state, at.replies) });

describe("Meera's later message", () => {
  it("is measured against the version she agreed to, with her signed words", async () => {
    const { demo, confirmation, replies } = await asked();
    expect(isAgreed(demo)).toBe(true);
    expect(confirmation.agreed).toMatchObject({ name: "Meera", at: AT, round: 1 });
    const [pay, date, ...rest] = views(confirmation, replies);
    expect(rest).toEqual([]);
    expect(pay).toMatchObject({ n: 1, kind: "later", words: "Also add online payments na" });
    expect(pay.signed!.quote).toMatch(/online payments later/i);
    expect(date).toMatchObject({ n: 2, kind: "change", label: "Launch date" });
    expect(date.signed!.quote).toMatch(/15 January/);
  });

  it("proposes no fee, days or note: they exist only once typed", async () => {
    const { confirmation, replies } = await asked();
    expect(confirmation.changes).toBeUndefined();
    for (const v of views(confirmation, replies)) {
      expect(v.record).toBeUndefined();
      expect(linkChange(v, {})).not.toHaveProperty("fee");
      expect(linkChange(v, {})).not.toHaveProperty("days");
    }
    expect(readTerms({ fee: "", days: " ", note: "" })).toEqual({ terms: {} });
    expect(readTerms({ fee: "₹4,000", days: "5", note: " Razorpay  setup " })).toEqual({ terms: { fee: 4000, days: 5, note: "Razorpay setup" } });
    for (const fee of ["4k", "-5", "40.5", "about 4000"]) expect(readTerms({ fee, days: "", note: "" })).toHaveProperty("error");
    expect(readTerms({ fee: "", days: "a week", note: "" })).toHaveProperty("error");
  });

  it("changes nothing in the brief until she approves", async () => {
    const at = await sentBoth();
    const before = withReplies(base, at.replies).items;
    const none = answer(at, [{ id: "K1", kind: "unsure" }, { id: "K2", kind: "unsure" }]);
    expect(none).toMatchObject({ approved: 0, notNow: 2 });
    expect(withReplies(base, none.replies).items).toEqual(before);
    expect(tallyOf(none.confirmation)).toMatchObject({ approved: 0, fee: 0, days: 0, version: 1 });
  });

  it("an approved change is in the brief, with the old words kept as evidence", async () => {
    const at = await sentBoth();
    const done = answer(at, [{ id: "K1", kind: "confirm" }, { id: "K2", kind: "confirm" }]);
    expect(done).toMatchObject({ approved: 2, notNow: 0 });
    const { items } = withReplies(base, done.replies);
    const live = items.filter((i) => i.status === "Confirmed");
    expect(live.find((i) => i.decision === "launch_date")).toMatchObject({ parsedDate: "2027-01-10", reasons: ["agreed as change 2"] });
    expect(live.filter((i) => i.decision === "payment").map((i) => i.quote).join(" ")).toMatch(/online payments na/);
    expect(live.some((i) => i.decision === "payment" && i.label === "Online payments")).toBe(true);
    // Cash on delivery stays: online payment is added to it.
    expect(live.some((i) => i.decision === "payment" && /cash/i.test(`${i.label} ${i.quote}`))).toBe(true);
    expect(items.find((i) => /15 January/.test(i.quote))).toMatchObject({ status: "Superseded" });
    expect(items.some((i) => parkedKind(i) === "deferred" && i.decision === "payment")).toBe(false);
    expect(changeEvents(done.confirmation).map((e) => e.title)).toContain("Change approved by Meera · ₹4,000 · +5 days · " + done.confirmation.changes![0].label);
    // The same answers again: nothing is added twice.
    expect(answer({ ...at, state: done.confirmation, replies: done.replies }, [{ id: "K1", kind: "confirm" }])).toMatchObject({ approved: 0 });
  });

  it("an approved change's line in the brief says who approved it and the fee, on screen and in the exports", async () => {
    const at = await sentBoth();
    const done = answer(at, [{ id: "K1", kind: "confirm" }]);
    const analysis = withReplies(base, done.replies);
    const table = changeTable(done.confirmation, views(done.confirmation, done.replies))!;
    const [first] = table.rows;
    expect(first.tag).toBe("Approved change · Meera · ₹4,000");
    expect(analysis.items.some((i) => i.id === first.itemId)).toBe(true);
    // Listed as a deliverable, as "gift wrapping" would be.
    const asOther = { ...analysis, items: analysis.items.map((i) => (i.id === first.itemId ? { ...i, decision: "other" as const } : i)) };
    const document = buildBriefDocument({ title: "T", date: new Date(AT), analysis: asOther, doc: buildBriefDoc(asOther, EMPTY_EDITS), edits: EMPTY_EDITS, replies: { texts: [], sentences: [] }, changes: table });
    expect(document.deliverables.filter((l) => l.change).map((l) => l.change)).toEqual(["Approved change · Meera · ₹4,000"]);
    expect(documentToMarkdown(document)).toContain("[Approved change · Meera · ₹4,000]");
  });

  it("the client never sees your own numbering: not in the table, the exports or the history", async () => {
    const at = await sentBoth();
    const [, second] = views(at.state, at.replies);
    const only = dropRecord(at.state, at.state.changes![0].proposalId);
    const table = changeTable(only, views(only, at.replies))!;
    expect(table.rows.map((r) => r.label)).toEqual([second.label]);
    expect(changeEvents(only)[0].title).toBe(`Change sent for approval · ₹5,000 · ${second.label}`);
    // Two on one link are numbered from 1 in the message.
    expect(changeMessage([{ view: { ...second, n: 3 }, terms: {} }, { view: { ...second, n: 7 }, terms: {} }], { at: AT }, "L")).toMatch(/\n1\. [\s\S]*\n2\. /);
  });

  it("the tally adds up approved changes only", async () => {
    const at = await sentBoth();
    expect(tallyLine(tallyOf(at.state)!)).toEqual({ line: "Since agreement: 2 changes · 0 approved", waiting: "2 waiting for the client" });
    const one = answer(at, [{ id: "K1", kind: "confirm" }]);
    expect(tallyLine(tallyOf(one.confirmation)!)).toEqual({ line: "Since agreement: 2 changes · 1 approved · +₹4,000 · +5 days", waiting: "1 waiting for the client" });
    const both = answer(at, [{ id: "K1", kind: "confirm" }, { id: "K2", kind: "confirm" }]);
    expect(tallyLine(tallyOf(both.confirmation)!)).toEqual({ line: "Since agreement: 2 changes · 2 approved · +₹9,000 · +5 days", waiting: null });
    expect(tallyOf(both.confirmation)!.version).toBe(3);
  });

  it("an answer counts only for the fee and days that link showed", async () => {
    const at = await sentBoth();
    const old = { terms: at.link.terms.map((t) => ({ ...t, fee: 1 })) };
    expect(answer({ ...at, link: old }, [{ id: "K1", kind: "confirm" }])).toMatchObject({ approved: 0 });
  });

  it("the next link holds this change and any other still with the client", async () => {
    const { confirmation, replies } = await asked();
    const [pay, date] = views(confirmation, replies);
    expect(waitingForYou([pay, date])).toHaveLength(2);
    expect(onNextLink([pay, date], date.proposal.id)).toEqual([date]);
    const now = views(putRecord(confirmation, pay, { state: "sent", sentAt: LATER }), replies);
    expect(onNextLink(now, date.proposal.id).map((v) => v.n)).toEqual([1, 2]);
    expect(waitingForYou(now)).toHaveLength(1);
  });

  it("the message is a fixed sentence with only what was typed", async () => {
    const { confirmation, replies } = await asked();
    const [pay, date] = views(confirmation, replies);
    expect(changeMessage([{ view: pay, terms: { fee: 4000, days: 5 } }], { at: AT }, "LINK")).toBe(`Happy to add ${pay.label[0].toLowerCase()}${pay.label.slice(1)}. It’s outside the brief we agreed on 28 Dec 2026, so here’s a small change: ₹4,000 · 5 days extra. Please approve here:\nLINK`);
    expect(changeMessage([{ view: date, terms: {} }], { at: AT }, "LINK")).toBe("Happy to change the launch date to 10 Jan 2027. It’s outside the brief we agreed on 28 Dec 2026, so here’s a small change. Please approve here:\nLINK");
    expect(changeMessage([{ view: pay, terms: {} }, { view: date, terms: { fee: 5000 } }], { at: AT }, "LINK")).toMatch(/2\. Change the launch date to 10 Jan 2027: ₹5,000\./);
  });

  it("the table lists what was sent and decided, never a draft", async () => {
    const { confirmation, replies } = await asked();
    const [pay] = views(confirmation, replies);
    const draft = putRecord(confirmation, pay, { fee: 4000, state: "draft" });
    expect(changeRows(draft, views(draft, replies))).toEqual([]);
    expect(tallyOf(draft)).toBeNull();
    const free = putRecord(confirmation, pay, { state: "free", at: LATER });
    expect(changeRows(free, views(free, replies))).toMatchObject([{ n: 1, terms: "", outcome: "Accepted without charge on 29 Dec 2026" }]);
    expect(tallyLine(tallyOf(free)!).line).toBe("Since agreement: 1 change · 0 approved · 1 without charge");
  });
});

describe("a message the AI didn't place", () => {
  const said = async (text: string, proposals: never[] = []) => {
    const demo = agreedMeera(base, meera.title, AT);
    const now = snap(demo.replies);
    const confirmation = keepAgreed(demo.confirmation, demo.replies, now.version, () => now, now.effective);
    const id = `R${demo.replies.sentences.length + 1}`;
    const replies = addMatchResult(demo.replies, now.effective, text, { sentences: [{ id, text, start: 0, end: text.length }], proposals, unverified: [], unanswered: [] }, undefined, true);
    return { confirmation, replies, id };
  };
  it("is listed as not matched, and becomes a request when you say so", async () => {
    const { confirmation, replies, id } = await said("Hindi version bhi chahiye");
    expect(replies.last!.unused).toEqual([id]);
    expect(views(confirmation, replies)).toEqual([]);
    const made = asRequest(replies, id);
    expect(made.last!.unused).toEqual([]);
    const [v] = views(confirmation, made);
    expect(v).toMatchObject({ n: 1, kind: "new", words: "Hindi version bhi chahiye" });
    expect(changeMessage([{ view: v, terms: {} }], { at: AT }, "LINK")).toMatch(/^Happy to do this: “Hindi version bhi chahiye”\. /);
    expect(asRequest(made, id)).toBe(made);
  });
  it("a stated budget is measured against the agreed budget, and replaces it once approved", async () => {
    const { confirmation, replies, id } = await said("My budget is only 20k now");
    const made = asRequest(replies, id);
    const [v] = views(confirmation, made);
    expect(v).toMatchObject({ kind: "change", label: "Budget", signed: { quote: "Around 30k" } });
    const live = withReplies(base, applyView(made, base, v)).items.filter((i) => i.decision === "budget" && i.status === "Confirmed");
    expect(live.map((i) => i.quote)).toEqual(["My budget is only 20k now"]);
  });
  it("leaving out something agreed is a change, never dropped", async () => {
    const demo = agreedMeera(base, meera.title, AT);
    const text = "Leave out the menu page";
    const call = async () => JSON.stringify({ matches: [{ questionId: "D:pages", sentenceId: "R8", quote: text, answer: "Exclude the menu page", label: "Pages", modality: "excluded", status: "clear", contradicts: true, vagueTerms: [], kind: "changes" }] });
    const match = await matchReply(text, laterQuestions(base, demo), call, "scripted", 8);
    const now = snap(demo.replies);
    const confirmation = keepAgreed(demo.confirmation, demo.replies, now.version, () => now, now.effective);
    expect(addMatchResult(demo.replies, now.effective, text, match).last!.unused).toEqual(["R8"]);
    const replies = addMatchResult(demo.replies, now.effective, text, match, undefined, true);
    expect(views(confirmation, replies)).toMatchObject([{ kind: "change", label: "Pages", words: text, signed: { quote: expect.stringMatching(/menu/) } }]);
    const [v] = views(confirmation, replies);
    expect(withReplies(base, applyView(replies, base, v)).items.find((i) => i.quote === text)).toMatchObject({ status: "OutOfScope" });
  });
  it("taking a link back returns its changes to drafts with their terms; an equal answer never waits", async () => {
    const { state, replies } = await sentBoth();
    const link = { linkId: "L", version: "v", sentAt: LATER, terms: state.changes!.map((c) => ({ id: `K${c.n}`, proposalId: c.proposalId, fee: c.fee })) };
    const back = withdrawLink({ ...state, changeLinks: [link] }, "L", LATER);
    expect(back.changes).toMatchObject([{ state: "draft", fee: 4000, days: 5 }, { state: "draft", fee: 5000 }]);
    expect(back.changeLinks![0].revokedAt).toBe(LATER);
    const [first] = views(state, replies);
    expect(settleSame(replies, [{ ...first, kind: "same" }]).proposals.find((p) => p.id === first.proposal.id)!.state).toBe("confirms");
  });
});

describe("where a request stands", () => {
  const line = (l: Partial<SignedLine>): SignedLine => ({ decision: "other", state: "in", label: "", itemIds: [], ...l });
  const agreed = (...lines: SignedLine[]): AgreedVersion => ({ round: 1, version: "a", at: AT, lines });
  const ask = (p: Partial<Proposal>) => ({ id: "P9", round: 2, state: "pending", status: "Clear", itemStatus: "Confirmed", reasons: [], modality: "requested", decision: "other", label: "", quote: "", clause: p.quote, offsets: { start: 0, end: p.quote?.length }, clauseOffsets: { start: 0, end: p.quote?.length }, sentenceId: "R9", ...p }) as Proposal;
  const kind = (p: Partial<Proposal>, ...lines: SignedLine[]) => classify(ask(p), agreed(...lines), []).kind;
  const blogOut = line({ decision: "blog", state: "out", label: "Blog", quote: "no blog" });
  const pages = line({ decision: "pages", label: "Pages", quote: "home, menu, contact" });

  it("already agreed", () => {
    expect(kind({ state: "confirms", decision: "pages", label: "Pages", quote: "home, menu and contact is right" }, pages)).toBe("same");
    expect(kind({ decision: "blog", label: "Blog", quote: "no blog please", itemStatus: "OutOfScope" }, blogOut)).toBe("same");
  });
  it("a change to something agreed", () => {
    expect(kind({ decision: "visual_style", label: "Visual style", quote: "make it dark and bold" }, line({ decision: "visual_style", label: "Visual style", quote: "warm and simple" }))).toBe("change");
    expect(kind({ decision: "budget", label: "Budget", quote: "budget is 20k" }, line({ decision: "budget", label: "Budget", quote: "around 30k" }))).toBe("change");
  });
  it("new, not in the agreement", () => {
    expect(kind({ label: "Loyalty points", quote: "add loyalty points" }, pages, blogOut)).toBe("new");
    expect(kind({ decision: "pages", label: "Gallery", quote: "add a gallery page too" }, pages)).toBe("new");
  });
  it("was ruled out, or put off for later", () => {
    expect(kind({ decision: "blog", label: "Blog", quote: "let's add the blog" }, blogOut)).toBe("out");
    expect(kind({ decision: "payment", label: "Online payments", quote: "add online payments" }, line({ decision: "payment", state: "later", label: "Online payments", quote: "online payments later" }))).toBe("later");
  });
  it("nothing is a change request before the client agreed", async () => {
    const { replies } = await asked();
    expect(changesOf({ shares: [], replies: [] }, replies, withReplies(base, replies))).toEqual([]);
  });
});

describe("the link with changes to approve", () => {
  it("carries them, and an ordinary link's version is what it always was", async () => {
    const { confirmation, replies } = await asked();
    const now = snap(replies);
    const [pay] = views(confirmation, replies) as [ChangeView];
    const changes = [linkChange(pay, { fee: 4000, days: 5 })];
    const { payload, fragment } = await buildLinkPayload(meera.title, now.items, "Asha", undefined, { changes, agreed: { name: "Meera", at: AT } });
    expect(await decodePayload(fragment)).toMatchObject({ changes: [{ id: "K1", kind: "later", fee: 4000, days: 5 }], agreed: { name: "Meera" } });
    expect(payloadHash({ ...payload, changes: [{ ...changes[0], fee: 1 }] })).not.toBe(payload.h);
    const plain = makePayload(meera.title, now.items);
    expect(plain).not.toHaveProperty("changes");
    expect(payload.h).not.toBe(plain.h);
  });
  it("her answer as text reads back the same", () => {
    const text = buildReplyText({ h: "abcdef12", items: [{ id: "K1", label: "Online payments", status: "Confirmed" }, { id: "K2", label: "Launch date", status: "Confirmed" }] }, { K1: { kind: "confirm" }, K2: { kind: "unsure" } }, "Meera");
    expect(text).toMatch(/K2.*not now/);
    const parsed = parseConfirmationReply(text)!;
    expect(parsed.name).toBe("Meera");
    expect(JSON.stringify(parsed)).toMatch(/K1/);
  });
});
