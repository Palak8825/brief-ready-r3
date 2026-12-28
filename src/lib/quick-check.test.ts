import { describe, expect, it } from "vitest";
import { analyzeRequest } from "./analyze";
import { hinglishQuestion } from "./hinglish";
import { quickCheck } from "./quick-check";
import { questionOptions } from "./speakers";

/** The quick check on salon and clinic messages: what the client asked for is never lost while the AI is down. Nothing is Confirmed. */

const NOW = new Date("2026-12-28T05:00:00Z");
const read = (text: string) => quickCheck(text, NOW)!;
const line = (text: string) => read(text).items.map((i) => [i.decision, i.status, i.label, i.quote]);
const asks = (text: string) => read(text).questions.map((q) => q.text);

const SALON = "Hi, I need a website for my salon. Customers should book appointments online. For now only cash, UPI later. Launch before Christmas.";
const CLINIC = "Client: Hi, I need a website for my dental clinic with appointment booking\nYou: Should patients pay online or at the clinic?\nClient: Both\nYou: When should it go live?\nClient: Before Christmas";

describe("a booking the client asked for", () => {
  it.each([
    [SALON, "Appointment booking", "Customers should book appointments online"],
    [CLINIC, "Appointment booking", "appointment booking"],
    ["Clinic website chahiye. Patients appointment book kar sakein.", "Appointment booking", "Patients appointment book kar sakein"],
    ["Salon website chahiye. Online booking chahiye.", "Online booking", "Online booking chahiye"],
    ["Restaurant site, guests should reserve a table.", "Table booking", "guests should reserve a table"],
    ["I need an android app where gym members can book classes.", "Online booking", "book classes"],
  ])("is an item of its own, never online ordering: %s", (text, label, quote) => {
    expect(line(text)).toContainEqual(["other", "Unclear", label, quote]);
    expect(line(text).some(([decision]) => decision === "online_ordering")).toBe(false);
  });

  it("ruled out stays ruled out, also when it comes later", () => {
    expect(line("Bakery website. No online booking please.")).toEqual([["other", "OutOfScope", "Online booking", "No online booking please"]]);
    expect(line("Salon website with online booking. Actually online booking nahi chahiye.").map(([, status]) => status)).toEqual(["Superseded", "OutOfScope"]);
  });

  it("the word “book” alone is not a booking", () => {
    expect(line("Website for my book shop. I read a book about design. Launch by 15 January.").map(([decision]) => decision)).toEqual(["launch_date"]);
  });
});

describe("“Both” in the quick check", () => {
  it("takes both options of your question, and is checked with the client", () => {
    expect(line(CLINIC)).toContainEqual(["payment", "Unclear", "Online and at the clinic", "Both"]);
    expect(asks(CLINIC)).toContain("Just to confirm: both options for payment, online and at the clinic?");
    expect(line("Client: need salon website\nYou: Cash or UPI?\nClient: dono")).toContainEqual(["payment", "Unclear", "Cash and UPI", "dono"]);
  });

  it("the same with the AI on, also when it files “Both” once per option", async () => {
    const both = (label: string) => ({ label, decision: "payment", modality: "required", sentenceId: "S3", quote: "Both" });
    const model = async () => JSON.stringify({ candidates: [both("Online payment"), both("Payment at clinic")], vagueTerms: [] });
    const { items, questions } = await analyzeRequest(CLINIC, model, "scripted", NOW);
    expect(items.filter((i) => i.decision === "payment").map((i) => [i.status, i.label, i.quote])).toEqual([["Confirmed", "Online and at the clinic", "Both"]]);
    expect(questions.some((q) => q.decision === "payment")).toBe(false);
  });

  it("“Yes” is asked again, and an answer to anything else adds nothing", () => {
    const text = "Client: need salon website\nYou: Do you want online booking?\nClient: Yes\nYou: Shall we talk tomorrow?\nClient: ok";
    expect(line(text)).toEqual([["other", "Unclear", "Online booking", "Yes"]]);
    expect(asks(text)).toContain("Just to confirm: do you want online booking?");
  });

  it("the options of a “pay … or …?” question", () => {
    expect(questionOptions("Should patients pay online or at the clinic?")).toEqual(["online", "at the clinic"]);
    expect(questionOptions("Should customers pay by cash or UPI?")).toEqual(["cash", "UPI"]);
  });
});

describe("what the client already said is checked, not asked for again", () => {
  it("a named day: with its next date and year; a moving festival is still asked", () => {
    expect(asks(SALON)).toContain("You said “Launch before Christmas”. Should we plan for 25 December 2027?");
    expect(asks("Clinic website. Launch by Eid.")).toContain("You said “by Eid”. Which exact date should we plan for?");
    expect(asks("Clinic website with appointment booking.")).toContain("When do you need the site to go live?");
  });

  it("how to pay, with “UPI later” left for later", () => {
    expect(line(SALON).filter(([d]) => d === "payment").map(([, , , quote]) => quote)).toEqual(["For now only cash", "UPI later"]);
    expect(asks(SALON)).toContain("You said “For now only cash”. Is that how customers should pay?");
  });

  it("each has a Hinglish version", () => {
    for (const q of [...asks(SALON), ...asks(CLINIC)]) expect(hinglishQuestion(q), q).toBeTruthy();
    expect(hinglishQuestion("You said “Launch before Christmas”. Should we plan for 25 December 2027?")).toBe("Aapne kaha tha “Launch before Christmas”. 25 December 2027 tak ka plan karein?");
  });

  it("nothing is ever Confirmed", () => {
    for (const text of [SALON, CLINIC]) expect(read(text).items.some((i) => i.status === "Confirmed")).toBe(false);
  });
});
