import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { engines, POST } from "@/app/api/transcribe/route";
import { replyToneSpans } from "./highlight";
import { buildBrief } from "./brief";
import { buildBriefDoc, EMPTY_EDITS } from "./brief-doc";
import { briefMarkdown, itemValue } from "./brief-document";
import { buildConversation, conversationText, editConversation, extendConversation, labelSentences, repeatedMessages, type ConversationPart, type ScreenshotBubble } from "./conversation";
import { transcribeVoiceNote } from "./conversation-client";
import { ModelCallError } from "./gemini";
import { rateLimiter } from "./rate-limit";
import type { Candidate } from "./schema";
import { splitRequest } from "./speakers";
import { transcribeAudio, TranscribeError, type SttEngine } from "./transcribe";
import { AUDIO_ERRORS, MAX_AUDIO_BYTES } from "./transcribe-limits";
import type { AnalyzeResponse } from "./types";
import { exportedMessages, parseWhatsAppExport } from "./whatsapp-export";

/**
 * Improvement 1, "Mixed client conversations": voice notes and up to 3 chat
 * screenshots become one ordered conversation; later corrections replace
 * earlier requests; every item links to its source line. The model's and the
 * speech engines' answers are scripted: no network.
 */

const NOW = new Date(2026, 11, 28, 12);
const client = (text: string): ScreenshotBubble => ({ speaker: "client", text });
const you = (text: string): ScreenshotBubble => ({ speaker: "you", text });
const shot = (...bubbles: ScreenshotBubble[]): ConversationPart => ({ kind: "screenshot", bubbles });
const voice = (transcript: string): ConversationPart => ({ kind: "voice", transcript });

/** [the client's words, label, decision, modality]: the sentence is found by the words. */
type Said = [string, string, Candidate["decision"], Candidate["modality"]?];

function analyse(text: string, said: Said[]) {
  const { sentences } = splitRequest(text);
  const candidates = said.map(([quote, label, decision, modality = "required"]): Candidate => {
    const sentence = sentences.find((s) => s.text.includes(quote));
    if (!sentence) throw new Error(`not in the text: ${quote}`);
    return { label, decision, modality, sentenceId: sentence.id, quote };
  });
  return { sentences, brief: buildBrief(text, sentences, { candidates, vagueTerms: [] }, NOW) };
}

/** The whole path: parts → one conversation → the brief, with each sentence's source. */
function fromParts(parts: ConversationPart[], said: Said[]) {
  const { text, spans } = conversationText(buildConversation(parts));
  const { sentences, brief } = analyse(text, said);
  const labelled = labelSentences(sentences, spans);
  const sourceOf = (id: string) => labelled.find((s) => s.id === id)?.source;
  return { brief, sentences: labelled, sourceOf };
}

describe("the demo: a voice note asks for online payments, a later screenshot starts with COD", () => {
  const demo = () =>
    fromParts(
      [voice("We need a website for our bakery with online payments."), shot(you("How should customers pay?"), client("Let's start with COD, online payments later"))],
      [
        ["website for our bakery", "Bakery website", "project"],
        ["with online payments", "Online payments", "payment"],
        ["Let's start with COD", "Cash on delivery", "payment"],
        ["online payments later", "Online payments", "payment", "preferred"],
      ],
    );

  it("COD is Confirmed and online payments is Later, each linked to its source; the voice note's request is replaced", () => {
    const { brief, sourceOf } = demo();
    expect(brief.items.map((i) => [i.quote, i.status, sourceOf(i.sentenceId)])).toEqual([
      ["with online payments", "Superseded", "V1"],
      ["Let's start with COD", "Confirmed", "SS1·L2"],
      ["online payments later", "Unclear", "SS1·L2"],
    ]);
    expect(brief.items[2].reasons).toEqual(['deferred: "later"']);
    expect(brief.items[0].supersededBy).toBe(brief.items[1].id);
    expect(brief.items.some((i) => i.reasons.includes("conflicting statements"))).toBe(false);
  });

  it("the earlier words are struck through and point at the line that replaced them", () => {
    const { brief, sentences, sourceOf } = demo();
    const [struck] = replyToneSpans(sentences, [], brief.items);
    expect(struck.tone).toBe("replaced");
    expect(struck.link?.kind === "line" && sourceOf(struck.link.sentenceId)).toBe("SS1·L2");
  });

  it("the exported brief names the sources, never S-numbers", () => {
    const { brief, sentences } = demo();
    const analysis = { ...brief, sentences, meta: {} } as unknown as AnalyzeResponse;
    const md = briefMarkdown(analysis, buildBriefDoc(analysis, EMPTY_EDITS), { date: NOW });
    expect(md).toContain("- Payment: Cash on delivery — Settled · “Let's start with COD” (SS1·L2)");
    expect(md).toContain("- Online payments — “online payments later” (SS1·L2)");
    expect(md).toContain("V1 We need a website for our bakery with online payments.");
    expect(md).not.toMatch(/\bS\d+\b/);
  });
});

describe("one ordered conversation", () => {
  it("overlapping screenshots: repeated messages are dropped, a cut-off bubble keeps its fuller text", () => {
    const parts = [shot(client("Hi, we need a site"), you("Which pages do you need for the site?")), shot(you("pages do you need for the site?"), client("Home and menu"))];
    expect(buildConversation(parts).map((m) => [m.source, m.speaker, m.text])).toEqual([
      ["SS1·L1", "client", "Hi, we need a site"],
      ["SS1·L2", "you", "Which pages do you need for the site?"],
      ["SS2·L2", "client", "Home and menu"],
    ]);
    expect(repeatedMessages(parts)).toEqual([{ source: "SS2·L1", text: "pages do you need for the site?" }]);
  });

  it("the same words from the other speaker, or a later \"Ok\", are new messages and are kept", () => {
    const messages = buildConversation([shot(client("Ok"), you("Any deadline?")), shot(client("Any deadline?"), client("Ok"))]);
    expect(messages).toHaveLength(4);
  });

  it("typed lines, voice notes and screenshots keep their order, speaker and source", () => {
    const messages = buildConversation([{ kind: "text", text: "Priya: Bakery site please\nYou: Sure" }, voice("Online order chahiye"), shot(client("Pickup only"))]);
    expect(messages.map((m) => [m.source, m.speaker, m.order])).toEqual([["T1", "client", 0], ["T2", "you", 1], ["V1", "client", 2], ["SS1·L1", "client", 3]]);
  });

  it("your lines are context: a chat when there are any, plain text otherwise", () => {
    expect(conversationText(buildConversation([shot(you("Pages?"), client("Home"))])).text).toBe("You: Pages?\nClient: Home");
    expect(conversationText(buildConversation([shot(client("Home"))])).text).toBe("Home");
  });

  it("fix, switch speaker, move, delete: sources never change; adding more keeps the fixes", () => {
    let list = buildConversation([voice("Bakery site"), shot(client("Home"), client("Menu"))]);
    list = editConversation(list, { type: "text", id: "SS1·L1", text: "Home page" });
    list = editConversation(list, { type: "flip", id: "SS1·L2" });
    list = editConversation(list, { type: "move", id: "SS1·L1", by: -1 });
    expect(list.map((m) => [m.source, m.speaker, m.text, m.order])).toEqual([["SS1·L1", "client", "Home page", 0], ["V1", "client", "Bakery site", 1], ["SS1·L2", "you", "Menu", 2]]);
    list = editConversation(list, { type: "delete", id: "V1" });
    const all = buildConversation([voice("Bakery site"), shot(client("Home"), client("Menu")), voice("COD only")]);
    expect(extendConversation(list, ["V1", "SS1·L1", "SS1·L2"], all).map((m) => m.text)).toEqual(["Home page", "Menu", "COD only"]);
  });
});

describe("later corrections replace earlier requests", () => {
  it("\"actually\": the blog is listed once, ruled out", () => {
    const { brief } = analyse("Maybe a blog later. Blog nahi chahiye actually.", [["Maybe a blog later", "Blog", "blog", "preferred"], ["Blog nahi chahiye actually", "Blog", "blog", "excluded"]]);
    expect(brief.items.map((i) => i.status)).toEqual(["Superseded", "OutOfScope"]);
  });

  it.each(["No wait, cash at the counter", "Abhi ke liye cash only", "Cash instead", "Actually, cash only"])("“%s” replaces UPI", (later) => {
    const { brief } = analyse(`UPI payments chahiye. ${later}.`, [["UPI payments chahiye", "UPI", "payment"], [later, "Cash", "payment"]]);
    expect(brief.items.map((i) => i.status)).toEqual(["Superseded", "Confirmed"]);
  });

  it("\"Actually, cards too\" adds an option and replaces nothing", () => {
    const { brief } = analyse("UPI payments chahiye. Actually, cards too.", [["UPI payments chahiye", "UPI", "payment"], ["Actually, cards too", "Cards", "payment"]]);
    // One payment item with both of the client's quotes.
    expect(brief.items.map((i) => [i.status, i.quote, i.also?.map((a) => a.quote)])).toEqual([["Confirmed", "UPI payments chahiye", ["Actually, cards too"]]]);
  });

  it.each(["No wait", "Actually"])("“%s” alone is a cue, never an item of its own", (cue) => {
    const { brief } = analyse(`UPI payments chahiye. ${cue}, abhi ke liye cash only.`, [["UPI payments chahiye", "UPI", "payment"], [cue, "UPI payments excluded", "payment", "excluded"], ["abhi ke liye cash only", "Cash only", "payment"]]);
    expect(brief.items.map((i) => [i.label, i.status])).toEqual([["UPI", "Superseded"], ["Cash only", "Confirmed"]]);
  });
});

describe("holiday deadlines", () => {
  const launch = (words: string) => {
    const { brief } = analyse(`We need the site live ${words}.`, [[`live ${words}`, "Launch date", "launch_date"]]);
    return { item: brief.items[0], question: brief.questions.find((q) => q.kind === "launch_vague")?.text };
  };

  it.each([
    ["by Republic Day", "On or before 26 Jan 2027"],
    ["republic day tak", "On or before 26 Jan 2027"],
    ["on Republic Day", "26 Jan 2027"],
    ["15 August tak", "On or before 15 Aug 2027"],
    ["before New Year", "Before 1 Jan 2027"],
    ["Christmas ke pehle", "On or before 25 Dec 2027"],
    ["pandrah January tak", "On or before 15 Jan 2027"],
  ])("“%s” → %s, Confirmed", (words, value) => {
    const { item } = launch(words);
    expect([item.status, itemValue(item)]).toEqual(["Confirmed", value]);
  });

  it("the reason says which day it is", () => {
    expect(launch("by Republic Day").item.reasons).toContain("named day: Republic Day = 26 January");
  });

  it("\"by Diwali\" moves every year: Unclear, and the question names it", () => {
    const { item, question } = launch("by Diwali");
    expect([item.status, item.parsedDate]).toEqual(["Unclear", undefined]);
    expect(question).toBe("You said “by Diwali”. Which exact date should we plan for?");
  });
});

describe("\"Both\" in a two-sided chat", () => {
  it.each(["Both", "Dono", "Either is fine"])("“%s” after “Cash or UPI?” confirms both, with your question as context", (answer) => {
    const { brief } = analyse(`Client: Bakery site please.\nYou: Cash or UPI?\nClient: ${answer}`, [[answer, "Payment", "payment"]]);
    expect(brief.items[0]).toMatchObject({ status: "Confirmed", label: "Cash and UPI", quote: answer, answers: { question: "Cash or UPI?", options: ["Cash", "UPI"] } });
  });

  it("no clear options in the question: stays Unclear", () => {
    const { brief } = analyse("Client: Bakery site please.\nYou: What about payments and delivery?\nClient: Both", [["Both", "Payment", "payment"]]);
    expect(brief.items[0].status).toBe("Unclear");
  });
});

describe("WhatsApp export", () => {
  const ANDROID = `28/12/26, 10:12 pm - Messages and calls are end-to-end encrypted.
28/12/26, 10:14 pm - Riya: We need a website
with a menu page
28/12/26, 10:15 pm - Palak: Cash or UPI?
28/12/26, 10:16 pm - Riya: <Media omitted>
28/12/26, 10:17 pm - Riya: This message was deleted`;
  const IPHONE = "[28/12/26, 22:14:05] Riya: We need a website\n[28/12/26, 22:15:00] Palak: Cash or UPI?";

  it("Android: long messages stay whole, media and deleted messages are left out, the chosen name is the client", () => {
    const chat = parseWhatsAppExport(ANDROID)!;
    expect(chat.names).toEqual(expect.arrayContaining(["Riya", "Palak"]));
    expect(chat.skipped).toBe(2);
    const { messages } = exportedMessages(chat, "Riya");
    expect(buildConversation([{ kind: "whatsapp", messages }]).map((m) => [m.source, m.speaker, m.text, m.at])).toEqual([
      ["WA·L1", "client", "We need a website with a menu page", "2026-12-28T22:14"],
      ["WA·L2", "you", "Cash or UPI?", "2026-12-28T22:15"],
    ]);
  });

  it("iPhone, 24-hour clock; other text files are refused", () => {
    expect(parseWhatsAppExport(IPHONE)!.messages.map((m) => m.at)).toEqual(["2026-12-28T22:14", "2026-12-28T22:15"]);
    expect(parseWhatsAppExport("just some notes")).toBeNull();
  });
});

describe("voice notes: Latin script from either engine", () => {
  const audio = { bytes: new Uint8Array(4), mimeType: "audio/ogg" as const, seconds: 8 };
  const engine = (name: SttEngine["name"], answer: string | Error, accepts?: SttEngine["accepts"]): SttEngine => ({
    name,
    ...(accepts && { accepts }),
    transcribe: vi.fn(async () => {
      if (answer instanceof Error) throw answer;
      return answer;
    }),
  });

  it("Sarvam's Latin text is used; Gemini isn't called", async () => {
    const gemini = engine("gemini", "unused");
    expect(await transcribeAudio(audio, [engine("sarvam", "online payments chahiye"), gemini])).toMatchObject({ text: "online payments chahiye", engine: "sarvam" });
    expect(gemini.transcribe).not.toHaveBeenCalled();
  });

  it.each([
    ["Hindi script", engine("sarvam", "ऑनलाइन पेमेंट")],
    ["an error", engine("sarvam", new Error("sarvam 403"))],
    ["a note too long for it", engine("sarvam", "unused", () => false)],
  ])("%s from Sarvam: Gemini writes it out instead", async (_, sarvam) => {
    expect(await transcribeAudio(audio, [sarvam, engine("gemini", "online payment chahiye")])).toMatchObject({ text: "online payment chahiye", engine: "gemini" });
  });

  it("Hindi script from both is returned flagged, to be fixed by hand", async () => {
    expect(await transcribeAudio(audio, [engine("sarvam", "पेमेंट"), engine("gemini", "पेमेंट")])).toMatchObject({ flagged: "devanagari" });
  });

  it("silence and a busy service each get their own message", async () => {
    const problemOf = (e: unknown) => (e instanceof TranscribeError ? e.problem : e);
    expect(await transcribeAudio(audio, [engine("sarvam", ""), engine("gemini", "[silence]")]).catch(problemOf)).toBe("silent");
    expect(await transcribeAudio(audio, [engine("sarvam", new ModelCallError("quota", 429))]).catch(problemOf)).toBe("busy");
  });
});

describe("POST /api/transcribe", () => {
  const OGG = new Uint8Array([...new TextEncoder().encode("OggS"), ...new Array(12).fill(0)]);
  const post = (bytes: Uint8Array<ArrayBuffer>, seconds?: number) => {
    const body = new FormData();
    body.append("audio", new File([bytes], "note.ogg", { type: "audio/ogg" }));
    if (seconds) body.append("seconds", String(seconds));
    return POST(new Request("http://localhost/api/transcribe", { method: "POST", body }));
  };
  beforeEach(() => rateLimiter.reset());
  afterEach(() => vi.restoreAllMocks());

  it("returns the words; refuses other files, notes over 2 minutes and over 4 MB; limits each network", async () => {
    vi.spyOn(engines, "create").mockReturnValue([{ name: "sarvam", transcribe: async () => "pickup only" }]);
    expect(await (await post(OGG)).json()).toMatchObject({ text: "pickup only", engine: "sarvam" });
    expect((await post(new TextEncoder().encode("not an audio file"))).status).toBe(415);
    expect((await post(OGG, 150)).status).toBe(413);
    expect((await post(new Uint8Array(MAX_AUDIO_BYTES + 1))).status).toBe(413);
    for (let i = 0; i < 6; i++) await post(OGG);
    expect((await post(OGG)).status).toBe(429);
  });

  it("the browser refuses a wrong or too long file before uploading it", async () => {
    const fetcher = vi.fn<typeof fetch>();
    const file = (name: string) => new File([OGG], name);
    expect(await transcribeVoiceNote(file("note.txt"), fetcher, 5)).toEqual({ ok: false, error: AUDIO_ERRORS.wrong_type });
    expect(await transcribeVoiceNote(file("note.ogg"), fetcher, 150)).toEqual({ ok: false, error: AUDIO_ERRORS.too_long });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
