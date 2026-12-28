import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/ask/route";
import { AskPanel, NOT_MENTIONED, TRY_TOPIC } from "@/components/AskPanel";
import { askBook, askRequestOf, planFor, searchBook, type AskBook } from "./ask";
import { askBrief, checkAnswer, type AskSentence } from "./ask-answer";
import { buildBrief } from "./brief";
import { buildBriefDoc, EMPTY_EDITS } from "./brief-doc";
import { buildBriefDocument } from "./brief-document";
import { ModelCallError, resting, type ModelCall } from "./gemini";
import { rateLimiter } from "./rate-limit";
import { addMatchResult, applyReplyAction, EMPTY_REPLIES, matchContext, withReplies, type ReplyState } from "./reply";
import { matchReply } from "./reply-match";
import type { Candidate } from "./schema";
import { splitRequest } from "./speakers";
import type { AnalyzeResponse } from "./types";

/** "Ask your brief": answers only from the client's messages. Every model answer here is scripted: no network. */

const NOW = new Date(2026, 11, 28, 12);
const REQUEST =
  "We need a website for our bakery. We don't want online payments, we'll take cash on delivery. Launch it ASAP. Pages: home, menu and contact.";

function analysis(): AnalyzeResponse {
  const { sentences } = splitRequest(REQUEST);
  const c = (sentenceId: string, quote: string, label: string, decision: Candidate["decision"], modality: Candidate["modality"] = "required"): Candidate => ({ sentenceId, quote, label, decision, modality });
  const candidates = [
    c("S1", "a website for our bakery", "Bakery website", "project"),
    c("S2", "We don't want online payments", "Online payments", "payment", "excluded"),
    c("S2", "we'll take cash on delivery", "Cash on delivery", "payment"),
    c("S3", "Launch it ASAP", "Launch ASAP", "launch_date"),
    c("S4", "home, menu and contact", "Home, menu and contact", "pages"),
  ];
  return { sentences, ...buildBrief(REQUEST, sentences, { candidates, vagueTerms: [{ term: "ASAP", sentenceId: "S3" }] }, NOW), meta: { model: "m", ms: 1, reviewMs: null, reviewStatus: "disabled" } };
}

const bookOf = (a: AnalyzeResponse, replies: ReplyState = EMPTY_REPLIES, times?: { createdAt: string; lastReplyAt?: string }): AskBook => {
  const doc = buildBriefDoc(a, EMPTY_EDITS);
  return askBook(buildBriefDocument({ title: "", date: NOW, analysis: a, doc, edits: EMPTY_EDITS, replies, history: { replies, ...times } }), a, replies, doc.questions, times?.createdAt);
};

/** The brief after the client answered "Launch on 20 January", accepted or still waiting. */
async function book(state: "none" | "waiting" | "accepted" = "none"): Promise<AskBook> {
  const a = analysis();
  let replies = EMPTY_REPLIES;
  if (state !== "none") {
    const questions = matchContext(a, () => undefined);
    const q = questions.find((x) => x.decision === "launch_date")!;
    const said = JSON.stringify({ matches: [{ questionId: q.id, sentenceId: "R1", quote: "Launch on 20 January", answer: "20 January", label: "Launch on 20 January", modality: "required", kind: "answers", status: "clear", contradicts: false, vagueTerms: [] }] });
    replies = addMatchResult(replies, a, "Launch on 20 January.", await matchReply("Launch on 20 January.", questions, async () => said, "m", 1, NOW));
    expect(replies.proposals).toHaveLength(1);
    if (state === "accepted") replies = applyReplyAction(replies, a, { type: "accept", id: replies.proposals[0].id });
  }
  const now = withReplies(a, replies);
  return bookOf(now, { ...replies, times: state === "none" ? undefined : ["2026-12-28T10:00:00"] }, { createdAt: "2026-12-27T10:00:00", ...(state !== "none" && { lastReplyAt: "2026-12-28T10:00:00" }) });
}
const idOf = (b: AskBook, name: RegExp) => b.facts.find((f) => name.test(f.name))!.id;

describe("search, with no AI", () => {
  it("every client line about payment, with its day, and what the brief says now", async () => {
    const found = searchBook(await book(), "payment");
    expect(found.lines.map((l) => [l.source, l.date])).toEqual([["S2", "27 Dec 2026"]]);
    expect(found.facts[0]).toMatchObject({ name: "Payment", status: "Settled" });
  });

  it.each([["UPI", "S2"], ["COD", "S2"], ["deadline", "S3"], ["kab tak chahiye?", "S3"], ["about us page", "S4"]])("the client never wrote “%s”, the line is still found", async (asked, line) => {
    expect(searchBook(await book(), asked).lines.map((l) => l.id)).toContain(line);
  });

  it("“cash on delivery” is about paying, not about delivery", async () => {
    expect(searchBook(await book(), "delivery").lines).toEqual([]);
  });

  it("nothing said about it: no lines", async () => {
    expect(searchBook(await book(), "parking")).toMatchObject({ topic: "parking", lines: [], facts: [], asked: null });
  });

  it("a newer answer says it waits for you; once accepted, the old line says what replaced it", async () => {
    const waiting = searchBook(await book("waiting"), "launch");
    expect(waiting.lines.map((l) => [l.id, l.date])).toEqual([["S3", "27 Dec 2026"], ["R1", "28 Dec 2026"]]);
    expect(waiting.notes).toEqual({ R1: "waiting for you" });
    expect(waiting.facts[0].status).toBe("Unclear");
    const accepted = await book("accepted");
    expect(searchBook(accepted, "launch").facts[0]).toMatchObject({ status: "Settled", value: "20 Jan 2027" });
    expect(accepted.lines.some((l) => l.id === "R1" && l.about.includes("launch_date"))).toBe(true);
  });

  it("“what changed” lists the decisions whose words were replaced", () => {
    const text = "Launch on 10 January. Actually, launch on 20 January.";
    const { sentences } = splitRequest(text);
    const a: AnalyzeResponse = {
      sentences,
      ...buildBrief(text, sentences, { candidates: [{ sentenceId: "S1", quote: "Launch on 10 January", label: "Launch on 10 January", decision: "launch_date", modality: "required" }, { sentenceId: "S2", quote: "launch on 20 January", label: "Launch on 20 January", decision: "launch_date", modality: "required" }], vagueTerms: [] }, NOW),
      meta: { model: "m", ms: 1, reviewMs: null, reviewStatus: "disabled" },
    };
    const b = bookOf(a);
    expect(b.changed).toEqual(["launch_date"]);
    expect(b.lines[0]).toMatchObject({ replaced: true, notes: { launch_date: "replaced by S2" } });
    expect(b.lines[0].date).toBeUndefined(); // no time saved, no date shown
  });

  it.each([
    ["What’s still open?", "open"],
    ["Summarise what's settled", "settled"],
    ["What changed since the first message?", "changed"],
    ["What did they say about the deadline?", "search"],
    ["payment", "search"],
    ["Did they agree to the launch date?", "ai"],
  ])("“%s” → %s", (question, plan) => expect(planFor(question)).toBe(plan));
});

describe("an AI answer is checked before it is shown", () => {
  type Said = AskSentence & { quotes?: { source: string; words: string }[] };
  const say = (b: AskBook, ...sentences: Said[]) =>
    checkAnswer(JSON.stringify({ answered: true, sentences: sentences.map((s) => ({ quotes: [], ...s })) }), { ...askRequestOf(b, "q?"), facts: askRequestOf(b, "q?").facts });

  it("a sourced, true answer is shown, without the ids in its text", async () => {
    const b = await book();
    expect(say(b, { text: "The client will take cash on delivery (S2).", sources: ["S2"], quotes: [{ source: "S2", words: "cash on delivery" }] })).toEqual({
      kind: "answer",
      sentences: [{ text: "The client will take cash on delivery.", sources: ["S2"] }],
    });
  });

  it.each<[string, Said]>([
    ["a made-up quote", { text: "They want UPI.", sources: ["S2"], quotes: [{ source: "S2", words: "UPI please" }] }],
    ["made-up words in quotation marks", { text: "They said “pay by card”.", sources: ["S2"], quotes: [{ source: "S2", words: "cash on delivery" }] }],
    ["a line that doesn't exist", { text: "They want a blog.", sources: ["S9"] }],
    ["a number nobody said", { text: "They want 7 pages.", sources: ["S4"], quotes: [{ source: "S4", words: "home, menu and contact" }] }],
    ["a spelled-out number nobody said", { text: "They want seven pages.", sources: ["S4"], quotes: [{ source: "S4", words: "home, menu and contact" }] }],
    ["“agreed” about something only said, never settled", { text: "They agreed to launch ASAP.", sources: ["S3"], quotes: [{ source: "S3", words: "ASAP" }] }],
  ])("%s: the whole answer is dropped", async (_name, sentence) => {
    expect(say(await book(), sentence)).toEqual({ kind: "unverified" });
  });

  it("“confirmed” about an open decision is dropped; about a settled one it is fine", async () => {
    const b = await book();
    expect(say(b, { text: "The launch date is confirmed.", sources: [idOf(b, /launch/i)] })).toEqual({ kind: "unverified" });
    expect(say(b, { text: "The launch date is not confirmed yet.", sources: [idOf(b, /launch/i)] }).kind).toBe("answer");
    expect(say(b, { text: "Payment is settled.", sources: [idOf(b, /payment/i)] }).kind).toBe("answer");
  });

  it("a claim without a source is left out; with nothing left, nothing is shown", async () => {
    const b = await book();
    const good: Said = { text: "They need home, menu and contact.", sources: ["S4"], quotes: [{ source: "S4", words: "home, menu and contact" }] };
    expect(say(b, good, { text: "They are easy to work with.", sources: [] })).toMatchObject({ sentences: [{ sources: ["S4"] }] });
    expect(say(b, { text: "They are easy to work with.", sources: [] })).toEqual({ kind: "unverified" });
  });

  it("an answer built on a line you haven't accepted must say it is waiting", async () => {
    const b = await book("waiting");
    const quotes = [{ source: "R1", words: "Launch on 20 January" }];
    expect(say(b, { text: "The site launches on 20 January.", sources: ["R1"], quotes })).toEqual({ kind: "unverified" });
    expect(say(b, { text: "The client has since written 20 January, and that is waiting for you.", sources: ["R1"], quotes }).kind).toBe("answer");
  });

  it("not JSON, or “the lines don't say”", async () => {
    const request = askRequestOf(await book(), "q?");
    expect(checkAnswer("Sure! They want…", request)).toEqual({ kind: "unverified" });
    expect(checkAnswer(JSON.stringify({ answered: false, sentences: [] }), request)).toEqual({ kind: "none" });
  });

  it("the AI is out of quota: one try on the second model, then the error the panel turns into a search", async () => {
    const quota = new ModelCallError("quota", 429);
    const call = vi.fn<ModelCall>().mockRejectedValue(quota);
    const second = vi.fn<ModelCall>().mockRejectedValue(quota);
    await expect(askBrief(askRequestOf(await book(), "q?"), call, second)).rejects.toBe(quota);
    expect([call.mock.calls.length, second.mock.calls.length]).toEqual([1, 1]);
  });
});

describe("POST /api/ask", () => {
  beforeEach(() => {
    rateLimiter.reset();
    resting.clear();
    vi.stubEnv("GEMINI_API_KEY", "");
  });
  afterEach(() => vi.unstubAllEnvs());
  const post = (body: unknown) => POST(new Request("http://localhost/api/ask", { method: "POST", headers: { "x-forwarded-for": "1.2.3.4" }, body: typeof body === "string" ? body : JSON.stringify(body) }));
  const good = { question: "When?", lines: [{ id: "S1", text: "ASAP" }], facts: [], open: [] };

  it("refuses what isn't a question about a brief, and says when no key is set", async () => {
    const status = async (body: unknown) => (await post(body)).status;
    expect(await status("{")).toBe(400);
    expect(await status({ ...good, question: " " })).toBe(400);
    expect(await status({ ...good, question: "a".repeat(301) })).toBe(400);
    expect(await status({ ...good, lines: [] })).toBe(400);
    expect(await status(good)).toBe(500);
  });

  it("20 questions in 10 minutes from one network, then a wait", async () => {
    for (let i = 0; i < 20; i++) expect((await post("{")).status).toBe(400);
    expect((await post(good)).status).toBe(429);
  });
});

describe("the panel", () => {
  const text = (b: AskBook, question: string, ai?: object) =>
    renderToStaticMarkup(createElement(AskPanel, { book: b, entries: [{ id: 1, question, plan: planFor(question), ...(ai && { ai }) }] as never, setEntries: () => {}, onClose: () => {}, onOpenLine: () => {}, onOpenReview: () => {}, onAddQuestion: () => {} }))
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ");

  it("nothing said about it: says so, and offers to add a question", async () => {
    const shown = text(await book(), "parking");
    expect(shown).toContain(NOT_MENTIONED);
    expect(shown).toContain("Add a question about it");
  });

  it("AI busy, or its answer failed the checks: the client's own lines instead", async () => {
    const q = "Did they agree to the launch date?";
    const busy = text(await book(), q, { state: "failed", why: "Our AI provider is busy, try again in a minute" });
    expect(busy).toContain("Our AI provider is busy, try again in a minute. No AI answer this time.");
    expect(busy).toContain("“Launch it ASAP.”");
    expect(text(await book(), q, { state: "done", answer: { kind: "unverified" } })).toContain("didn’t pass our checks, so it isn’t shown");
  });

  it("no AI answer: “in a hurry” still finds ASAP, and nothing claims the client never said it", async () => {
    const b = await book();
    const failed = { state: "failed", why: "The AI took too long" };
    const hurry = text(b, "Is the client in a hurry?", failed);
    expect(hurry).toContain("“Launch it ASAP.”");
    expect(hurry).toMatch(/Launch date: .*Unclear/);
    for (const [q, ai] of [["Is the client in a hurry?", failed], ["Do they have parking?", failed], ["Is the owner friendly?", { state: "done", answer: { kind: "none" } }], ["Is it too expensive for them?", failed]] as const) expect(text(b, q, ai), q).not.toContain(NOT_MENTIONED);
    expect(text(b, "Do they have parking?", failed)).toContain(TRY_TOPIC);
    // A question that names its topic isn't pulled to the launch date by "when".
    expect(searchBook(b, "When should customers pay?").facts.map((f) => f.key)).not.toContain("launch_date");
  });

  it("whatever the AI wrote, the brief's own status and a waiting newer answer stand beside it", async () => {
    const shown = text(await book("waiting"), "Did they agree to the launch date?", { state: "done", answer: { kind: "answer", sentences: [{ text: "The client asked for it ASAP.", sources: ["S3"] }] } });
    expect(shown).toContain("Newer, waiting for your yes or no: “Launch on 20 January.”");
    expect(shown).toMatch(/Launch date: .*Unclear/);
    expect(shown).toContain("Worded by AI. Its sources, quotes and numbers were checked by code.");
  });

  it("what's open and what's settled come from the brief, and a missing value reads “To be confirmed”", async () => {
    const b = await book();
    expect(text(b, "What’s still open?")).toContain(`${b.open.length} open questions`);
    expect(text(b, "What’s settled?")).toContain("Settled so far");
    expect(text(b, "domain")).toContain("To be confirmed");
  });
});
