import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TimelinePanel } from "@/components/TimelinePanel";
import { buildBrief } from "./brief";
import { buildBriefDoc, EMPTY_EDITS } from "./brief-doc";
import { briefMarkdown, buildBriefDocument } from "./brief-document";
import { currentSnapshot, buildReplyText, parseConfirmationReply, readConfirmationReply, type ConfirmationState, type Mark } from "./confirmation";
import { easierOf, easierTag, launchOptions, STILL_OPEN } from "./easier";
import { hinglishQuestion, keptAsWritten, messageIn } from "./hinglish";
import { TYPE_TEMPLATES } from "./project-type";
import { addMatchResult, applyReplyAction, EMPTY_REPLIES, matchContext, timed, withReplies, type ReplyState } from "./reply";
import { matchReply } from "./reply-match";
import { splitRequest } from "./speakers";
import type { AnalyzeResponse } from "./types";

/** What happens after the first message: the decision timeline, easier questions, and the message in Hinglish. AI answers are scripted. */

const NOW = new Date(2026, 11, 28, 12);
const REQUEST = "We need a website for our bakery. Launch it ASAP.";

function base(): AnalyzeResponse {
  const { sentences } = splitRequest(REQUEST);
  return { sentences, ...buildBrief(REQUEST, sentences, { candidates: [], vagueTerms: [{ term: "ASAP", sentenceId: "S2" }] }, NOW), meta: { model: "m", ms: 1, reviewMs: null, reviewStatus: "disabled" } };
}

/** The client answers the launch question; the reply waits as an update. */
async function answer(a: AnalyzeResponse, state: ReplyState, reply: string, status: "clear" | "partial" = "clear", at = "2026-12-28T10:00:00") {
  const now = withReplies(a, state);
  const questions = matchContext(now, () => undefined);
  const n = state.sentences.length + 1;
  const said = JSON.stringify({ matches: [{ questionId: questions.find((q) => q.decision === "launch_date" && !q.isNew)!.id, sentenceId: `R${n}`, quote: reply, answer: reply, label: reply, modality: "required", kind: "answers", status, contradicts: false, vagueTerms: [] }] });
  return timed(state, addMatchResult(state, now, reply, await matchReply(reply, questions, async () => said, "m", n, NOW)), at);
}
const decide = (s: ReplyState, a: AnalyzeResponse, type: "accept" | "keepOpen") => applyReplyAction(s, a, { type, id: s.proposals.at(-1)!.id });

describe("decision timeline", () => {
  it("ASAP, then Republic Day, then the client's own yes through the link: three dated steps", async () => {
    const a = base();
    const replies = decide(await answer(a, EMPTY_REPLIES, "by Republic Day"), a, "accept");
    const analysis = withReplies(a, replies);
    const doc = buildBriefDoc(analysis, EMPTY_EDITS);
    const sent = currentSnapshot({ title: "Bakery", analysis, doc, edits: EMPTY_EDITS, replies });
    const marks: Record<string, Mark> = Object.fromEntries(sent.items.filter((i) => i.status !== "Missing").map((i) => [i.id, { kind: "confirm" }]));
    const text = buildReplyText({ h: sent.version, items: sent.items }, marks, "Riya");
    const shares: ConfirmationState["shares"] = [{ version: sent.version, sentAt: NOW.toISOString(), refs: sent.refs }];
    const read = readConfirmationReply(parseConfirmationReply(text)!, { reply: text, effective: analysis, shares, currentVersion: sent.version, currentRefs: sent.refs, firstSentence: 2, referenceDate: NOW, decided: new Set() });
    const confirmation: ConfirmationState = { shares, replies: [{ ...read.record, receivedAt: "2026-12-29T09:00:00", round: 2 }] };
    const both = timed(replies, addMatchResult(replies, analysis, text, read.result), "2026-12-29T09:00:00");

    const document = buildBriefDocument({ title: "Bakery", date: NOW, analysis: withReplies(a, both), doc: buildBriefDoc(withReplies(a, both), EMPTY_EDITS), edits: EMPTY_EDITS, replies: both, history: { replies: both, confirmation, createdAt: "2026-12-27T10:00:00" } });
    const launch = document.timelines.find((t) => t.key === "launch_date")!;
    expect(launch.steps.map((s) => [s.date, s.source, s.quote ?? s.value, !!s.replaced, !!s.confirmed])).toEqual([
      ["27 Dec 2026", "S2", "ASAP", true, false],
      ["28 Dec 2026", "R1", "by Republic Day", false, false],
      ["29 Dec 2026", "link", "On or before 26 Jan 2027", false, true],
    ]);
    expect(launch.steps[0].note).toBe("vague, replaced by R1");
    expect(launch.steps[2].note).toBe("confirmed by client (Riya)");
    const html = renderToStaticMarkup(createElement(TimelinePanel, { timeline: launch }));
    expect(html).toMatch(/<s [^>]*>“ASAP”<\/s>/);
  });

  it("no saved time: no date is shown, never a guess", () => {
    const a = base();
    const document = buildBriefDocument({ title: "", date: NOW, analysis: a, doc: buildBriefDoc(a, EMPTY_EDITS), edits: EMPTY_EDITS, replies: EMPTY_REPLIES });
    expect(document.timelines.find((t) => t.key === "launch_date")!.steps).toEqual([{ source: "S2", quote: "ASAP", note: "vague" }]);
  });

  it("the export prints only decisions the client said more than one thing about", async () => {
    const a = base();
    const print = (s: ReplyState) => briefMarkdown(withReplies(a, s), buildBriefDoc(withReplies(a, s), EMPTY_EDITS), { replies: s });
    expect(print(EMPTY_REPLIES)).not.toContain("How these decisions changed");
    expect(print(decide(await answer(a, EMPTY_REPLIES, "by Republic Day"), a, "accept"))).toMatch(/### How these decisions changed\n+- Launch date\n {2}- S2 “ASAP”: vague, replaced by R1/);
  });

  it("a reply you rejected stays in the story, and changes nothing", async () => {
    const a = base();
    const s = applyReplyAction(await answer(a, EMPTY_REPLIES, "Launch on 20 January"), a, { type: "reject", id: "P1" });
    const now = withReplies(a, s);
    const document = buildBriefDocument({ title: "", date: NOW, analysis: now, doc: buildBriefDoc(now, EMPTY_EDITS), edits: EMPTY_EDITS, replies: s, history: { replies: s } });
    expect(document.timelines.find((t) => t.key === "launch_date")!.steps.map((x) => x.note)).toEqual(["vague", "rejected by you"]);
    expect(document.decisions.find((r) => r.key === "launch_date")?.status).toBe("Unclear");
  });
});

describe("the same answer in two replies", () => {
  it("is one item that quotes both, never two", async () => {
    const a = base();
    const once = decide(await answer(a, EMPTY_REPLIES, "Launch on 20 January"), a, "accept");
    const twice = await answer(a, once, "20 January is final");
    const launch = withReplies(a, twice).items.filter((i) => i.decision === "launch_date" && i.status === "Confirmed");
    expect(launch).toHaveLength(1);
    // The second one only says it again: nothing to accept.
    expect(twice.proposals.at(-1)!.state).toBe("confirms");
  });
});

describe("easier questions after vague answers", () => {
  it("options, then two of them, then yes or no, then it stops asking by itself", async () => {
    const a = base();
    let s = EMPTY_REPLIES;
    const seen: { tag: string; options: number; ticked: boolean }[] = [];
    for (const words of ["Soon please", "Quite soon", "As early as you can", "Whenever it is ready"]) {
      s = decide(await answer(a, s, words, "partial"), a, "keepOpen");
      const doc = buildBriefDoc(withReplies(a, s), EMPTY_EDITS);
      const q = withReplies(a, s).questions.find((x) => x.decision === "launch_date")!;
      const e = easierOf(q)!;
      seen.push({ tag: easierTag(e), options: e.options.length, ticked: doc.questions.find((x) => x.id === q.id)!.included });
      // The brief itself doesn't move.
      expect(withReplies(a, s).items).toEqual(a.items);
    }
    expect(seen).toEqual([
      { tag: "Easier question 1 of 3", options: 4, ticked: true },
      { tag: "Easier question 2 of 3", options: 3, ticked: true },
      { tag: "Easier question 3 of 3", options: 2, ticked: true },
      { tag: STILL_OPEN, options: 0, ticked: false },
    ]);
  });

  it("the dates offered are at least two weeks away, and start from the month they named", () => {
    expect(launchOptions(NOW, "soon")).toEqual(["15 January", "End of January", "End of February"]);
    expect(launchOptions(new Date(2026, 11, 2), "")[0]).toBe("End of December");
    expect(launchOptions(NOW, "maybe March")[0]).toBe("15 March");
  });
});

describe("the message in Hinglish", () => {
  const doc = buildBriefDoc(base(), EMPTY_EDITS);

  it("every app and logo question has a Hinglish sentence, and so do a website's", () => {
    for (const t of Object.values(TYPE_TEMPLATES)) for (const [, text] of Object.values(t)) expect(hinglishQuestion(text), text).toBeTruthy();
    for (const q of doc.questions) expect(hinglishQuestion(q.text), q.text).toBeTruthy();
  });

  it("the client's own words stay as they wrote them; the same questions, in the same order", () => {
    expect(hinglishQuestion('What date does "ASAP" mean for you?')).toBe('"ASAP" matlab kis date tak?');
    const [english, hinglish] = [messageIn("English", doc), messageIn("Hinglish", doc)].map((m) => m.split("\n"));
    expect(hinglish).toHaveLength(english.length);
    expect(hinglish[1]).toContain('"ASAP"');
    expect(hinglish.slice(1).every((l, i) => l.startsWith(`${i + 1}. `) && l !== english[i + 1])).toBe(true);
  });

  it("a question you wrote or edited is sent as you wrote it, and counted", () => {
    const own = [{ text: "Do you have a logo?", included: true, userAdded: true, edited: false }, { text: "Which pages should the site have?", included: true, userAdded: false, edited: true }];
    expect(messageIn("Hinglish", { questions: own as never })).toContain("1. Do you have a logo?\n2. Which pages should the site have?");
    expect(keptAsWritten({ questions: own as never })).toBe(2);
  });
});
