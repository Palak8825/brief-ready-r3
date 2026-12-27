import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AppHeader, viewTitle } from "@/components/AppHeader";
import { ConflictCard } from "@/components/ConflictCard";
import { loadingWords, LOADING_STEPS, SLOW, SLOW_AT, STEP_AT } from "@/components/LoadingSteps";
import { NextStep, nextStep } from "@/components/NextStep";
import { ReviewScreen } from "@/components/ReviewScreen";
import { buildBrief } from "./brief";
import { applyEdit, buildBriefDoc, clientMessage, EMPTY_EDITS, type BriefEdits } from "./brief-doc";
import { briefMarkdown, itemValue } from "./brief-document";
import { choicesMade, openConflicts, withChosen } from "./conflicts";
import { buildDecisionHistory } from "./decision-history";
import { evidenceCheck, evidenceLine } from "./evidence-check";
import { EXAMPLE_REQUEST, SAMPLE_REPLY } from "./example";
import { precomputedAnalysis } from "./example-precomputed";
import { matchText } from "./api-client";
import { MAX_MAILTO, mailLink } from "./mail";
import { readiness } from "./readiness";
import { addMatchResult, applyReplyAction, EMPTY_REPLIES, matchContext, withReplies } from "./reply";
import { lineTone, replacedSpans, replyLineSpans } from "./reply-lines";
import type { Candidate } from "./schema";
import { splitSentences } from "./sentences";
import type { AnalyzeResponse } from "./types";
import { takeBack, undoLabel } from "./undo";

/** The Round 3 screens: the verdict, the evidence check, the conflict choice, Undo, the reply's colours, the next step. */

const NOW = new Date(2026, 11, 28, 12);
type Row = [label: string, decision: Candidate["decision"], modality: Candidate["modality"], sentenceId: string, quote: string];

function analyse(text: string, rows: Row[], vagueTerms: { term: string; sentenceId: string }[] = []): AnalyzeResponse {
  const sentences = splitSentences(text);
  const candidates = rows.map(([label, decision, modality, sentenceId, quote]) => ({ label, decision, modality, sentenceId, quote }));
  return { ...buildBrief(text, sentences, { candidates, vagueTerms }, NOW), sentences, meta: { model: "m", ms: 1, reviewMs: 1, reviewStatus: "done" } };
}

const SALON: Row[] = [
  ["Salon website", "project", "required", "S1", "We need a website for our salon"],
  ["Home, services, contact", "pages", "required", "S2", "Pages: home, services, contact"],
  ["Cash at the salon", "payment", "required", "S3", "Customers pay cash at the salon"],
  ["Launch on 20 January", "launch_date", "required", "S4", "Launch on 20 January 2027"],
];
const SALON_TEXT = "We need a website for our salon. Pages: home, services, contact. Customers pay cash at the salon. Launch on 20 January 2027.";

const example = precomputedAnalysis(EXAMPLE_REQUEST)!;

async function exampleReply() {
  const matched = await matchText(SAMPLE_REPLY, matchContext(example, () => undefined), 1, async () => {
    throw new Error("the example must not call the network");
  });
  return addMatchResult(EMPTY_REPLIES, example, SAMPLE_REPLY, matched);
}

const textOf = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();

describe("ready to quote", () => {
  it("names each open decision a price depends on, with its state", () => {
    const v = readiness(example, EMPTY_EDITS);
    expect(v.label).toBe("Not ready to quote");
    expect(v.blockers.map((b) => `${b.name} (${b.state})`)).toEqual(["Pages (Missing)", "Launch date (Unclear)", "Order handling (Missing)", "Budget (Missing)"]);
  });

  it("nothing needed is open: ready, and a decision that isn't asked for (order handling) blocks nothing", () => {
    // Only the budget is open; your own figure is enough to quote with.
    expect(readiness(analyse(SALON_TEXT, SALON), EMPTY_EDITS).blockers.map((b) => b.key)).toEqual(["budget"]);
    const v = readiness(analyse(SALON_TEXT, SALON), { ...EMPTY_EDITS, decisions: { budget: "₹40,000" } });
    expect(v).toMatchObject({ ready: true, label: "Ready to quote", blockers: [] });
  });

  it("your own value unblocks it for you; the client's status and the open question stay as they were", () => {
    const edits: BriefEdits = { ...EMPTY_EDITS, decisions: { launch_date: "1 March 2027" } };
    expect(readiness(example, edits).blockers.map((b) => b.key)).toEqual(["pages", "order_handling", "budget"]);
    expect(example.checklist.find((r) => r.decision === "launch_date")?.state).toBe("Unclear");
  });
});

describe("the evidence check says what happened to the item, and never more", () => {
  const line = (label: string, a = example) => evidenceLine(evidenceCheck(a.items.find((i) => i.label === label)!, a.meta.reviewStatus));
  const a = analyse("We need a website for our salon. Pages: home, services, contact. Maybe a blog later. No online payments.", [
    ["Pages", "pages", "required", "S2", "Pages: home, services, contact"],
    ["Blog", "blog", "tentative", "S3", "Maybe a blog later"],
    ["No online payments", "payment", "excluded", "S4", "No online payments"],
    ["Invented", "analytics", "required", "S1", "words that are not there"],
  ]);

  it("Confirmed, hedged, ruled out, and a quote that isn't there", () => {
    expect(line("Pages", a)).toBe("Exact words found ✓ · no hedging · AI review: kept");
    expect(line("Blog", a)).toMatch(/^Exact words found ✓ · deferred by client/);
    expect(line("No online payments", a)).toBe("Exact words found ✓ · clear “no” in the wording");
    expect(line("Invented", a)).toBe("words not found in the message");
  });

  it("the AI review is only claimed when it ran", () => {
    const item = a.items.find((i) => i.label === "Pages")!;
    expect(evidenceLine(evidenceCheck(item, "disabled"))).toContain("AI review: off");
    expect(evidenceLine(evidenceCheck({ ...item, status: "Unclear", reasons: ["not reviewed"] }, "failed"))).toContain("AI review: didn’t run");
    expect(evidenceLine(evidenceCheck(item, "failed"))).not.toContain("kept");
  });
});

describe("the client said two different things: you pick, code never does", () => {
  const a = analyse("We need a website for our salon. We want online payments. We don't want online payments.", [
    ["Salon website", "project", "required", "S1", "We need a website for our salon"],
    ["Online payments", "payment", "required", "S2", "We want online payments"],
    ["Online payments", "payment", "excluded", "S3", "We don't want online payments"],
  ]);

  it("neither is Confirmed; both are shown side by side, each a button", () => {
    const [conflict, ...rest] = openConflicts(a.items);
    expect(rest).toEqual([]);
    expect(conflict.options.map((o) => [o.sentenceId, o.status])).toEqual([["S2", "Unclear"], ["S3", "OutOfScope"]]);
    const html = renderToStaticMarkup(createElement(ConflictCard, { topic: "Payment", options: conflict.options.map((o) => ({ key: o.id, quote: o.quote, sentenceId: o.sentenceId, where: "in the message", onPick: () => {} })) }));
    expect(html.match(/<button/g)).toHaveLength(2);
    expect(textOf(html)).toContain("The client said two different things. Pick the one that stands; your choice is recorded.");
  });

  it("the choice settles the decision as yours, keeps the other as evidence, and undo restores the analysis", () => {
    const [{ options }] = openConflicts(a.items);
    const at = "2026-12-28T09:00:00.000Z";
    const edits = applyEdit(EMPTY_EDITS, buildBriefDoc(a, EMPTY_EDITS), { type: "chooseStatement", id: options[0].id, at });
    const b = withChosen(a, edits);
    expect(b.items.find((i) => i.id === options[0].id)).toMatchObject({ status: "Confirmed", settledByYou: true });
    expect(b.items.find((i) => i.id === options[1].id)).toMatchObject({ status: "Superseded", supersededBy: options[0].id });
    expect(b.checklist.find((r) => r.decision === "payment")?.state).toBe("Settled");
    expect(b.questions.some((q) => q.decision === "payment")).toBe(false);
    expect(openConflicts(b.items)).toEqual([]);
    // Said as yours in the exported brief, with the client's words.
    expect(briefMarkdown(b, buildBriefDoc(b, edits), { edits })).toMatch(/- Payment: .* — Settled by you · client said: “We want online payments”/);
    expect(choicesMade(b.items, edits).map((c) => [c.kept.sentenceId, c.over.map((o) => o.sentenceId), c.at])).toEqual([["S2", ["S3"], at]]);
    const undone = applyEdit(edits, buildBriefDoc(b, edits), { type: "undoChooseStatement", id: options[0].id });
    expect(undone).toEqual(EMPTY_EDITS);
    expect(withChosen(a, undone)).toBe(a);
  });
});

describe("Undo after a decision", () => {
  it("offers it for decisions, not for typing or ticking", () => {
    expect(undoLabel({ type: "accept", id: "P1" })).toBe("Accepted");
    expect(undoLabel({ type: "acceptClear" }, 3)).toBe("Accepted 3");
    expect(undoLabel({ type: "acceptClear" }, 0)).toBeNull();
    expect(undoLabel({ type: "chooseStatement", id: "I1", at: "" })).toBe("Statement chosen");
    expect(undoLabel({ type: "editNotes", text: "x" })).toBeNull();
    expect(undoLabel({ type: "undo", id: "P1" })).toBeNull();
  });

  it("takes back exactly one step and says so in the decision history", async () => {
    const before = await exampleReply();
    const at = "2026-12-28T10:00:00.000Z";
    const back = takeBack({ label: "Accepted", about: "Launch date", edits: EMPTY_EDITS, replies: before }, at);
    expect(back.edits).toBe(EMPTY_EDITS);
    expect(back.replies.proposals).toEqual(before.proposals);
    const history = buildDecisionHistory({ createdAt: "2026-12-28T08:00:00.000Z", lastReplyAt: "2026-12-28T09:00:00.000Z" }, back.replies);
    expect(history.entries.at(-1)).toMatchObject({ kind: "undone", title: "Taken back · Accepted: Launch date", at });
  });

  it("a choice between two statements is listed and counted in the history", () => {
    const at = "2026-12-28T09:00:00.000Z";
    const h = buildDecisionHistory({ createdAt: "2026-12-28T08:00:00.000Z" }, EMPTY_REPLIES, [], [{ title: "Launch date: kept S3 over S2", at }]);
    expect(h.entries.map((e) => e.kind)).toEqual(["analysed", "choice"]);
    expect(h.decisions).toBe(1);
  });
});

describe("the reply's lines are coloured by what they did", () => {
  it("green answers, red changes a decision, amber is still vague; every colour is on the reply's exact words", async () => {
    const replies = await exampleReply();
    const tones = Object.fromEntries(replies.proposals.map((p) => [p.sentenceId, lineTone(p, example.items)]));
    expect(tones).toMatchObject({ R1: "confirmed", R4: "unclear", R5: "out", R6: "confirmed" });
    const log = replies.sentences;
    for (const s of replyLineSpans(replies, example.items)) {
      const sentence = log.find((x) => x.start <= s.start && s.end <= x.end)!;
      expect(replies.proposals.some((p) => sentence.text.slice(s.start - sentence.start, s.end - sentence.start).includes(p.quote) || p.passages?.length)).toBe(true);
    }
  });

  it("the request shows what a reply would replace (R5?), and what it replaced once you use it (R5)", async () => {
    const replies = await exampleReply();
    expect(replacedSpans(example.sentences, replies, example.items).map((x) => x.by)).toEqual(["R5?"]);
    const p = replies.proposals.find((x) => x.sentenceId === "R5")!;
    const used = applyReplyAction(replies, example, { type: "useReply", id: p.id });
    expect(replacedSpans(example.sentences, used, withReplies(example, used).items).map((x) => x.by)).toContain("R5");
    const rejected = applyReplyAction(replies, example, { type: "keepOriginal", id: p.id });
    expect(replacedSpans(example.sentences, rejected, withReplies(example, rejected).items).map((x) => x.by)).not.toContain("R5?");
  });
});

describe("Next step: one thing to do", () => {
  it("replies waiting first, then send, then paste the reply, then the brief", () => {
    expect(nextStep({ questions: 4, pendingReplies: 2, messageCopied: true })).toBe("updates");
    expect(nextStep({ questions: 4, pendingReplies: 0, messageCopied: false })).toBe("send");
    expect(nextStep({ questions: 4, pendingReplies: 0, messageCopied: true })).toBe("reply");
    expect(nextStep({ questions: 0, pendingReplies: 0, messageCopied: false })).toBe("brief");
  });

  it("the send step: the count, WhatsApp and email carry the same message, and nobody's address", () => {
    const message = clientMessage(buildBriefDoc(example, EMPTY_EDITS));
    const html = renderToStaticMarkup(createElement(NextStep, { questions: 5, blockersAsked: 3, pendingReplies: 0, messageCopied: false, message: () => message, subject: "Questions" }));
    expect(textOf(html)).toContain("5 questions ready, including the 3 blockers.");
    const href = (re: RegExp) => html.match(re)![1].replace(/&amp;/g, "&");
    expect(new URL(href(/href="(https:\/\/wa\.me\/[^"]+)"/)).searchParams.get("text")).toBe(message);
    expect(href(/href="(mailto:[^"]+)"/)).toMatch(/^mailto:\?subject=Questions&body=/);
  });

  it("a message too long for a mail link is pasted instead, never cut", () => {
    expect(mailLink("Hi", "Short").fits).toBe(true);
    const long = mailLink("Hi", "x".repeat(MAX_MAILTO));
    expect(long.fits).toBe(false);
    expect(decodeURIComponent(long.href)).toContain("[Paste the message here]");
  });
});

describe("loading words", () => {
  it("named steps in order, the last one stays, then the slow note", () => {
    expect(loadingWords("reply", 0)).toBe("Reading the reply…");
    expect(STEP_AT.map((at) => loadingWords("message", at))).toEqual([...LOADING_STEPS]);
    expect(loadingWords("message", SLOW_AT - 1)).toBe(LOADING_STEPS.at(-1));
    expect(loadingWords("message", SLOW_AT)).toBe(SLOW);
  });
});

describe("your additions stay apart from the client's decisions in every export", () => {
  it("nothing added: no section; added: one section, marked as yours, and never in Decisions", () => {
    const md = (edits: BriefEdits) => briefMarkdown(example, buildBriefDoc(example, edits), { edits });
    expect(md(EMPTY_EDITS)).not.toContain("Your additions");
    const doc = buildBriefDoc(example, EMPTY_EDITS);
    let edits = applyEdit(EMPTY_EDITS, doc, { type: "setDecision", decision: "pages", text: "Home and menu", original: null });
    edits = applyEdit(edits, buildBriefDoc(example, edits), { type: "addLine", text: "Instagram feed" });
    const out = md(edits);
    const [before, after] = out.split("## Your additions · not from the client");
    expect(before).toContain("- Pages: To be confirmed — Missing · your value is under Your additions");
    expect(before).not.toMatch(/Home and menu|Instagram feed/);
    expect(after).toContain("- Pages: Home and menu — Set by you · the client said nothing about this");
    expect(after).toContain("- [ ] Instagram feed [Added by you]");
  });
});

describe("a decision's value never repeats its own name", () => {
  it.each([
    ["pages", "Pages", "Pages: home, menu, about.", "home, menu, about"],
    ["pages", "Pages: home, menu", "x", "home, menu"],
    ["content_owner", "Content provider", "My sister will send photos and text.", "My sister will send photos and text"],
    ["pages", "Pages", "Pages:", "Pages:"],
  ] as const)("%s, label “%s”", (decision, label, quote, value) => {
    expect(itemValue({ decision, label, quote })).toBe(value);
  });
});

describe("the tabs", () => {
  it("Suggestions sits between Review and Client reply; the message never calls a brief signed off", () => {
    const header = textOf(renderToStaticMarkup(createElement(AppHeader, { project: "Salon", view: "review", onView: () => {}, onNewRequest: () => {} })));
    expect(header).toMatch(/Review Suggestions Client reply Brief/);
    expect(viewTitle("reply", "Salon")).toBe("Client reply · Salon");
    const review = textOf(renderToStaticMarkup(createElement(ReviewScreen, { result: example, doc: buildBriefDoc(example, EMPTY_EDITS), dispatch: () => {} })));
    expect(`${header} ${review}`).not.toMatch(/signed off by the client|legally binding/i);
  });
});
