import { describe, expect, it, vi } from "vitest";
import { analyzeText, askAi, matchText } from "./api-client";
import { contactMask } from "./contact-mask";
import { analyzeRequest } from "./analyze";
import { detectChat } from "./speakers";

/** Phone numbers and emails never leave the browser in analysed text. The numbers here are made up. */

const hidden = (text: string) => contactMask(text).hide(text);

describe("what is hidden", () => {
  it.each(["9812345670", "98123 45670", "+91 98123 45670", "+91-9812345670", "09812345670", "022 2345 6789", "(555) 123-4567", "+44 20 7946 0958"])("the phone number %s", (number) => {
    const text = `Call me on ${number}, please.`;
    expect(hidden(text)).toMatch(/^Call me on PhoneAx*, please\.$/);
    expect(hidden(text)).toHaveLength(text.length);
  });

  it.each(["riya.shah@example.com", "orders+web@sweet-crumbs.co.in", "riyashah@okaxis"])("the address %s, with its full stop kept", (address) => {
    const text = `Write to ${address}.`;
    expect(hidden(text)).toMatch(/^Write to MailAx*\.$/);
    expect(hidden(text)).toHaveLength(text.length);
  });

  it.each(["Budget is 80000 to 90000", "Budget 80000-90000", "Around ₹1,50,000", "Launch on 26/01/2027 at 10:30", "Deliver to 411001 and 411014", "5 pages, 200 cakes a day", "@sweetcrumbs on Instagram"])("not a contact, left readable: %s", (text) => {
    expect(hidden(text)).toBe(text);
  });
});

describe("there and back", () => {
  it("the same number is the same stand-in everywhere, and every original comes back", () => {
    const body = { text: "Orders on 9812345670 or riya@example.com", questions: [{ quote: "9812345670" }], n: 3, none: null };
    const mask = contactMask(body);
    const sent = mask.hide(body);
    expect(JSON.stringify(sent)).not.toMatch(/9812345670|riya@/);
    expect(sent.text).toContain(sent.questions[0].quote);
    expect(mask.restore(sent)).toEqual(body);
  });

  it("a label that dropped the padding still gets the real number", () => {
    const text = "Orders on 9812345670";
    const mask = contactMask(text);
    mask.hide(text);
    expect(mask.restore({ label: "Orders on PhoneA" })).toEqual({ label: "Orders on 9812345670" });
  });

  it("a word already in the message is never used as a stand-in", () => {
    const text = "PhoneA is our app. Call 9812345670";
    const mask = contactMask(text);
    expect(mask.hide(text)).toContain("PhoneBxxxx");
    expect(mask.restore(mask.hide(text))).toBe(text);
  });

  it("forty different numbers stay forty different numbers", () => {
    const text = Array.from({ length: 40 }, (_, i) => `98123456${String(i).padStart(2, "0")}`).join("\n");
    const mask = contactMask(text);
    expect(new Set(mask.hide(text).split("\n")).size).toBe(40);
    expect(mask.restore(mask.hide(text))).toBe(text);
  });

  it("a WhatsApp chat whose sender shows as a number is still read as a chat", () => {
    const text = "[21/12/2026, 10:30 am] +91 98123 45670: We need a website\n[21/12/2026, 10:31 am] Asha: Sure, by when?\n[21/12/2026, 10:32 am] +91 98123 45670: By 20 January\n[21/12/2026, 10:33 am] Asha: Noted";
    expect(detectChat(text)).not.toBeNull();
    expect(detectChat(hidden(text))?.names).toEqual([expect.stringMatching(/^PhoneAx+$/), "Asha"]);
  });
});

describe("what leaves the browser", () => {
  const bodies: string[] = [];
  const answering = (answer: (body: string) => Promise<unknown> | unknown) =>
    vi.fn<typeof fetch>(async (_url, init) => {
      bodies.push(String(init?.body));
      return Response.json(await answer(String(init?.body)));
    });

  it("Analyze: the server sees stand-ins; the brief quotes the client's real words, at the right place", async () => {
    const text = "We need a website for our salon. Bookings should come to 98123 45670 on WhatsApp.";
    const fetcher = answering(async (body) => {
      const sent = (JSON.parse(body) as { text: string }).text;
      const quote = sent.slice(sent.indexOf("Bookings"), -1);
      return analyzeRequest(sent, async () => JSON.stringify({ candidates: [{ label: "Bookings on WhatsApp", decision: "order_handling", modality: "required", sentenceId: "S2", quote }], vagueTerms: [] }), "m");
    });
    const brief = await analyzeText(text, fetcher);
    expect(bodies.at(-1)).not.toContain("45670");
    const item = brief.items.find((i) => i.quote.startsWith("Bookings"))!;
    expect(item.quote).toBe("Bookings should come to 98123 45670 on WhatsApp");
    expect(text.slice(item.offsets!.start, item.offsets!.end)).toBe(item.quote);
    expect(JSON.stringify(brief)).not.toContain("PhoneA");
  });

  it("the picked chat name, a client reply and a question to the brief are hidden the same way", async () => {
    const echo = answering((body) => ({ said: body }));
    await analyzeText("+91 98123 45670: hi\nAsha: hello", echo, "+91 98123 45670");
    await matchText("Send it to riya@example.com", [], 1, echo);
    await askAi({ question: "Whose number is 9812345670?", lines: [{ id: "S1", text: "Call Riya on 9812345670" }], facts: [], open: [] }, echo);
    expect(bodies.slice(-3).join("\n")).not.toMatch(/45670|riya@/);
  });
});
