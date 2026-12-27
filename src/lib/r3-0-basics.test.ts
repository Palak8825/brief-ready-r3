import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QuickCheckNote } from "@/components/QuickCheckNote";
import { ReviewScreen } from "@/components/ReviewScreen";
import { analyzeRequest, toPublicError } from "./analyze";
import { analyzeText, ApiError, OFFLINE } from "./api-client";
import { buildBriefDoc, EMPTY_EDITS } from "./brief-doc";
import { briefMarkdown, decisionRows } from "./brief-document";
import { callWithRetry, GEMINI_TIMEOUT_MS, ModelCallError, REST_MS, resting, retryTiming, type ModelCall } from "./gemini";
import { quickCheck } from "./quick-check";
import { AI_BUSY } from "./rate-limit-message";

/** Round 3 basics: the fallback model, the quick check without AI, one busy message, and "To be confirmed". Scripted models: no network. */

const busy = () => new ModelCallError("upstream", 503);
const keyed = (key: string, run: (prompt: string) => Promise<string>) => Object.assign(vi.fn(run), { key }) as unknown as ModelCall & ReturnType<typeof vi.fn>;
let warned: string[] = [];

beforeEach(() => {
  resting.clear();
  warned = [];
  vi.spyOn(retryTiming, "sleep").mockResolvedValue();
  vi.spyOn(console, "warn").mockImplementation((...args) => void warned.push(args.join(" ")));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("a failing first model", () => {
  const failing = () => keyed("extraction · first", async () => Promise.reject(busy()));
  const working = () => keyed("extraction · second", async () => "ok");

  it("goes to the second model at once, and is then left alone for a minute", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const [first, second] = [failing(), working()];
    const changes: unknown[][] = [];
    const run = () => callWithRetry(first, "p", 55_000, (...a) => void changes.push(a), second);
    await run();
    expect(retryTiming.sleep).not.toHaveBeenCalled();
    await run(); // no second payment for the same failure
    expect([first.mock.calls.length, second.mock.calls.length]).toEqual([1, 2]);
    expect(changes).toEqual([[true], [true, true]]);
    vi.setSystemTime(Date.now() + REST_MS + 1);
    await run();
    expect(first).toHaveBeenCalledTimes(2);
  });

  it("while it rests, a failing second model still gets the first one tried", async () => {
    const first = working();
    const second = failing();
    resting.set(first.key!, Date.now() + REST_MS);
    await expect(callWithRetry(first, "p", 55_000, undefined, second)).resolves.toBe("ok");
  });

  it("the log names the call, the failure and the time, never the message", async () => {
    await callWithRetry(failing(), "The client's private words", 55_000, undefined, working());
    expect(warned).toHaveLength(1);
    expect(warned[0]).toMatch(/^model call failed: extraction · first · upstream 503 · \d+ ms$/);
  });

  it("a second model used from the start is named in the brief, and is not counted as a retry", async () => {
    const text = "We need a menu page.";
    const answer = JSON.stringify({ candidates: [{ label: "Menu page", decision: "pages", modality: "required", sentenceId: "S1", quote: "a menu page" }], vagueTerms: [] });
    const first = failing();
    resting.set(first.key!, Date.now() + REST_MS);
    const { meta } = await analyzeRequest(text, first, "first", new Date(), null, null, { model: "second", review: null, call: keyed("extraction · second", async () => answer) });
    expect(first).not.toHaveBeenCalled();
    expect(meta.model).toContain("second");
    expect(meta.retries).toBe(0);
  });

  it("without a second model, the same one is tried again after a pause", async () => {
    await expect(callWithRetry(failing(), "p", GEMINI_TIMEOUT_MS)).rejects.toBeInstanceOf(ModelCallError);
    expect(retryTiming.sleep).toHaveBeenCalledTimes(1);
    expect(resting.size).toBe(0);
  });
});

describe("the AI is busy", () => {
  it("out of quota (429) and overloaded (503) say the same thing", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(toPublicError(new ModelCallError("quota", 429))).toMatchObject({ status: 429, message: AI_BUSY });
    expect(toPublicError(busy())).toMatchObject({ status: 503, message: AI_BUSY });
  });

  const failure = async (answer: () => Promise<Response>) => (await analyzeText("We need a website for our salon.", vi.fn<typeof fetch>(answer)).catch((e) => e)) as ApiError;

  it("only an AI that can't be reached leads to the quick check; a mistake in the request or our own limit does not", async () => {
    expect(await failure(async () => Response.json({ error: AI_BUSY }, { status: 429 }))).toMatchObject({ message: AI_BUSY, aiDown: true });
    expect(await failure(async () => Response.json({ error: "x" }, { status: 502 }))).toMatchObject({ aiDown: true });
    expect(await failure(async () => Promise.reject(new TypeError("Failed to fetch")))).toMatchObject({ message: OFFLINE, aiDown: true });
    expect(await failure(async () => new Response("<html>Sign in</html>"))).toMatchObject({ aiDown: true });
    expect(await failure(async () => Response.json({ error: "Too long" }, { status: 400 }))).toMatchObject({ message: "Too long", aiDown: false });
    expect(await failure(async () => Response.json({ error: "rate_limited", retryAfterSec: 60 }, { status: 429 }))).toMatchObject({ aiDown: false });
  });
});

describe("the quick check: rules only", () => {
  const NOW = new Date(2026, 11, 28, 12);
  const REQUEST = "Hi, I need a website for my salon. Pages: home, services, gallery. Customers pay by UPI. Launch by 26 January. No blog. Something modern.";
  const quick = (text = REQUEST) => quickCheck(text, NOW);

  it("finds the usual decisions, in the client's exact words, and confirms none of them", () => {
    const r = quick()!;
    expect(r.meta.quick).toBe(true);
    expect(r.items.map((i) => i.decision)).toEqual(expect.arrayContaining(["pages", "payment", "launch_date", "visual_style", "blog"]));
    expect(r.project[0].quote).toBe("I need a website for my salon");
    expect(r.items.find((i) => i.decision === "pages")!.quote).toBe("Pages: home, services, gallery");
    expect(r.items.filter((i) => i.status === "Confirmed")).toEqual([]);
    for (const i of r.items) expect(REQUEST.slice(i.offsets!.start, i.offsets!.end)).toBe(i.quote);
    expect(r.items.find((i) => i.decision === "blog")!.status).toBe("OutOfScope");
    expect(r.items.find((i) => i.decision === "launch_date")!.parsedDate).toBe("2027-01-26");
    expect(r.questions.length).toBeGreaterThan(0);
  });

  it("Hinglish, and your own lines in a chat are never the client's words", () => {
    expect(quick("Bakery ke liye website chahiye. COD chahiye, jaldi.")!.items.map((i) => i.decision)).toEqual(expect.arrayContaining(["payment", "launch_date"]));
    const chat = quick("Client: We need a website\nYou: Do you want a blog?\nClient: We take cash")!;
    expect(chat.items.some((i) => i.decision === "blog")).toBe(false);
  });

  it("nothing recognised: no brief, so the plain error is shown", () => {
    expect(quick("Good morning, hope you are well")).toBeNull();
  });

  it("the screen says what it is, offers the full analysis, and shows no AI note or model time", () => {
    const result = quick()!;
    const html = renderToStaticMarkup(createElement(ReviewScreen, { result, doc: buildBriefDoc(result, EMPTY_EDITS), dispatch: () => {} }));
    expect(html).not.toContain("AI review didn’t run");
    expect(html).toContain("no AI.");
    const note = renderToStaticMarkup(createElement(QuickCheckNote, { busy: false, error: AI_BUSY, onRetry: () => {} }));
    for (const s of ["Quick check · AI unavailable, run again for the full analysis", "Run the full analysis", `Still not available: ${AI_BUSY}`]) expect(note).toContain(s);
  });

  it("a decision nobody mentioned reads “To be confirmed”, never a dash", () => {
    const a = quick()!;
    const missing = decisionRows(a, EMPTY_EDITS).filter((r) => r.value === null);
    expect(missing.length).toBeGreaterThan(0);
    const md = briefMarkdown(a, buildBriefDoc(a, EMPTY_EDITS), { title: "Salon", date: NOW });
    for (const r of missing) expect(md).toContain(`- ${r.name}: To be confirmed — Missing`);
    expect(md).not.toMatch(/: — /);
  });
});
