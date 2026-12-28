import { describe, expect, it } from "vitest";
import { analyzeRequest } from "./analyze";
import { buildBrief } from "./brief";
import { reasonLabels } from "./copy";
import { editConversation, type ConversationMessage } from "./conversation";
import { contactMask, onlyContactDetails } from "./contact-mask";
import { cutPaste } from "./cut-paste";
import { hinglishQuestion } from "./hinglish";
import { pageCount } from "./pages";
import { quickCheck } from "./quick-check";
import { addMatchResult, applyReplyAction, EMPTY_REPLIES, matchContext, openStateBefore, withReplies } from "./reply";
import { matchReply } from "./reply-match";
import type { MatchOutput } from "./reply-match";
import type { Candidate } from "./schema";
import { confirmQuestion, questionOptions, splitRequest } from "./speakers";
import { datedPart, sameTopic, siteLanguages } from "./topics";
import type { AnalyzeResponse } from "./types";

/** Messages from a live test: a correction only replaces its own topic, "Both" after a greeting, and two dates kept apart. No network. */

const NOW = new Date(2026, 11, 28, 12);
const c = (sentenceId: string, quote: string, label: string, decision: Candidate["decision"], modality: Candidate["modality"] = "required"): Candidate => ({ sentenceId, quote, label, decision, modality });
function analyse(text: string, candidates: Candidate[]): AnalyzeResponse {
  const { sentences } = splitRequest(text);
  return { sentences, ...buildBrief(text, sentences, { candidates, vagueTerms: [] }, NOW), meta: { model: "m", ms: 1, reviewMs: null, reviewStatus: "disabled" } };
}
const lines = (a: AnalyzeResponse) => a.items.map((i) => [i.decision, i.status, i.label, i.quote]);
const asks = (a: AnalyzeResponse) => a.questions.map((q) => q.text);
const quick = (text: string) => quickCheck(text, NOW)!;

describe("a correction replaces a line on the same topic only", () => {
  const CLINIC = "We need a website for my dental clinic with appointment booking. For now only English, Marathi later.";
  const project = c("S1", "We need a website for my dental clinic", "Dental clinic website", "project");
  const booking = c("S1", "appointment booking", "Appointment booking", "other");

  it("“For now only English” leaves appointment booking in", () => {
    const a = analyse(CLINIC, [project, booking, c("S2", "For now only English", "English only", "other"), c("S2", "Marathi later", "Marathi", "other", "tentative")]);
    expect(lines(a).map(([, status, label]) => [status, label])).toEqual([["Confirmed", "Appointment booking"], ["Confirmed", "English only"], ["Unclear", "Marathi"]]);
  });

  it.each(["For now only Marathi.", "Actually, no Hindi please."])("a language still replaces a language: “%s”", (later) => {
    const quote = later.replace(/\.$/, "");
    const a = analyse(`Clinic website in Hindi and English. ${later}`, [c("S1", "in Hindi and English", "Hindi and English", "other"), c("S2", quote, "Language", "other", /no /.test(quote) ? "excluded" : "required")]);
    expect(a.items[0].status).toBe("Superseded");
  });

  it("ruling out one feature leaves the others; the same one, or “instead” right after it, is replaced", () => {
    const chat = c("S1", "a chat widget", "Chat widget", "other");
    const status = (text: string, later: Candidate) => analyse(text, [chat, later]).items[0].status;
    expect(status("Add a chat widget. Actually, no newsletter signup.", c("S2", "no newsletter signup", "Newsletter signup", "other", "excluded"))).toBe("Confirmed");
    expect(status("Add a chat widget. Actually, no chat please.", c("S2", "no chat please", "Chat", "other", "excluded"))).toBe("Superseded");
    expect(status("Add a chat widget. A WhatsApp button instead.", c("S2", "A WhatsApp button instead", "WhatsApp button", "other"))).toBe("Superseded");
  });

  it("the topic of a line", () => {
    const l = (label: string, quote = label) => ({ label, quote });
    expect(sameTopic(l("Appointment booking"), l("Patients should book appointments"))).toBe(true);
    expect(sameTopic(l("Bilingual site"), l("For now only English"))).toBe(true);
    expect(sameTopic(l("Appointment booking feature"), l("Chat feature"))).toBe(false);
  });
});

describe("“Both” after a question that opens with a greeting", () => {
  const CHAT = (question: string, answer: string) => `Client: Hi, I need a website for my dental clinic\nYou: ${question}\nClient: ${answer}`;

  it.each([
    ["Hello Dr. Rao, should patients pay online or at the clinic?", ["online", "at the clinic"]],
    ["Hi! Should patients pay online or at the clinic?", ["online", "at the clinic"]],
    ["Great, thanks. So do you want pickup or delivery?", ["pickup", "delivery"]],
    ["Asha ji, do you want pickup or delivery?", ["pickup", "delivery"]],
    ["Ok so pickup or delivery?", ["pickup", "delivery"]],
    ["For payment, cash or UPI?", ["cash", "UPI"]],
    ["Cash, UPI or cards?", ["Cash", "UPI", "cards"]],
  ])("the options of “%s”", (question, options) => expect(questionOptions(question)).toEqual(options));

  it("one Confirmed line with both options, no question back", async () => {
    const text = CHAT("Hello Dr. Rao, should patients pay online or at the clinic?", "Both");
    const both = splitRequest(text).sentences.at(-1)!.id;
    const model = async () => JSON.stringify({ candidates: [c(both, "Both", "Online payment", "payment"), c(both, "Both", "Payment at the clinic", "payment")], vagueTerms: [] });
    const a = await analyzeRequest(text, model, "scripted", NOW);
    expect(a.items.map((i) => [i.status, i.label])).toEqual([["Confirmed", "Online and at the clinic"]]);
    expect(a.questions.some((q) => q.decision === "payment" || /dr\.? rao/i.test(q.text))).toBe(false);
  });

  it.each(["dono", "Dono chalega", "Both"])("the quick check reads “%s” too", (answer) => {
    const a = quick(CHAT("Hello Dr. Rao, should patients pay online or at the clinic?", answer));
    expect(lines(a)).toContainEqual(["payment", "Unclear", "Online and at the clinic", answer]);
    expect(asks(a)).toContain("For payment, both online and at the clinic, right?");
    expect(hinglishQuestion("For payment, both online and at the clinic, right?")).toBe("Payment ke liye dono, online aur at the clinic, sahi hai?");
  });

  it("a question asked again leaves the greeting out", () => {
    expect(confirmQuestion("Hello Dr. Rao, do you want online booking?")).toBe("Just to confirm: do you want online booking?");
  });
});

describe("the date of one page is not the launch date", () => {
  const TEXT = "We need a website for our boutique. Go live by Gandhi Jayanti. Sale page Eid tak.";
  const base = analyse(TEXT, [
    c("S1", "We need a website for our boutique", "Boutique website", "project"),
    c("S2", "Go live by Gandhi Jayanti", "Launch date", "launch_date"),
    c("S3", "Sale page Eid tak", "Sale page", "launch_date"),
  ]);
  const EID = "You said “Sale page Eid tak”. Which exact date should we plan for?";

  it("the launch stays settled, and only the sale page's line is asked about", () => {
    expect(lines(base).map(([d, s, l]) => [d, s, l])).toEqual([["launch_date", "Confirmed", "Launch date"], ["other", "Unclear", "Sale page date"]]);
    const sale = base.items[1];
    expect(base.questions.filter((q) => /exact date/.test(q.text)).map((q) => [q.text, q.itemIds])).toEqual([[EID, [sale.id]]]);
    expect(base.questions.some((q) => q.decision === "launch_date")).toBe(false);
    expect(reasonLabels(sale.reasons)).toContain("The date for the sale page, not the launch date");
  });

  it.each(["D:launch_date", "its own question"])("“Sale page 20 March 2027 tak”, matched to %s, never replaces it", async (target) => {
    const questions = matchContext(base, () => undefined);
    const questionId = target === "D:launch_date" ? target : base.questions.find((q) => q.text === EID)!.id;
    expect(questions.some((q) => q.id === questionId)).toBe(true);
    const reply = "Sale page 20 March 2027 tak";
    const match: MatchOutput["matches"][number] = { questionId, sentenceId: "R1", quote: reply, answer: "20 March 2027", label: "Launch date", modality: "required", status: "clear", contradicts: true, vagueTerms: [] };
    const result = await matchReply(reply, questions, async () => JSON.stringify({ matches: [match] }), "m", 1, NOW);
    const state = addMatchResult(EMPTY_REPLIES, base, reply, result);
    expect(state.proposals.map((p) => [p.decision, p.label, p.status, p.parsedDate, p.kind])).toEqual([["other", "Sale page date", "Clear", "2027-03-20", undefined]]);
    const after = withReplies(base, applyReplyAction(state, base, { type: "accept", id: state.proposals[0].id }));
    expect(after.items.filter((i) => i.status === "Confirmed").map((i) => [i.decision, i.label, i.parsedDate])).toEqual([["launch_date", "Launch date", "2027-10-02"], ["other", "Sale page date", "2027-03-20"]]);
    expect(after.items.find((i) => i.quote === "Sale page Eid tak")!.status).toBe("Superseded");
    expect(after.questions.filter((q) => !q.answeredIn && /exact date/.test(q.text))).toEqual([]);
  });

  it("accepting it leaves an open line on another topic open", async () => {
    const a = analyse(`${TEXT} Maybe a chat widget.`, [c("S2", "Go live by Gandhi Jayanti", "Launch date", "launch_date"), c("S3", "Sale page Eid tak", "Sale page", "launch_date"), c("S4", "Maybe a chat widget", "Chat widget", "other", "tentative")]);
    const reply = "Sale page 20 March 2027 tak";
    const match: MatchOutput["matches"][number] = { questionId: "NEW", sentenceId: "R1", quote: reply, answer: reply, label: "Sale page", modality: "required", status: "clear", contradicts: false, vagueTerms: [] };
    const questions = matchContext(a, () => undefined);
    match.questionId = questions.find((q) => q.isNew)!.id;
    const state = addMatchResult(EMPTY_REPLIES, a, reply, await matchReply(reply, questions, async () => JSON.stringify({ matches: [match] }), "m", 1, NOW));
    const after = withReplies(a, applyReplyAction(state, a, { type: "accept", id: state.proposals[0].id }));
    expect(after.items.find((i) => i.label === "Chat widget")!.status).toBe("Unclear");
    expect(after.questions.filter((q) => q.decision === "other" && !q.answeredIn).map((q) => q.text)).toEqual(["Should chat widget be part of this project, or later?"]);
  });

  it.each(["Sale page Eid tak", "Sale page by 20 March"])("“%s”, filed by the AI as a page only, keeps its date", (words) => {
    const a = analyse(`Go live by Gandhi Jayanti. ${words}.`, [c("S1", "Go live by Gandhi Jayanti", "Launch date", "launch_date"), c("S2", "Sale page", "Sale page", "pages")]);
    expect(lines(a).map(([d, , l, q]) => [d, l, q])).toEqual([["launch_date", "Launch date", "Go live by Gandhi Jayanti"], ["pages", "Sale page", "Sale page"], ["other", "Sale page date", words]]);
    expect(asks(a).includes(EID)).toBe(words.includes("Eid"));
    expect(a.items[0].status).toBe("Confirmed");
  });

  it.each<Candidate["decision"]>(["pages", "other", "launch_date"])("the whole line filed as %s: the date is still its own, asked once", (decision) => {
    const a = analyse("Go live by Gandhi Jayanti. Sale page Eid tak.", [c("S1", "Go live by Gandhi Jayanti", "Launch date", "launch_date"), c("S2", "Sale page Eid tak", "Sale page", decision)]);
    expect(a.items.filter((i) => i.decision === "other").map((i) => [i.status, i.label, i.quote])).toEqual([["Unclear", "Sale page date", "Sale page Eid tak"]]);
    expect(a.items.filter((i) => i.decision === "launch_date").map((i) => [i.status, i.quote])).toEqual([["Confirmed", "Go live by Gandhi Jayanti"]]);
    expect(asks(a).filter((t) => t === EID)).toHaveLength(1);
  });

  it("which words name a part", () => {
    expect(["Sale page Eid tak", "blog section by 5 March"].map(datedPart)).toEqual(["Sale page", "Blog section"]);
    for (const whole of ["Go live by Eid", "Home page by 5 March", "the page by Eid", "website with a sale page by Eid"]) expect(datedPart(whole)).toBeNull();
  });
});

describe("smaller misreadings", () => {
  it("a day just past says which year it means; one coming up stays short", () => {
    const reasons = (quote: string) => reasonLabels(analyse(`Shop website. ${quote}.`, [c("S2", quote, "Launch date", "launch_date")]).items[0].reasons);
    expect(reasons("Launch before Christmas")).toContain("Christmas = 25 December 2027");
    expect(reasons("Launch by Republic Day")).toContain("Republic Day = 26 January");
  });

  it.each([
    [[c("S2", "Gallery instead of Blog", "Blog", "blog", "excluded")]],
    [[c("S2", "Gallery", "Gallery", "pages"), c("S2", "Blog", "Blog", "blog", "excluded")]],
    [[]],
  ])("“Gallery instead of Blog”: the gallery in, the blog out", (candidates) => {
    const a = analyse("Salon website. Gallery instead of Blog.", candidates);
    expect(lines(a)).toEqual([["pages", "Confirmed", "Gallery", "Gallery"], ["blog", "OutOfScope", "Blog", "Blog"]]);
  });

  it("a swapped page leaves the other pages; “cash instead of UPI” stays one payment answer", () => {
    const a = analyse("Pages: Home, Menu and Services. Actually, a gallery instead of services.", [c("S1", "Home, Menu and Services", "Home, Menu, Services", "pages"), c("S2", "a gallery instead of services", "Gallery", "pages")]);
    expect(a.items.find((i) => i.quote === "Home, Menu and Services")!.status).not.toBe("Superseded");
    const cash = analyse("Shop website. Cash instead of UPI.", [c("S2", "Cash instead of UPI", "Cash", "payment")]);
    expect(lines(cash)).toEqual([["payment", "Confirmed", "Cash", "Cash instead of UPI"]]);
  });

  it("“Let's start with Home and Shop” is a list of pages; “Let's start with COD” isn't", () => {
    expect(lines(analyse("Boutique website. Let's start with Home and Shop.", []))).toEqual([["pages", "Confirmed", "Home, Shop", "Home and Shop"]]);
    expect(lines(quick("Boutique website chahiye. Let's start with Home and Shop."))).toContainEqual(["pages", "Unclear", "Home, Shop", "Home and Shop"]);
    expect(analyse("Boutique website. Let's start with COD.", []).items).toEqual([]);
  });

  it("the quick check keeps the site's language", () => {
    expect(lines(quick("Salon website chahiye. Abhi ke liye English only, Hindi later."))).toEqual([["other", "Unclear", "English", "Abhi ke liye English only"], ["other", "Unclear", "Hindi", "Hindi later"]]);
    expect(lines(quick("Salon website chahiye. Hindi nahi chahiye."))).toEqual([["other", "OutOfScope", "Hindi", "Hindi nahi chahiye"]]);
    expect(lines(quick("Clinic website in Hindi and English."))).toContainEqual(["other", "Unclear", "Hindi and English", "Hindi and English"]);
    expect(lines(quick("Salon website chahiye. Home, Gallery, Contact pages."))).toEqual([["pages", "Unclear", "Pages", "Home, Gallery, Contact pages"]]);
    expect(siteLanguages("I teach English classes in the evening")).toEqual([]);
  });

  it("“Hindi nahi chahiye” in a reply is named Hindi, not “language”", async () => {
    const a = analyse("Salon website.", [c("S1", "Salon website", "Salon website", "project")]);
    const questions = matchContext(a, () => undefined);
    const match: MatchOutput["matches"][number] = { questionId: questions.find((q) => q.isNew)!.id, sentenceId: "R1", quote: "Hindi nahi chahiye", answer: "No Hindi", label: "language", modality: "excluded", status: "clear", contradicts: false, vagueTerms: [] };
    const state = addMatchResult(EMPTY_REPLIES, a, "Hindi nahi chahiye", await matchReply("Hindi nahi chahiye", questions, async () => JSON.stringify({ matches: [match] }), "m", 1, NOW));
    expect(state.proposals.map((p) => p.label)).toEqual(["Hindi"]);
  });

  it("a corrected line that is still open is not echoed back as “Just to confirm: 4 pages?”", () => {
    const a = analyse("Shop website with 6 pages. Actually, maybe 4 pages.", [c("S1", "6 pages", "6 pages", "pages"), c("S2", "maybe 4 pages", "4 pages", "pages", "tentative")]);
    expect(asks(a).filter((t) => /just to confirm/i.test(t))).toEqual([]);
  });
});

describe("how to reach the client is not a requirement", () => {
  it.each(["mail rao.clinic@gmail.com", "Call me on +91 98765 43210", "WhatsApp karo 9876543210 par", "My number is 98765 43210 and email riya@example.com", "rao.clinic@gmail.com", "Mail riya@example.com, thanks"])("“%s”: no item, listed as contact details", (words) => {
    const text = `Clinic website. ${words}.`;
    const a = analyse(text, [c("S1", "Clinic website", "Clinic website", "project"), c("S2", words, "Contact by email", "other")]);
    expect(a.items).toEqual([]);
    expect(a.notUsed.map((n) => n.note)).toEqual(["How to reach the client; it is not a requirement for the site"]);
    // As the server sees it, with the contact already hidden.
    expect(onlyContactDetails(contactMask(words).hide(words))).toBe(true);
  });

  it("asking for something with a number in it still counts", () => {
    for (const words of ["Show our number 98765 43210 on every page", "Orders on WhatsApp 98765 43210", "a contact form that mails riya@example.com", "Email newsletter signup", "Phone orders only"]) expect(onlyContactDetails(words)).toBe(false);
  });

  it("nor in a reply", async () => {
    const a = analyse("Clinic website.", []);
    const reply = "Mail rao.clinic@gmail.com";
    const questions = matchContext(a, () => undefined);
    const match: MatchOutput["matches"][number] = { questionId: questions.find((q) => q.isNew)!.id, sentenceId: "R1", quote: reply, answer: reply, label: "Contact by email", modality: "required", status: "clear", contradicts: false, vagueTerms: [] };
    expect((await matchReply(reply, questions, async () => JSON.stringify({ matches: [match] }), "m", 1, NOW)).proposals).toEqual([]);
  });
});

describe("a number of pages, and the first pages named", () => {
  it("“4 pages” stays when “Let's start with Home and Shop” names two of them", () => {
    const a = analyse("Boutique website with 4 pages. Let's start with Home and Shop.", [c("S1", "4 pages", "4 pages", "pages"), c("S2", "Home and Shop", "Home and Shop", "pages")]);
    expect(lines(a)).toEqual([["pages", "Confirmed", "4 pages", "4 pages"], ["pages", "Confirmed", "Home and Shop", "Home and Shop"]]);
    expect(a.notes!.map((n) => n.text)).toEqual(["4 pages asked for, 2 named so far: Home and Shop"]);
  });

  it("no note when they agree; a new count still replaces the old one", () => {
    expect(analyse("2 pages. Home and Shop.", [c("S1", "2 pages", "2 pages", "pages"), c("S2", "Home and Shop", "Home and Shop", "pages")]).notes ?? []).toEqual([]);
    expect(analyse("Site with 6 pages. For now 4 pages.", [c("S1", "6 pages", "6 pages", "pages"), c("S2", "For now 4 pages", "4 pages", "pages")]).items[0].status).toBe("Superseded");
    expect(["4 pages", "a four page site", "paanch pages", "4-5 pages", "4 pages: Home, Shop"].map(pageCount)).toEqual([4, 4, 5, null, null]);
  });
});

it("a reply about something put off starts from “Later”", () => {
  const a = analyse("Clinic website. English only for now, Hindi later. Maybe a chat widget.", [c("S2", "English only", "English", "other"), c("S2", "Hindi later", "Hindi", "other", "tentative"), c("S3", "Maybe a chat widget", "Chat widget", "other", "tentative")]);
  const from = (label: string, quote: string) => openStateBefore({ decision: "other", label, quote }, a.items);
  expect([from("Hindi", "Hindi nahi chahiye"), from("Chat widget", "No chat widget"), from("Newsletter", "A newsletter")]).toEqual(["Later", "To be confirmed", "To be confirmed"]);
});

describe("nothing disappears without a word", () => {
  it("a paste that is too long is cut at a word; one that fits is left to the browser", () => {
    expect(cutPaste("", 0, 0, "short", 10)).toBeNull();
    expect(cutPaste("", 0, 0, "twelve words here", 10)).toEqual({ text: "twelve", caret: 6 });
    expect(cutPaste("ab  yz", 3, 3, "one two three", 14)).toEqual({ text: "ab one two  yz", caret: 11 });
    expect(cutPaste("", 0, 0, "x".repeat(20), 10)!.text).toHaveLength(10);
  });

  it("a deleted message comes back where it was, once", () => {
    const list: ConversationMessage[] = ["a", "b", "c"].map((text, order) => ({ id: `T${order}`, source: `T${order}`, kind: "text", speaker: "client", text, order }));
    const without = editConversation(list, { type: "delete", id: "T1" });
    const back = editConversation(without, { type: "restore", id: "T1", message: list[1] });
    expect(back).toEqual(list);
    expect(editConversation(back, { type: "restore", id: "T1", message: list[1] })).toEqual(list);
  });
});
