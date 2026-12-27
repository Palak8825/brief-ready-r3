import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { commonHeading, SuggestionsScreen } from "@/components/SuggestionsScreen";
import { analyzeRequest } from "./analyze";
import { buildBrief } from "./brief";
import { applyEdit, buildBriefDoc, EMPTY_EDITS, type BriefEdits, type EditAction } from "./brief-doc";
import { briefMarkdown, buildBriefDocument } from "./brief-document";
import { withDecided } from "./decide";
import { designDirectionsFor } from "./design-directions";
import { CAFE_LOGO_REQUEST } from "./judge-demo";
import { detectBusiness, detectionReason, detectProjectType, typeOf } from "./project-type";
import { EMPTY_REPLIES } from "./reply";
import type { Candidate, ModelOutput } from "./schema";
import { splitSentences } from "./sentences";
import { splitRequest } from "./speakers";
import { allSuggestions, openSuggestions, withProjectType, withSuggestions } from "./suggestions";
import type { AnalyzeResponse } from "./types";

/** Project checklists: what is being made picks the checklist, and a suggestion is never the client's words. AI answers here are scripted. */

const NOW = new Date(2026, 11, 28, 12);
const GYM_APP = "Need an Android app for my gym members to book slots.";
const say = (sentenceId: string, quote: string, label: string, decision: Candidate["decision"], modality: Candidate["modality"] = "required"): Candidate => ({ sentenceId, quote, label, decision, modality });

function analysis(text: string, candidates: Candidate[], more: Partial<ModelOutput> = {}): AnalyzeResponse {
  const { sentences } = splitRequest(text);
  return { sentences, ...buildBrief(text, sentences, { candidates, vagueTerms: [], ...more }, NOW), meta: { model: "m", ms: 1, reviewMs: null, reviewStatus: "disabled" } };
}
const edit = (a: AnalyzeResponse, ...actions: EditAction[]) => actions.reduce<BriefEdits>((e, x) => applyEdit(e, buildBriefDoc(a, e), x), EMPTY_EDITS);
const asked = (a: AnalyzeResponse) => a.questions.map((q) => q.decision);
const state = (a: AnalyzeResponse, decision: string) => a.checklist.find((r) => r.decision === decision)?.state;

const bakery = () => analysis("We need a website for our bakery.", [say("S1", "a website for our bakery", "Bakery website", "project")]);
const logo = () => analysis(CAFE_LOGO_REQUEST, [say("S2", "I need a logo for my new café", "Logo", "project"), say("S5", "It will go on the signboard", "Signboard", "logo_usage"), say("S6", "I need it before 15 January", "Before 15 January", "launch_date")]);
const gym = () => analysis(GYM_APP, [say("S1", "Android app", "Android app", "platforms")]);

describe("what is being made", () => {
  const read = (text: string, claim?: ModelOutput["projectType"]) => detectProjectType({ projectType: claim }, splitSentences(text));

  it("the AI's answer counts only with a quote that is really there", () => {
    expect(read("We want something for our members.", { type: "mobile_app", sentenceId: "S1", quote: "something for our members" })).toEqual({ type: "mobile_app", source: "quote", quote: "something for our members", sentenceId: "S1" });
    // A made-up quote is ignored: the keyword rules decide, here "website".
    expect(read("We need a website.", { type: "logo", sentenceId: "S1", quote: "a logo" })).toMatchObject({ type: "website", source: "keywords" });
    expect(read("We need a website.", { type: "logo", sentenceId: "S7", quote: "a website" })).toMatchObject({ type: "website", source: "keywords" });
  });

  it.each([
    [GYM_APP, "mobile_app"],
    [CAFE_LOGO_REQUEST, "logo"],
    ["We need a website, and maybe an app later.", "website"],
    ["Orders come on WhatsApp. We need a website.", "website"],
    ["A web app for our staff", "website"],
  ])("by keywords: “%s” → %s", (text, type) => expect(read(text).type).toBe(type));

  it("nothing said: the website checklist, and it says that this is the default", () => {
    const d = read("Hi, can you help us?");
    expect(d).toEqual({ type: "website", source: "default" });
    expect(detectionReason(d)).toBe("No project type stated: website checklist");
  });

  it("your own lines in a chat are never evidence", () => {
    const { sentences } = splitRequest("Client: We need something for our salon\nYou: A logo or an app?\nClient: Not sure yet");
    expect(detectProjectType({ projectType: { type: "logo", sentenceId: "S2", quote: "A logo" } }, sentences)).toEqual({ type: "website", source: "default" });
  });

  it("the business: bakery, salon or clinic, for websites only", () => {
    const of = (text: string, type: "website" | "logo" = "website") => detectBusiness({}, splitSentences(text), type)?.type ?? null;
    expect([of("A site for our bakery"), of("Website for my beauty parlour"), of("Website for Dr Rao's dental clinic"), of("Website for our garage")]).toEqual(["bakery", "salon", "clinic", null]);
    expect(of("A logo for our bakery", "logo")).toBeNull();
  });

  it("the AI is asked the project type beside extraction; if that call fails, the keywords decide and the analysis still works", async () => {
    const extraction = JSON.stringify({ candidates: [say("S1", "Android app", "Android app", "platforms")], vagueTerms: [] });
    const run = (classify: () => Promise<string>) => analyzeRequest(GYM_APP, async () => extraction, "m", NOW, null, null, null, { typeCall: async () => extraction, classify });
    for (const classify of [async () => Promise.reject(new Error("busy")), async () => "not json"]) {
      const r = await run(classify);
      expect(r.projectType).toMatchObject({ type: "mobile_app", source: "keywords" });
      expect(state(r, "platforms")).toBe("Settled");
    }
  });
});

describe("each project has its own checklist", () => {
  it("a logo: formats, rights and rounds; nothing about pages, payment or hosting", () => {
    const a = logo();
    expect(typeOf(a)).toBe("logo");
    expect(asked(a)).toEqual(expect.arrayContaining(["file_formats", "usage_rights", "revision_rounds"]));
    for (const d of ["pages", "payment", "domain_hosting", "content_owner"]) expect(a.checklist.map((r) => r.decision)).not.toContain(d);
    expect([state(a, "logo_usage"), state(a, "launch_date")]).toEqual(["Settled", "Settled"]);
  });

  it("the gym app: Android is settled, and it asks about sign-up, screens and notifications", () => {
    const a = gym();
    expect(typeOf(a)).toBe("mobile_app");
    expect(state(a, "platforms")).toBe("Settled");
    expect(asked(a)).toEqual(expect.arrayContaining(["user_accounts", "core_screens", "notifications"]));
    expect(asked(a)).not.toContain("platforms");
    for (const d of ["pages", "domain_hosting", "file_formats"]) expect(a.checklist.map((r) => r.decision)).not.toContain(d);
  });

  it("the bakery website and the café logo share almost no questions", () => {
    const both = asked(bakery()).filter((d) => asked(logo()).includes(d));
    expect(both.sort()).toEqual(["approval", "budget", "done_criteria", "visual_style"]);
  });

  it("every checklist asks for a budget and who approves", () => {
    for (const a of [bakery(), logo(), gym()]) {
      expect(state(a, "budget")).toBe("Missing");
      expect(state(a, "approval")).toBe("Missing");
    }
    const said = analysis("We need a website. Our budget is 40,000. My wife gives final approval.", [say("S2", "Our budget is 40,000", "Budget 40,000", "payment"), say("S3", "My wife gives final approval", "Wife approves", "other")]);
    expect([state(said, "budget"), state(said, "approval")]).toEqual(["Settled", "Settled"]);
    // "If the budget allows" is a condition, not a budget.
    expect(state(analysis("We need a website. Add a blog if budget allows.", [say("S2", "Add a blog if budget allows", "Blog", "blog", "conditional")]), "budget")).toBe("Missing");
  });
});

describe("changing the checklist", () => {
  it("the client's items stay exactly as they were; checklist and questions change", () => {
    const a = bakery();
    const b = withProjectType(a, "logo");
    expect(b.items).toBe(a.items);
    expect(b.sentences).toBe(a.sentences);
    expect(b.projectType).toMatchObject({ type: "logo", source: "you", detected: { type: "website" } });
    expect(detectionReason(b.projectType)).toBe("Chosen by you");
    expect(asked(b)).toContain("file_formats");
    expect(asked(b)).not.toContain("pages");
  });

  it("switching back restores what was detected, quote included", () => {
    const a = gym();
    const back = withProjectType(withProjectType(a, "website"), "mobile_app");
    expect(back.projectType).toEqual(a.projectType);
    expect(back.checklist).toEqual(a.checklist);
    expect(asked(back)).toEqual(asked(a));
  });
});

describe("suggestions are never the client's words", () => {
  it("they change nothing until used: no item, no score, no word in the brief", () => {
    const a = bakery();
    expect(a.suggestions?.length).toBeGreaterThan(3);
    expect(withSuggestions(a, EMPTY_EDITS)).toBe(a);
    const md = briefMarkdown(a, buildBriefDoc(a, EMPTY_EDITS));
    for (const s of allSuggestions(a)) {
      expect(a.items.some((i) => i.label === s.label || i.quote === s.value)).toBe(false);
      expect(md).not.toContain(s.value);
    }
  });

  it("used: one more decision, settled by you, under Your additions; the client's items don't move", () => {
    const a = bakery();
    const edits = edit(a, { type: "useSuggestion", id: "bakery:cutoff" });
    const b = withSuggestions(a, edits);
    expect(b.items).toBe(a.items);
    expect(b.resolution).toEqual({ num: a.resolution.num + 1, den: a.resolution.den + 1 });
    const md = briefMarkdown(b, buildBriefDoc(b, edits), { edits });
    const at = md.indexOf("## Your additions · not from the client");
    expect(md.slice(0, at)).not.toContain("Orders close 24 hours before pickup");
    expect(md.slice(at)).toMatch(/Orders close 24 hours before pickup.*(?:Added|Settled|Set) by you/);
    expect(openSuggestions(a, edits).map((s) => s.id)).not.toContain("bakery:cutoff");
    // Undo offers it again.
    const undone = applyEdit(edits, buildBriefDoc(b, edits), { type: "resetSuggestion", id: "bakery:cutoff" });
    expect(openSuggestions(a, undone).map((s) => s.id)).toContain("bakery:cutoff");
  });

  it("the tab says whose ideas they are, and names the word a design direction came from", () => {
    const a = bakery();
    const text = renderToStaticMarkup(createElement(SuggestionsScreen, { result: a, edits: EMPTY_EDITS, dispatch: () => {} })).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect(text).toContain("Ideas from BriefReady to propose to your client, not from the client.");
    expect(text).toContain("The client mentioned “bakery”");
    expect([commonHeading(a), commonHeading(logo()), commonHeading(gym())]).toEqual(["Commonly missed for a bakery website", "Commonly missed in logo jobs", "Commonly missed in app projects"]);
  });

  it("a bakery and a café logo get a warm look, a gym app a bold one, an unnamed business a neutral one", () => {
    const first = (a: AnalyzeResponse) => designDirectionsFor(a.sentences, typeOf(a))[0].profile;
    expect([first(bakery()), first(logo()), first(gym()), first(analysis("We need a website.", []))]).toEqual(["warm", "warm", "bold", "simple"]);
  });
});

describe("the client leaves it to you", () => {
  const chat = "Client: We need a website for our bakery\nYou: Which pages do you want?\nClient: u decide";
  const open = () => {
    const a = analysis(chat, []);
    return { a, item: a.items.find((i) => i.decision === "pages")! };
  };

  it("“u decide” is Unclear, never Confirmed, even when the AI says it is an answer", () => {
    expect(open().item).toMatchObject({ status: "Unclear", quote: "u decide" });
    const pushed = analysis(chat, [say("S3", "u decide", "Pages", "pages")]);
    expect(pushed.items.filter((i) => i.status === "Confirmed")).toEqual([]);
  });

  it("your choice is saved as yours, beside the client's words, and can be taken back", () => {
    const { a, item } = open();
    const edits = edit(a, { type: "decideItem", id: item.id, text: "Home, Menu, Contact" });
    expect(edits.decided).toEqual({ [item.id]: "Home, Menu, Contact" });
    const b = withDecided(a, edits);
    expect(b.items.find((i) => i.id === item.id)).toMatchObject({ status: "Confirmed", decidedValue: "Home, Menu, Contact", quote: "u decide" });
    const document = buildBriefDocument({ title: "", date: NOW, analysis: b, doc: buildBriefDoc(b, edits), edits, replies: EMPTY_REPLIES });
    expect(document.decisions.find((r) => r.key === "pages")?.status).not.toBe("Settled");
    expect(document.additions.decisions.find((r) => r.key === "pages")).toMatchObject({ value: "Home, Menu, Contact", clientSaid: ["u decide"] });
    expect(withDecided(a, EMPTY_EDITS)).toBe(a);
  });

  it("a decision the client settled can't be decided over", () => {
    const a = gym();
    expect(withDecided(a, { decided: { [a.items[0].id]: "iPhone only" } })).toBe(a);
  });
});
