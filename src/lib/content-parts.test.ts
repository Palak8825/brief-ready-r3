import { describe, expect, it } from "vitest";
import { buildBrief } from "./brief";
import { hinglishQuestion } from "./hinglish";
import { addMatchResult, applyReplyAction, EMPTY_REPLIES, matchContext, withReplies, type ReplyState } from "./reply";
import { matchReply } from "./reply-match";
import type { Candidate } from "./schema";
import { splitRequest } from "./speakers";
import type { AnalyzeResponse } from "./types";

/** Who provides the content: the photos and the text. One half never settles both. No network. */

const NOW = new Date(2026, 11, 28, 12);
const START = "Coaching classes ke liye website banana hai.";
/** Each further sentence, or [sentence, its quotes], is a content item. */
function analyse(lines: (string | [string, string[]])[]): AnalyzeResponse {
  const text = [START, ...lines.map((l) => (typeof l === "string" ? `${l}.` : `${l[0]}.`))].join(" ");
  const { sentences } = splitRequest(text);
  const candidates: Candidate[] = [
    { sentenceId: "S1", quote: START.slice(0, -1), label: "Website", decision: "project", modality: "required" },
    ...lines.flatMap((l, n) => (typeof l === "string" ? [l] : l[1]).map((quote): Candidate => ({ sentenceId: `S${n + 2}`, quote, label: "Content", decision: "content_owner", modality: "required" }))),
  ];
  return { sentences, ...buildBrief(text, sentences, { candidates, vagueTerms: [] }, NOW), meta: { model: "m", ms: 1, reviewMs: null, reviewStatus: "disabled" } };
}
const content = (a: AnalyzeResponse) => a.items.filter((i) => i.decision === "content_owner").map((i) => i.status);
const row = (a: AnalyzeResponse) => a.checklist.find((r) => r.decision === "content_owner")!.state;
const asked = (a: AnalyzeResponse) => a.questions.filter((q) => q.decision === "content_owner" && !q.answeredIn).map((q) => q.text);

async function answer(base: AnalyzeResponse, state: ReplyState, text: string): Promise<ReplyState> {
  const now = withReplies(base, state);
  const questions = matchContext(now, () => undefined);
  const q = questions.find((x) => x.decision === "content_owner" && !x.isNew)!;
  const first = state.sentences.length + 1;
  const match = { questionId: q.id, sentenceId: `R${first}`, quote: text.replace(/\.$/, ""), answer: text, label: "Content", modality: "required", status: "clear", contradicts: false, vagueTerms: [] };
  const matched = addMatchResult(state, now, text, await matchReply(text, questions, async () => JSON.stringify({ matches: [match] }), "m", first, NOW));
  return applyReplyAction(matched, base, { type: "accept", id: matched.proposals.at(-1)!.id });
}

describe("the photos are one half of the content", () => {
  it.each(["Photos main bhej dunga", "I will send the photos", "My sister has pictures ready"])("“%s”: Unclear, and only the text is asked about", (line) => {
    const a = analyse([line]);
    expect([content(a), row(a), asked(a)]).toEqual([["Unclear"], "Unclear", ["Who will write the text?"]]);
  });

  it("the text alone leaves the photos open", () => {
    const a = analyse(["Text hum likh denge"]);
    expect([content(a), asked(a)]).toEqual([["Unclear"], ["Who will provide the photos?"]]);
  });

  it.each([
    ["one sentence", ["Photos aur text main bhej dunga"]],
    ["the content", ["We will provide the content"]],
    ["photos and the menu", ["I will send photos and the menu"]],
    ["who, with neither named", ["My sister will handle that"]],
    ["two sentences", ["Photos main bhej dunga", "Text meri behen likhegi"]],
    ["split by the AI", [["Photos main dunga aur text meri behen likhegi", ["Photos main dunga", "text meri behen likhegi"]]]],
  ] as [string, (string | [string, string[]])[]][])("settled by both halves: %s", (_, lines) => {
    const a = analyse(lines);
    expect(content(a).every((s) => s === "Confirmed")).toBe(true);
    expect([row(a), asked(a)]).toEqual(["Settled", []]);
  });
});

describe("the other half, from a reply", () => {
  it("completes it: both lines Confirmed, the photos not replaced, nothing left to ask", async () => {
    const base = analyse(["Photos main bhej dunga"]);
    const now = withReplies(base, await answer(base, EMPTY_REPLIES, "My nephew will write the text."));
    const said = now.items.filter((i) => i.decision === "content_owner");
    expect(said.map((i) => i.status)).not.toContain("Superseded");
    expect(said.every((i) => i.status === "Confirmed")).toBe(true);
    expect(said.flatMap((i) => [i.quote, ...(i.also ?? []).map((x) => x.quote)])).toEqual(["Photos main bhej dunga", "My nephew will write the text"]);
    expect([row(now), asked(now)]).toEqual(["Settled", []]);
  });

  it("one half answers half the question; the next reply is asked for the rest", async () => {
    const base = analyse([]);
    expect(asked(base)).toEqual(["Who will provide the photos, text and prices?"]);
    const one = await answer(base, EMPTY_REPLIES, "I will send the photos.");
    expect([row(withReplies(base, one)), asked(withReplies(base, one))]).toEqual(["Unclear", ["Who will write the text?"]]);
    const two = withReplies(base, await answer(base, one, "My nephew will write the text."));
    expect([row(two), asked(two)]).toEqual(["Settled", []]);
  });

  it("the questions have their Hinglish", () => {
    expect([hinglishQuestion("Who will write the text?"), hinglishQuestion("Who will provide the photos?")]).toEqual(["Text kaun likhega?", "Photos kaun dega?"]);
  });
});
