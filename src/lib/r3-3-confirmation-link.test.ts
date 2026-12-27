import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DELETE, GET, POST } from "@/app/api/confirm-reply/route";
import { POST as SEEN } from "@/app/api/confirm-reply/seen/route";
import { ClientWelcome, ItemCard, LinkClosed, ReplyPanel } from "@/components/ConfirmPage";
import { agreementRecord, EDITED_AFTER, linkStatus, stampReply } from "./agreement";
import { matchText } from "./api-client";
import { applyEdit, buildBriefDoc, EMPTY_EDITS, type BriefEdits } from "./brief-doc";
import { suggestTitle } from "./brief-title";
import { EXAMPLE_TITLE } from "./briefs";
import { confirmationDemo, DEMO_CHANGE } from "./judge-demo";
import { answersFrom, fetchLink, isNewReply, linksToCheck, MAX_REPLY_BYTES, replyTextOf, sendAnswers, stopSharing } from "./confirm-reply";
import { memoryStore, replyStore, upstashStore } from "./confirm-store";
import {
  agreementOf,
  buildLinkPayload,
  buildReplyText,
  confirmUrl,
  currentSnapshot,
  decodePayload,
  isAlreadyApplied,
  isConfirmationReply,
  isExpired,
  linkFragment,
  linkIdOf,
  makePayload,
  MAX_LINK_PAYLOAD,
  newLinkKey,
  parseConfirmationReply,
  readConfirmationReply,
  replaceEarlierReply,
  type ConfirmationState,
  type ConfirmItem,
  type Mark,
} from "./confirmation";
import { buildDecisionHistory } from "./decision-history";
import { EXAMPLE_REQUEST, SAMPLE_REPLY } from "./example";
import { precomputedAnalysis } from "./example-precomputed";
import { reminderFor, reminderMessage } from "./reminder";
import { addMatchResult, applyReplyAction, EMPTY_REPLIES, isRepeatedReply, matchContext, withReplies, type ReplyState } from "./reply";
import { appendReply, labelReply, linesFromScreenshots } from "./reply-media";
import { sha256Hex } from "./sha256";

/** The client confirmation link: the link, the reply, what the server keeps, and what an accepted change touches. */

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date(2026, 11, 28, 12);
const example = precomputedAnalysis(EXAMPLE_REQUEST)!;
const textOf = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();

function snapshot(replies: ReplyState = EMPTY_REPLIES, edits: BriefEdits = EMPTY_EDITS) {
  const analysis = withReplies(example, replies);
  return { analysis, ...currentSnapshot({ title: EXAMPLE_TITLE, analysis, doc: buildBriefDoc(analysis, edits), edits, replies }) };
}

const allCorrect = (items: readonly ConfirmItem[]): Record<string, Mark> => Object.fromEntries(items.filter((i) => i.status !== "Missing").map((i) => [i.id, { kind: "confirm" }]));

/** Reads a link reply into the brief, as the app does. */
function receive(text: string, sent: ReturnType<typeof snapshot>, state: ReplyState = EMPTY_REPLIES, confirmation?: ConfirmationState, edits: BriefEdits = EMPTY_EDITS) {
  const before = confirmation ?? { shares: [{ version: sent.version, sentAt: NOW.toISOString(), refs: sent.refs }], replies: [] };
  const parsed = parseConfirmationReply(text)!;
  const now = snapshot(state, edits);
  const replaced = replaceEarlierReply(parsed, state, before.replies);
  const read = readConfirmationReply(parsed, {
    reply: text,
    effective: now.analysis,
    shares: before.shares,
    currentVersion: now.version,
    currentRefs: now.refs,
    firstSentence: state.sentences.length + 1,
    referenceDate: NOW,
    decided: replaced.decided,
  });
  const { version, mismatch, notMatched, unsure, skipped, already } = read;
  const replies = addMatchResult(replaced.state, now.analysis, text, read.result, { version, mismatch, notMatched, other: parsed.other, unsure, skipped, already });
  const after: ConfirmationState = { ...before, replies: [...before.replies, { ...read.record, receivedAt: NOW.toISOString(), round: state.texts.length + 1 }] };
  return { read, replies, confirmation: after };
}

describe("the link", () => {
  it("round trip: the brief comes back exactly, with the freelancer's name and the time it was made", async () => {
    const { items, version } = snapshot();
    const { payload, fragment } = await buildLinkPayload(EXAMPLE_TITLE, items, "Palak · freelance designer", NOW.getTime());
    const back = await decodePayload(fragment);
    expect(back).toEqual(payload);
    expect(back).toMatchObject({ v: 1, title: EXAMPLE_TITLE, h: version, from: "Palak · freelance designer", t: NOW.getTime() / 1000 });
    expect(back!.items).toEqual(items);
  });

  it("Hindi, emoji and quotes survive the round trip", async () => {
    const items: ConfirmItem[] = [{ id: "C1", label: 'Pages: "मेन्यू" 🎂', status: "Confirmed", quote: "मेन्यू page chahiye 🎂" }];
    const { fragment } = await buildLinkPayload("मेरी दुकान", items);
    expect((await decodePayload(fragment))?.items).toEqual(items);
  });

  it("the bakery link stays far below the limit, and safe in a chat app", async () => {
    const { fragment } = await buildLinkPayload(EXAMPLE_TITLE, snapshot().items, "Palak · freelance designer");
    expect(fragment).toMatch(/^1[A-Za-z0-9_-]+$/);
    expect(fragment.length).toBeLessThan(2_000);
    expect(MAX_LINK_PAYLOAD).toBe(8_000);
  });

  it("very long quotes are shortened with … and the link says so; short ones never are", async () => {
    // Text that can't be compressed away, so the full link would be too long.
    const noise = (seed: number) => Array.from({ length: 12 }, (_, k) => sha256Hex(`${seed}:${k}`)).join(" ");
    const items: ConfirmItem[] = Array.from({ length: 24 }, (_, k) => ({ id: `C${k + 1}`, label: `Item ${k + 1}`, status: "Confirmed", quote: noise(k) }));
    const { payload, fragment } = await buildLinkPayload("Long", items);
    expect(payload.trimmed).toBe(true);
    expect(payload.items.every((i, k) => i.quote!.endsWith("…") && items[k].quote!.startsWith(i.quote!.slice(0, -1)))).toBe(true);
    expect(await decodePayload(fragment)).toEqual(payload);
    expect((await buildLinkPayload(EXAMPLE_TITLE, snapshot().items)).payload.trimmed).toBeUndefined();
  });

  it("a cut, damaged or edited link never opens", async () => {
    const { payload, fragment } = await buildLinkPayload(EXAMPLE_TITLE, snapshot().items);
    const id = linkIdOf(newLinkKey());
    expect(await decodePayload(`#${fragment}.${id}`)).toEqual(payload);
    for (const bad of ["", "#", "hello", fragment.slice(0, -20), `${fragment}.${id.slice(0, 10)}`, `${fragment}.${id}.x`]) expect(await decodePayload(bad), bad.slice(0, 20)).toBeNull();
    // The content changed but its version id didn't.
    const forged = { ...payload, items: payload.items.map((i, k) => (k === 0 ? { ...i, label: "Free hosting for life" } : i)) };
    const plain = `0${Buffer.from(JSON.stringify(forged)).toString("base64url")}`;
    expect(await decodePayload(plain)).toBeNull();
  });

  it("the version id depends on the content alone, and changes with it", () => {
    const { items } = snapshot();
    const h = makePayload(EXAMPLE_TITLE, items).h;
    expect(h).toMatch(/^[0-9a-f]{8}$/);
    expect(makePayload(EXAMPLE_TITLE, structuredClone(items), false, "Someone", 5).h).toBe(h);
    expect(snapshot().version).toBe(h);
    expect(makePayload("Another title", items).h).not.toBe(h);
    expect(makePayload(EXAMPLE_TITLE, items.slice(1)).h).not.toBe(h);
    // Published SHA-256 test vectors.
    expect(sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(sha256Hex("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  });

  it("works for 7 days, and the link id says nothing about the key that turns it off", () => {
    const p = makePayload("x", [], false, undefined, NOW.getTime());
    expect(isExpired(p, NOW.getTime() + 7 * DAY - 1000)).toBe(false);
    expect(isExpired(p, NOW.getTime() + 7 * DAY)).toBe(true);
    const key = newLinkKey();
    expect(linkIdOf(key)).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(linkIdOf(key)).toBe(linkIdOf(key));
    expect(linkIdOf(key)).not.toBe(key);
  });

  it("every item is the client's words or labelled otherwise: quotes are really in the request", () => {
    const { items } = snapshot();
    expect(items.some((i) => i.status === "Confirmed" && i.quote)).toBe(true);
    for (const i of items) {
      if (i.quote) expect(EXAMPLE_REQUEST, i.id).toContain(i.quote);
      if (i.status === "Missing") expect(i.quote, i.id).toBeUndefined();
    }
  });

  it("is found again inside a whole pasted message", () => {
    const url = confirmUrl("https://example.com", "1abc_-", "A".repeat(22));
    expect(linkFragment(`Hi, can you check it?\n${url}. Thanks`)).toBe(`1abc_-.${"A".repeat(22)}`);
    expect(linkFragment("https://example.com/?new")).toBeNull();
  });
});

describe("the reply as text", () => {
  const payload = {
    h: "a1b2c3d4",
    items: [
      { id: "C1", label: "Online ordering", status: "Confirmed" as const },
      { id: "C2", label: 'The "big" launch', status: "Confirmed" as const },
      { id: "U1", label: "Visual style", status: "Unclear" as const },
      { id: "M1", label: "Pages", status: "Missing" as const },
    ],
  };
  const marks: Record<string, Mark> = { C1: { kind: "confirm" }, C2: { kind: "change", note: '15 January\nis "better"' }, U1: { kind: "unsure" }, M1: { kind: "answer", note: "Home, menu" } };
  const text = buildReplyText(payload, marks, "Riya Sharma");
  const brief = (t: string) => {
    const p = parseConfirmationReply(t)!;
    return p.lines.map((l) => [l.kind, l.id, l.note]);
  };
  const expected = [["confirm", "C1", null], ["change", "C2", "15 January is 'better'"], ["unsure", "U1", null], ["answer", "M1", "Home, menu"]];

  it("one line per marked item, with the version and the name", () => {
    expect(text.split("\n")).toEqual([
      "BriefReady confirmation · va1b2c3d4",
      "From: Riya Sharma",
      "✓ C1 Online ordering",
      "✎ C2 The 'big' launch: \"15 January is 'better'\"",
      "? U1 Visual style: not sure",
      '? M1 Pages: "Home, menu"',
    ]);
    expect(parseConfirmationReply(text)).toMatchObject({ version: "a1b2c3d4", name: "Riya Sharma", other: [] });
    expect(brief(text)).toEqual(expected);
  });

  it.each([
    ["extra spaces and blank lines", text.replace(/\n/g, "\n\n  ").replace(/ C/g, "   C")],
    ["Windows line ends", text.replace(/\n/g, "\r\n")],
    ["marks turned into emoji", text.replace("✓", "✅").replace("✎", "✏️").replace(/\n\? /g, "\n❓ ")],
    ["marks dropped", text.replace(/[✓✎?] (?=[CUM]\d)/g, "")],
    ["curly quotes", text.replace(/"([^"\n]*)"/g, "“$1”")],
    ["words around it", `Hi! Here it is:\n${text}`],
  ])("reads the same after %s", (_, mangled) => expect(brief(mangled)).toEqual(expected));

  it("the words it points at are exactly the client's, by offset", () => {
    const t = `Hello\n${text}`;
    const change = parseConfirmationReply(t)!.lines.find((l) => l.id === "C2")!;
    expect(t.slice(change.start, change.end)).toBe(change.note);
  });

  it("no header: an ordinary reply, left to the usual matching", () => {
    expect(isConfirmationReply(SAMPLE_REPLY)).toBe(false);
    expect(parseConfirmationReply(SAMPLE_REPLY)).toBeNull();
    expect(parseConfirmationReply(text.split("\n").slice(1).join("\n"))).toBeNull();
  });

  it("other lines are kept as not matched; a repeated id takes the last line", () => {
    const p = parseConfirmationReply(`${text}\nAlso call me tomorrow\n✎ C1 Online ordering: "phone only"`)!;
    expect(p.other).toEqual(["Also call me tomorrow"]);
    expect(p.lines.filter((l) => l.id === "C1")).toMatchObject([{ kind: "change", note: "phone only" }]);
  });
});

describe("the reply in the brief", () => {
  const sent = snapshot();
  const demo = confirmationDemo(example);
  const payId = sent.items.find((i) => i.label === DEMO_CHANGE.label)!.id;

  it("one change: nothing moves until it is accepted, then only that item does", () => {
    const { read, replies, confirmation } = receive(demo.replyText, sent);
    expect(read.mismatch).toBe(false);
    expect(read.notMatched).toEqual([]);
    expect(read.record.changes).toEqual([payId]);
    expect(agreementOf(confirmation, replies).stage).toBe("Client replied");
    // Confirmations are information; one update waits.
    const pending = replies.proposals.filter((p) => p.state === "pending");
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({ quote: DEMO_CHANGE.note, confirmation: { line: payId, action: "change" } });
    expect(withReplies(example, replies).items).toEqual(example.items);

    const accepted = applyReplyAction(replies, example, { type: "accept", id: pending[0].id });
    const after = snapshot(accepted);
    const row = (s: typeof sent) => Object.fromEntries(s.items.map((i) => [`${i.status} ${i.label}`, i.value ?? i.quote]));
    const [was, is] = [row(sent), row(after)];
    const changed = Object.keys({ ...was, ...is }).filter((k) => was[k] !== is[k]);
    expect(changed.length).toBeGreaterThan(0);
    for (const k of changed) expect(k).toMatch(/payment|cash|UPI/i);
    expect(JSON.stringify(after.items)).toContain("UPI");
    expect(agreementOf(confirmation, accepted)).toEqual({ stage: "Agreed", detail: "1 change accepted" });
  });

  it("a rejected change leaves the brief as it was, and the record says so", () => {
    const { replies, confirmation } = receive(demo.replyText, sent);
    const rejected = applyReplyAction(replies, example, { type: "reject", id: replies.proposals.find((p) => p.state === "pending")!.id });
    expect(withReplies(example, rejected).items.map((i) => i.status)).toEqual(example.items.map((i) => i.status));
    const record = agreementRecord(stampReply(confirmation, rejected, sent.version), rejected, sent.version);
    expect(record?.lines[0]).toContain("0 changed, 1 asked for but not accepted");
  });

  it("everything correct: Agreed, no status raised, and the record is dated and versioned", () => {
    const text = buildReplyText({ h: sent.version, items: sent.items }, allCorrect(sent.items), "Riya Sharma");
    const { replies, confirmation } = receive(text, sent);
    expect(replies.proposals.every((p) => p.state === "confirms")).toBe(true);
    expect(agreementOf(confirmation, replies).stage).toBe("Agreed");
    // "Yes, that's right" about an unclear item doesn't settle it.
    expect(withReplies(example, replies).items).toEqual(example.items);
    const stamped = stampReply(confirmation, replies, sent.version);
    expect(stampReply(stamped, replies, sent.version)).toBe(stamped);
    const n = sent.items.filter((i) => i.status !== "Missing").length;
    expect(agreementRecord(stamped, replies, sent.version)).toMatchObject({ lines: [`Confirmed by Riya Sharma on 28 Dec 2026, 12:00 · version v${sent.version} · ${n} of ${n} points agreed, 0 changed`], edited: false });
    expect(agreementRecord(stamped, replies, "00000000")?.lines[1]).toBe(EDITED_AFTER);
    // The decision history says the client confirmed.
    const at = NOW.toISOString();
    const history = buildDecisionHistory({ createdAt: at }, replies, stamped.replies, []);
    expect(history.entries.filter((e) => e.kind === "confirmed")).toHaveLength(1);
  });

  it("a vague answer stays unclear: the usual wording checks still apply", () => {
    const missing = sent.items.find((i) => i.status === "Missing" && i.question)!;
    const text = buildReplyText({ h: sent.version, items: sent.items }, { [missing.id]: { kind: "answer", note: "maybe something nice, not sure yet" } });
    const { replies } = receive(text, sent);
    const p = replies.proposals.find((x) => x.confirmation?.line === missing.id)!;
    expect(p.state).toBe("pending");
    expect(p.status).not.toBe("Clear");
  });

  it("an item the link never had is listed, not guessed", () => {
    const { read } = receive(`BriefReady confirmation · v${sent.version}\n✎ C99 Anything: "free hosting"`, sent);
    expect(read.notMatched).toMatchObject([{ id: "C99" }]);
    expect(read.result.proposals).toEqual([]);
  });

  it("the brief changed after sharing: a warning, and the items still match", () => {
    const line = buildBriefDoc(example, EMPTY_EDITS).lines.find((l) => l.section === "deliverables")!;
    const edits = applyEdit(EMPTY_EDITS, buildBriefDoc(example, EMPTY_EDITS), { type: "editLine", id: line.id, text: "A different wording" });
    const now = snapshot(EMPTY_REPLIES, edits);
    expect(now.version).not.toBe(sent.version);
    const { read } = receive(demo.replyText, sent, EMPTY_REPLIES, undefined, edits);
    expect(read.mismatch).toBe(true);
    expect(read.record.changes).toEqual([payId]);
  });

  it("the same reply twice is already applied; an edited one replaces what still waits", () => {
    const first = receive(demo.replyText, sent);
    expect(isAlreadyApplied(parseConfirmationReply(demo.replyText.replace(/\n/g, "\n "))!, first.replies.texts)).toBe(true);
    const edited = demo.replyText.replace(DEMO_CHANGE.note, "Cash, UPI or card at the counter");
    expect(isAlreadyApplied(parseConfirmationReply(edited)!, first.replies.texts)).toBe(false);
    const second = receive(edited, sent, first.replies, first.confirmation);
    expect(second.replies.proposals.filter((p) => p.state === "pending").map((p) => p.quote)).toEqual(["Cash, UPI or card at the counter"]);
  });

  it("no link, sent, turned off: the state of the agreement", () => {
    const share = { version: sent.version, sentAt: NOW.toISOString(), refs: sent.refs };
    expect(agreementOf(undefined, EMPTY_REPLIES).stage).toBe("Draft");
    expect(agreementOf({ shares: [share], replies: [] }, EMPTY_REPLIES).stage).toBe("Sent to client");
    expect(agreementOf({ shares: [{ ...share, revokedAt: NOW.toISOString() }], replies: [] }, EMPTY_REPLIES).stage).toBe("Draft");
  });
});

describe("what the server keeps", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** A tiny Redis behind Upstash's REST API: records every command. No test ever reaches the real one. */
  function useFakeRedis({ down = false } = {}) {
    const commands: unknown[][] = [];
    const data = new Map<string, string>();
    vi.stubEnv("KV_REST_API_URL", "https://redis.test");
    vi.stubEnv("KV_REST_API_TOKEN", "test-token");
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      expect(url).toBe("https://redis.test");
      if (down) throw new Error("offline");
      const c = JSON.parse(String(init.body)) as string[];
      commands.push(c);
      let result: unknown = null;
      if (c[0] === "SET" && !(c.includes("NX") && data.has(c[1]))) data.set(c[1], c[2]);
      if (c[0] === "MGET") result = c.slice(1).map((k) => data.get(k) ?? null);
      if (c[0] === "DEL") c.slice(1).forEach((k) => data.delete(k));
      return Response.json({ result });
    });
    return { commands, data };
  }
  function noKeys() {
    for (const k of ["KV_REST_API_URL", "KV_REST_API_TOKEN", "UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"]) vi.stubEnv(k, "");
  }
  let ip = 0;
  const call = (handler: (r: Request) => Promise<Response>, method: string, body?: unknown, query = "", host = "app.example.com") =>
    handler(new Request(`https://${host}/api/confirm-reply${query}`, { method, headers: { "x-forwarded-for": `10.9.0.${++ip}`, host }, ...(body !== undefined && { body: typeof body === "string" ? body : JSON.stringify(body) }) }));

  const key = "k".repeat(22);
  const linkId = linkIdOf(key);
  const reply = { linkId, version: "a1b2c3d4", answers: [{ id: "C1", kind: "confirm" }, { id: "C2", kind: "change", note: "15 January" }], name: "Riya Sharma" };

  it("stores the answers, version and name, for 7 days, and gives them back", async () => {
    const { commands } = useFakeRedis();
    expect((await call(POST, "POST", reply)).status).toBe(200);
    const set = commands.find((c) => c[0] === "SET")!;
    expect(set.slice(3)).toEqual(["EX", 7 * 24 * 60 * 60]);
    expect(Object.keys(JSON.parse(set[2] as string)).sort()).toEqual(["answers", "at", "name", "version"]);
    const back = (await (await call(GET, "GET", undefined, `?linkId=${linkId}`)).json()) as { reply: object };
    expect(back.reply).toMatchObject({ version: "a1b2c3d4", answers: reply.answers, name: "Riya Sharma" });
  });

  it("refuses any part of the brief, and never writes it", async () => {
    const { commands } = useFakeRedis();
    const bad: unknown[] = [
      { ...reply, title: "Website for bakery" },
      { ...reply, items: [] },
      { ...reply, answers: [{ id: "C1", kind: "confirm", label: "Online ordering" }] },
      { ...reply, answers: [{ id: "C1", kind: "change", note: "x", quote: "cash" }] },
      { ...reply, answers: [] },
      { ...reply, linkId: "short" },
      { ...reply, version: "nothex!!" },
      "not json",
    ];
    for (const b of bad) expect((await call(POST, "POST", b)).status, JSON.stringify(b)).toBe(400);
    expect(commands).toEqual([]);
  });

  it("over 16 KB: refused", async () => {
    const { commands } = useFakeRedis();
    expect(MAX_REPLY_BYTES).toBe(16 * 1024);
    const answers = Array.from({ length: 30 }, (_, k) => ({ id: `C${k + 1}`, kind: "change", note: "x".repeat(900) }));
    expect((await call(POST, "POST", { ...reply, answers })).status).toBe(413);
    expect(commands).toEqual([]);
  });

  it("the first opening counts; later ones change nothing", async () => {
    const { commands } = useFakeRedis();
    vi.useFakeTimers({ now: NOW });
    try {
      await call(SEEN, "POST", { linkId });
      vi.setSystemTime(NOW.getTime() + 60_000);
      await call(SEEN, "POST", { linkId });
    } finally {
      vi.useRealTimers();
    }
    expect(commands.every((c) => c.includes("NX") && c.includes("EX"))).toBe(true);
    const back = (await (await call(GET, "GET", undefined, `?linkId=${linkId}`)).json()) as { seenAt: string };
    expect(back.seenAt).toBe(NOW.toISOString());
    expect((await call(SEEN, "POST", { linkId, title: "Bakery" })).status).toBe(400);
  });

  it("Stop sharing deletes the waiting reply and closes the link; knowing the link isn't enough", async () => {
    const { data } = useFakeRedis();
    await call(POST, "POST", reply);
    // The link's own id is not the key.
    await call(DELETE, "DELETE", { key: linkId });
    expect([...data.keys()]).toContain(`confirm-reply:${linkId}`);
    expect((await call(DELETE, "DELETE", { key })).status).toBe(200);
    expect([...data.keys()]).not.toContain(`confirm-reply:${linkId}`);
    expect(await (await call(GET, "GET", undefined, `?linkId=${linkId}`)).json()).toEqual({ reply: null, off: true });
    expect(await (await call(GET, "GET", undefined, `?linkId=${linkId}&state=1`)).json()).toEqual({ off: true });
    expect((await call(POST, "POST", reply)).status).toBe(410);
  });

  it("storage down: 503, and nothing of the reply in the log", async () => {
    useFakeRedis({ down: true });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await call(POST, "POST", reply)).status).toBe(503);
    const logged = JSON.stringify(log.mock.calls);
    for (const secret of ["Riya", "15 January", linkId, "test-token"]) expect(logged).not.toContain(secret);
  });

  it("no keys on a hosted app: says so instead of losing a reply; on localhost, memory", async () => {
    noKeys();
    const res = await call(POST, "POST", reply);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "not_configured" });
    expect(replyStore(new Request("https://app.example.com"), {})).toBeNull();
    expect(replyStore(new Request("http://localhost:3000"), {})).not.toBeNull();
  });

  it("memory: gone after 7 days", async () => {
    let now = 0;
    const store = memoryStore(() => now);
    await store.set("a", { version: "a1b2c3d4", answers: [], at: "x" });
    now = 7 * DAY - 1;
    expect(await store.get("a")).not.toBeNull();
    now = 7 * DAY;
    expect(await store.get("a")).toBeNull();
  });

  it("the token goes in the header only, never in the address", async () => {
    const seen: [string, RequestInit][] = [];
    await upstashStore("https://redis.test", "secret", (async (u: string, i: RequestInit) => (seen.push([u, i]), Response.json({ result: null }))) as never).markSeen("id", "t");
    expect(seen[0][0]).toBe("https://redis.test");
    expect((seen[0][1].headers as Record<string, string>).authorization).toBe("Bearer secret");
    expect(String(seen[0][1].body)).not.toContain("secret");
  });

  it("the client's side: any failure offers the copy; an off link says so", async () => {
    const body = { ...reply, answers: answersFrom({ C1: { kind: "confirm" }, C2: { kind: "change", note: "  " }, C3: undefined }) };
    expect(body.answers).toEqual([{ id: "C1", kind: "confirm" }]);
    const answer = (status: number) => (async () => Response.json({}, { status })) as never;
    expect(await sendAnswers(body, answer(200))).toEqual({ ok: true });
    expect(await sendAnswers(body, answer(503))).toMatchObject({ ok: false, message: expect.stringContaining("copy") });
    expect(await sendAnswers(body, answer(410))).toMatchObject({ ok: false, off: true });
    expect(await sendAnswers(body, (async () => { throw new Error("offline"); }) as never)).toMatchObject({ ok: false });
    expect(await stopSharing(key, (async () => Response.json({ error: "not_configured" }, { status: 503 })) as never)).toBe("no_storage");
    expect(await fetchLink(linkId, answer(503))).toEqual({ reply: null, seenAt: null });
  });

  it("a stored reply reads exactly like the pasted one", () => {
    const { items, refs, version } = snapshot();
    const marks: Record<string, Mark> = { ...allCorrect(items), [items[0].id]: { kind: "change", note: "Only cakes" } };
    const stored = { version, answers: answersFrom(marks), name: "Riya", at: NOW.toISOString() };
    expect(replyTextOf(stored, { refs })).toBe(buildReplyText({ h: version, items }, marks, "Riya"));
  });

  it("only live links are asked about, and only a later reply is new", () => {
    const share = { version: "a", sentAt: NOW.toISOString(), refs: [], linkId };
    expect(linksToCheck([share], NOW.getTime())).toHaveLength(1);
    expect(linksToCheck([share], NOW.getTime() + 8 * DAY)).toEqual([]);
    expect(linksToCheck([{ ...share, revokedAt: "x" }, { ...share, linkId: undefined }], NOW.getTime())).toEqual([]);
    const stored = { version: "a", answers: [], at: "2026-12-28T10:00:00.000Z" };
    expect(isNewReply(stored, share)).toBe(true);
    expect(isNewReply(stored, { ...share, receivedAt: stored.at })).toBe(false);
  });
});

describe("after sharing", () => {
  const share = { version: "a1b2c3d4", sentAt: NOW.toISOString(), refs: [], linkId: "L".repeat(22), fragment: "1abc", key: "k".repeat(22) };
  const at = (ms: number) => NOW.getTime() + ms;

  it("the link line: live, off, expired", () => {
    expect(linkStatus([], at(0))).toBeNull();
    expect(linkStatus([share], at(0))).toMatchObject({ state: "live", line: "Link works until 4 Jan 2027", waiting: true, canStop: true });
    expect(linkStatus([{ ...share, revokedAt: NOW.toISOString() }], at(0))).toMatchObject({ state: "off", canStop: false });
    expect(linkStatus([share], at(7 * DAY))).toMatchObject({ state: "expired", canStop: false });
  });

  it("a reminder after 48 hours without an answer, with the same link; never after a reply", () => {
    expect(reminderFor([share], at(2 * DAY - 1))).toBeNull();
    const r = reminderFor([share], at(2 * DAY))!;
    expect(r).toEqual({ line: "No reply yet", fragment: `1abc.${share.linkId}`, until: "4 Jan 2027" });
    expect(reminderFor([{ ...share, seenAt: NOW.toISOString() }], at(2 * DAY))?.line).toBe("Seen but no reply yet");
    for (const done of [{ receivedAt: "x" }, { revokedAt: "x" }]) expect(reminderFor([{ ...share, ...done }], at(3 * DAY))).toBeNull();
    expect(reminderFor([share], at(7 * DAY))).toBeNull();
    for (const lang of ["English", "Hinglish"] as const) expect(reminderMessage(r, lang, "https://example.com")).toContain(`https://example.com/confirm#1abc.${share.linkId}`);
  });
});

describe("the client's page", () => {
  const payload = makePayload(EXAMPLE_TITLE, snapshot().items, false, "Palak · freelance designer");
  const noop = () => {};
  const panel = (state: string, marks: Record<string, Mark> = {}) => textOf(renderToStaticMarkup(createElement(ReplyPanel, { payload, marks, state: state as never, onSend: noop, onEdit: noop, onRest: noop })));

  it("no link, a broken link, an off link: always a next step, never a blank page", () => {
    expect(textOf(renderToStaticMarkup(createElement(ClientWelcome)))).toContain("Paste the link your freelancer sent you");
    expect(textOf(renderToStaticMarkup(createElement(ClientWelcome, { broken: true })))).toContain("This link is incomplete");
    const off = textOf(renderToStaticMarkup(createElement(LinkClosed, { reason: "off", from: "Palak · freelance designer", title: "Bakery" })));
    expect(off).toContain("This link was turned off by Palak.");
    expect(off).toContain("Ask Palak for a new link to “Bakery”.");
  });

  it("an item shows the client's own words", () => {
    const item = payload.items.find((i) => i.status === "Confirmed" && i.quote)!;
    const html = textOf(renderToStaticMarkup(createElement(ItemCard, { item, mark: undefined, onMark: noop })));
    expect(html).toContain(item.quote);
    expect(html).toContain(item.label);
  });

  it("send, sent, and the copy when it can't be delivered", () => {
    expect(panel("no")).toContain("Send reply to Palak");
    expect(panel("no")).toContain("it isn’t a legal signature");
    expect(panel("sent", allCorrect(payload.items))).toContain("Sent. Thank you.");
    const copy = panel("copy", allCorrect(payload.items));
    expect(copy).toContain("Nothing you marked is lost.");
    expect(copy).toContain(`BriefReady confirmation · v${payload.h}`);
  });
});

describe("replies from a voice note or a screenshot", () => {
  it("only the client's new messages go into the box", () => {
    const shot = [
      { speaker: "you", text: "What about the launch date?" },
      { speaker: "client", text: "15 January please" },
      { speaker: "client", text: "We will take cash at the counter" },
    ];
    const lines = linesFromScreenshots([shot as never], [], ["We will take cash at the counter"]);
    expect(lines).toMatchObject({ lines: ["15 January please"], yours: ["What about the launch date?"], known: ["We will take cash at the counter"] });
    expect(appendReply("Hello", lines.lines)).toBe("Hello\n15 January please");
  });

  it("a sentence names its source only while it is still what was said", () => {
    const sources = [{ source: "V1", text: "We want five pages on the website" }];
    const label = (text: string) => labelReply<{ text: string; source?: string }>([{ text }], sources)[0].source;
    expect(label("We want five pages on the website")).toBe("V1");
    expect(label("We want five pages on our website")).toBe("V1");
    expect(label("We don't want five pages on the website")).toBeUndefined();
    expect(label("Launch on 15 January")).toBeUndefined();
  });

  it("the same ordinary reply pasted twice is recognised", async () => {
    expect(isRepeatedReply(`  ${SAMPLE_REPLY} `, [SAMPLE_REPLY])).toBe(true);
    expect(isRepeatedReply("Something else", [SAMPLE_REPLY])).toBe(false);
    const matched = await matchText(SAMPLE_REPLY, matchContext(example, () => undefined), 1, async () => {
      throw new Error("the example must not call the network");
    });
    expect(matched.proposals.length).toBeGreaterThan(0);
  });

  it("a name is suggested only from what is settled", () => {
    expect(suggestTitle(example, buildBriefDoc(example, EMPTY_EDITS))).toMatch(/bakery/i);
    expect(suggestTitle({ ...example, items: [], business: undefined }, { ...buildBriefDoc(example, EMPTY_EDITS), lines: [] })).toBe("");
  });
});
