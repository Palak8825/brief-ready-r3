import { sha256Hex } from "./sha256";

/**
 * The sign-off link itself and the client's reply as text: all the client's
 * page needs. Apart from confirmation.ts, which builds the link from a brief
 * and reads the reply back, so a client on a phone never downloads the brief
 * builder or the date reader (confirm-bundle.test.ts checks it).
 */

/** Always the last of an easier question's answers. */
export const NOT_SURE_YET = "Not sure yet";

export const PAYLOAD_VERSION = 1;
/** The link should stay shorter than this (characters after "#"). */
export const MAX_LINK_PAYLOAD = 8000;
/** Quotes longer than this are shortened when the link would be too long. */
export const LONG_QUOTE = 200;
export const LINK_PRIVACY = "Anyone with this link can read the brief.";
export const LINK_TRIMMED_NOTE = "Some long quotes were shortened (…) to keep the link short.";
export const REPLY_HEADER = "BriefReady confirmation";
export const CONFIRM_PATH = "/confirm";

/** Status groups shown to the client, each with its id prefix (C1, U2, M3…). */
export type ConfirmStatus = "Confirmed" | "Unclear" | "Missing" | "OutOfScope" | "Added";
export const STATUS_PREFIX: Record<ConfirmStatus, string> = { Confirmed: "C", Unclear: "U", Missing: "M", OutOfScope: "X", Added: "A" };
export const STATUS_ORDER: readonly ConfirmStatus[] = ["Confirmed", "Unclear", "Missing", "OutOfScope", "Added"];

/** One item in the link. `quote` is always the client's own words; nothing else is shown as theirs. */
export interface ConfirmItem {
  id: string;
  label: string;
  status: ConfirmStatus;
  /** What the brief says now (a settled or unclear decision's value). */
  value?: string;
  /** The client's exact words, as in the brief. */
  quote?: string;
  /** Where those words are: "S3", "R2". */
  source?: string;
  /** Missing items: the question the client can answer. Unclear ones: what the freelancer still needs to know. */
  question?: string;
  /** The question's answers to tap, when an earlier answer was vague (easier.ts). */
  options?: string[];
}

/** "Palak · freelance designer": the longest name a link carries. */
export const MAX_FROM = 60;

/** Where a later request stands against what the client agreed: decided by code (changes.ts), never by the AI. */
export type ChangeKind = "change" | "new" | "out" | "later";

/** One change to approve, as the link carries it. The fee, days and note are what the freelancer typed, or absent. */
export interface LinkChange {
  /** "K1": your change 1. The client's page shows its name, not the number. */
  id: string;
  kind: ChangeKind;
  /** What it is about: "Online payments", "Launch date". */
  label: string;
  /** The client's new words, and where they are. */
  words: string;
  source?: string;
  /** What they agreed to before, in their own words. */
  was?: string;
  fee?: number;
  days?: number;
  note?: string;
}

/** The agreement those changes are measured against. */
export interface LinkAgreement {
  name?: string;
  at: string;
}

/** "Online payments", in the client's words. */
export interface LaterLine {
  label: string;
  quote?: string;
}

export interface ConfirmPayload {
  /** Changes to approve since the agreement. Absent: an ordinary sign-off link. */
  changes?: LinkChange[];
  agreed?: LinkAgreement;
  /** What the client put off, shown beside what is not included. Not part of the hash: it is nothing to agree to yet. */
  later?: LaterLine[];
  v: number;
  title: string;
  items: ConfirmItem[];
  /** 8 hex characters of SHA-256 over the canonical JSON of v, title and items: the version id. */
  h: string;
  /** Long quotes were shortened to keep the link short. */
  trimmed?: boolean;
  /** The freelancer's name, if they gave one. Not part of the hash: it changes nothing in the brief. */
  from?: string;
  /** When the link was made, in seconds: it stops working LINK_TTL_DAYS later. Not part of the hash. */
  t?: number;
}

/** What one link item points at in the brief. Kept in this browser only, never in the link. */
export interface ConfirmRef {
  id: string;
  label: string;
  status: ConfirmStatus;
  /** A checklist decision, "fulfilment", or null for a line you added. */
  decision: string | null;
  /** The brief items the line stands for (empty for a Missing decision). */
  itemIds: string[];
  /** A decision row ("Launch date") or one deliverable / scope line. */
  kind: "row" | "line";
}

export interface ConfirmShare {
  version: string;
  /** ISO time the link was made. */
  sentAt: string;
  refs: ConfirmRef[];
  /** The random id the client's answers are stored under (absent in links made before auto-sync). */
  linkId?: string;
  /** The server's time of the last reply read from this link: a later one is new. */
  receivedAt?: string;
  /** The server's time when the client first opened the link. */
  seenAt?: string;
  /** The link's part after "#", kept in this browser so a reminder can carry the same link. */
  fragment?: string;
  /** The secret the link id is made from: it never leaves this browser except to turn the link off. */
  key?: string;
  /** ISO time you pressed Stop sharing. */
  revokedAt?: string;
}

/** One confirmation reply, as read: the agreement state is computed from these. */
export interface ConfirmReplyRecord {
  version: string;
  receivedAt: string;
  /** The name the client typed ("Riya Sharma"). Absent in replies from before names were asked. */
  name?: string;
  /** The reply round it was matched in (ReplyState round). */
  round: number;
  confirmed: string[];
  changes: string[];
  answers: string[];
  /** Items marked "Not sure". */
  unsure?: string[];
  /** Received from the link by itself (absent: pasted). */
  viaLink?: boolean;
  /** Seen on the Client reply tab: the "Client replied" chip is gone. */
  seen?: boolean;
  /** Ids the brief no longer has (or never had). */
  notMatched: string[];
  /** The brief changed after the link was made. */
  mismatch: boolean;
  /** How many items the link asked about (Missing ones excluded). */
  total: number;
  /** The brief's version once every update in this reply was decided (agreement.ts). Absent: some still wait. */
  appliedVersion?: string;
}

/** One decision or line of the version the client agreed to. */
export interface SignedLine {
  decision: string | null;
  state: "in" | "out" | "later" | "open";
  label: string;
  value?: string;
  quote?: string;
  source?: string;
  itemIds: string[];
}

/** The version the client agreed to, as it was then: later requests are measured against it. */
export interface AgreedVersion {
  /** The reply that made it agreed. */
  round: number;
  version: string;
  name?: string;
  at: string;
  lines: SignedLine[];
}

export const MAX_CHANGE_NOTE = 300;
export type ChangeState = "draft" | "sent" | "approved" | "not_now" | "free" | "declined";

/** What you and the client did with one later request. The request itself is the reply's own update. */
export interface ChangeRecord {
  n: number;
  proposalId: string;
  label: string;
  kind: ChangeKind;
  state: ChangeState;
  /** The agreement it came after (AgreedVersion.at). */
  since: string;
  /** Typed by you, never suggested. */
  fee?: number;
  days?: number;
  note?: string;
  sentAt?: string;
  /** When it was approved, turned down or accepted without charge. */
  at?: string;
  /** Who approved it, as they typed it. */
  by?: string;
}

/** A link with changes to approve: its own id, so its answer never replaces another link's. */
export interface ChangeLink {
  linkId: string;
  key?: string;
  version: string;
  sentAt: string;
  fragment?: string;
  receivedAt?: string;
  seenAt?: string;
  revokedAt?: string;
  /** What each change on it cost when it was sent: an answer counts for exactly these terms. */
  terms: (Pick<ChangeRecord, "proposalId" | "fee" | "days" | "note"> & { id: string })[];
}

/** Stored with the brief (localStorage). */
export interface ConfirmationState {
  /** Set once the client agreed, for change requests after it. */
  agreed?: AgreedVersion;
  changes?: ChangeRecord[];
  changeLinks?: ChangeLink[];
  shares: ConfirmShare[];
  replies: ConfirmReplyRecord[];
}

export const EMPTY_CONFIRMATION: ConfirmationState = { shares: [], replies: [] };

export function pick(i: Omit<ConfirmItem, "id" | "status">): Partial<ConfirmItem> {
  return {
    ...(i.value !== undefined && { value: i.value }),
    ...(i.quote !== undefined && { quote: i.quote }),
    ...(i.source !== undefined && { source: i.source }),
    ...(i.question !== undefined && { question: i.question }),
    ...(i.options !== undefined && { options: i.options }),
  };
}

/** The version id: 8 hex characters of SHA-256 over the canonical JSON (fixed key order). */
export function payloadHash(p: Pick<ConfirmPayload, "v" | "title" | "items" | "changes" | "agreed">): string {
  const canonical = JSON.stringify({ v: p.v, title: p.title, items: p.items.map((i) => ({ id: i.id, label: i.label, status: i.status, ...pick(i) })), ...(p.changes && { changes: p.changes, agreed: p.agreed }) });
  return sha256Hex(canonical).slice(0, 8);
}

/** The longest name a client can type. */
export const MAX_CLIENT_NAME = 60;
export const cleanName = (name: string | undefined) => (name ?? "").replace(/["“”<>]/g, "").replace(/\s+/g, " ").trim().slice(0, MAX_CLIENT_NAME).trim();
/** Under the name box, and on the agreement record's side of things: what the reply is, and isn't. */
export const NOT_A_SIGNATURE = "This records what you agreed to; it isn’t a legal signature.";

export const cleanFrom = (from: string | undefined) => (from ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_FROM).trim();

/** Links work for a week, as long as a reply is kept. */
export const LINK_TTL_DAYS = 7;
/** When a link made at this time stops working (ms). */
export const linkExpiry = (madeAt: string | number) => (typeof madeAt === "number" ? madeAt : Date.parse(madeAt)) + LINK_TTL_DAYS * 24 * 60 * 60 * 1000;
/** Links made before links expired carry no time and keep opening. */
export const isExpired = (p: Pick<ConfirmPayload, "t">, now: number = Date.now()) => p.t !== undefined && now >= linkExpiry(p.t * 1000);

export function makePayload(title: string, items: ConfirmItem[], trimmed = false, from?: string, madeAt?: number, { later, ...extra }: Pick<ConfirmPayload, "changes" | "agreed" | "later"> = {}): ConfirmPayload {
  const base = { v: PAYLOAD_VERSION, title, items, ...extra };
  const name = cleanFrom(from);
  return { ...base, h: payloadHash(base), ...(trimmed && { trimmed: true }), ...(name && { from: name }), ...(madeAt !== undefined && { t: Math.floor(madeAt / 1000) }), ...(later?.length && { later }) };
}

/** How the client's page names the freelancer: "Palak · freelance designer" at the top, "Palak" in a sentence. */
export function senderNames(from: string | undefined): { full: string; inSentence: string } {
  const full = cleanFrom(from);
  const short = full.split(/\s*[·|,]\s*/)[0];
  return { full: full || "Your freelancer", inSentence: short || "your freelancer" };
}

/** Long quotes cut to LONG_QUOTE characters and "…": still the client's words, visibly shortened. */
export function trimQuotes<T extends { quote?: string }>(items: readonly T[]): T[] {
  return items.map((i) => (i.quote && i.quote.length > LONG_QUOTE ? { ...i, quote: `${i.quote.slice(0, LONG_QUOTE).trimEnd()}…` } : i));
}

// ---------------------------------------------------------------- encoding (URL fragment)

const toBase64Url = (bytes: Uint8Array) => {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const fromBase64Url = (text: string) => {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "===".slice((b64.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

const canCompress = () => typeof CompressionStream === "function" && typeof DecompressionStream === "function";

/** 128 random bits as 22 base64url characters: whoever has the link, and nobody else, can reach its reply. */
export const LINK_ID = /^[A-Za-z0-9_-]{22}$/;
export const newLinkId = () => toBase64Url(crypto.getRandomValues(new Uint8Array(16)));

/**
 * A link's id is made from a secret key that stays in your browser. Turning
 * the link off takes the key, so nobody you sent the link to can do it, and
 * the server has nothing about the link to store beforehand.
 */
export const newLinkKey = newLinkId;
export const linkIdOf = (key: string) => toBase64Url(Uint8Array.from(sha256Hex(key).slice(0, 32).match(/../g)!, (h) => parseInt(h, 16)));

/**
 * "<payload>.<link id>". A dot is never part of either half. `linkId` is null
 * for a link without one; `complete` is false when the id was cut short.
 */
export function splitFragment(fragment: string): { payload: string; linkId: string | null; complete: boolean } {
  const [payload, id, ...rest] = fragment.replace(/^#/, "").trim().split(".");
  if (id === undefined) return { payload, linkId: null, complete: true };
  const ok = rest.length === 0 && LINK_ID.test(id);
  return { payload, linkId: ok ? id : null, complete: ok };
}

/** "1" + deflate-raw + base64url; "0" + plain base64url where the browser can't compress. */
export async function encodePayload(p: ConfirmPayload): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(p));
  if (!canCompress()) return `0${toBase64Url(json)}`;
  return `1${toBase64Url(await pipe(json, new CompressionStream("deflate-raw")))}`;
}

/** The payload from a link's fragment (with or without its link id); null when it is cut short, damaged or its hash doesn't match. */
export async function decodePayload(fragment: string): Promise<ConfirmPayload | null> {
  try {
    const { payload: raw, complete } = splitFragment(fragment);
    if (!complete) return null;
    const kind = raw[0];
    const bytes = fromBase64Url(raw.slice(1));
    const json = kind === "1" ? await pipe(bytes, new DecompressionStream("deflate-raw")) : kind === "0" ? bytes : null;
    if (!json) return null;
    const p = JSON.parse(new TextDecoder().decode(json)) as ConfirmPayload;
    if (!p || p.v !== PAYLOAD_VERSION || typeof p.title !== "string" || !Array.isArray(p.items) || typeof p.h !== "string") return null;
    if (p.changes !== undefined && (!Array.isArray(p.changes) || p.changes.length === 0 || !p.agreed)) return null;
    if (payloadHash(p) !== p.h) return null;
    if (p.from !== undefined && typeof p.from !== "string") return null;
    if (p.later !== undefined && !(Array.isArray(p.later) && p.later.every((l) => typeof l?.label === "string" && (l.quote === undefined || typeof l.quote === "string")))) return null;
    if (p.t !== undefined && typeof p.t !== "number") return null;
    return p;
  } catch {
    return null;
  }
}

/**
 * The link's payload: shortened quotes only when the full one is longer than
 * MAX_LINK_PAYLOAD. Returns the fragment, the payload and whether it was trimmed.
 */
export async function buildLinkPayload(title: string, items: ConfirmItem[], from?: string, madeAt: number = Date.now(), extra?: Pick<ConfirmPayload, "changes" | "agreed" | "later">): Promise<{ payload: ConfirmPayload; fragment: string }> {
  let payload = makePayload(title, items, false, from, madeAt, extra);
  let fragment = await encodePayload(payload);
  if (fragment.length > MAX_LINK_PAYLOAD && [...items, ...(extra?.later ?? [])].some((i) => (i.quote?.length ?? 0) > LONG_QUOTE)) {
    payload = makePayload(title, trimQuotes(items), true, from, madeAt, { ...extra, ...(extra?.later && { later: trimQuotes(extra.later) }) });
    fragment = await encodePayload(payload);
  }
  return { payload, fragment };
}

export const confirmUrl = (origin: string, fragment: string, linkId?: string) => `${origin}${CONFIRM_PATH}#${fragment}${linkId ? `.${linkId}` : ""}`;

/** "Website for bakery · please confirm". */
export const emailSubject = (title: string) => `${title.replace(/[.\s]+$/, "")} · please confirm`;

/** The message "Share on WhatsApp" and "Send by email" open with. */
export const shareMessage = (url: string) => `Hi, I’ve summarised what we agreed. Can you check it? It takes about 2 minutes.\n${url}`;

// ---------------------------------------------------------------- the client's reply

export type MarkKind = "confirm" | "change" | "answer" | "unsure";
export type Mark = { kind: "confirm" } | { kind: "unsure" } | { kind: "change"; note: string } | { kind: "answer"; note: string };

export const MARK_SYMBOL: Record<MarkKind, string> = { confirm: "✓", change: "✎", answer: "?", unsure: "?" };
/** Written out, so the line still says so if a chat app drops the "?". */
const NOT_SURE = "not sure";
/** The same for a change the client doesn't want now. */
const NOT_NOW = "not now";

/** "From: Riya Sharma", under the header. */
const REPLY_BY = "From";
export const BY_LINE = /^\s*From:\s*(.{1,120}?)\s*$/;

/** Inside a reply line, a label never carries double quotes: they delimit the client's note. */
const lineLabel = (label: string) => label.replace(/["“”]/g, "'").replace(/\s+/g, " ").trim();
export const oneLine = (note: string) => note.replace(/\s+/g, " ").replace(/"/g, "'").trim();

/**
 * The one reply the client sends back, e.g.
 *   BriefReady confirmation · v1a2b3c4d
 *   ✓ C1 Online class booking
 *   ✎ C3 Launch date: "15 January is better"
 *   ? M2 Pages: "Home, classes, contact"
 *   ? C4 Visual style: not sure
 * Items left unmarked are not listed. A change or answer with no words is left out.
 */
export function buildReplyText(payload: { h: string; items: readonly Pick<ConfirmItem, "id" | "label" | "status">[] }, marks: Readonly<Record<string, Mark | undefined>>, name?: string): string {
  const by = cleanName(name);
  const lines = [`${REPLY_HEADER} · v${payload.h}`, ...(by ? [`${REPLY_BY}: ${by}`] : [])];
  for (const item of payload.items) {
    const mark = marks[item.id];
    if (!mark) continue;
    if (mark.kind === "confirm") {
      if (item.status !== "Missing") lines.push(`${MARK_SYMBOL.confirm} ${item.id} ${lineLabel(item.label)}`);
      continue;
    }
    if (mark.kind === "unsure") {
      if (item.status !== "Missing") lines.push(`${MARK_SYMBOL.unsure} ${item.id} ${lineLabel(item.label)}: ${item.id.startsWith("K") ? NOT_NOW : NOT_SURE}`);
      continue;
    }
    const note = oneLine(mark.note);
    if (!note) continue;
    lines.push(`${MARK_SYMBOL[mark.kind]} ${item.id} ${lineLabel(item.label)}: "${note}"`);
  }
  return lines.join("\n");
}

/** "₹4,000". */
export const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
export const extraDays = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
/** "₹4,000 · +5 days", or "" when neither was typed. */
export const termsLine = (t: { fee?: number; days?: number }) => [t.fee !== undefined && rupees(t.fee), t.days !== undefined && `+${extraDays(t.days)}`].filter(Boolean).join(" · ");
/** "28 Dec 2026", as everywhere in the app. */
export const dayOf = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** /confirm#sample opens the bakery example as its client sees it. */
export const SAMPLE_FRAGMENT = "sample";

/** The brief part of a pasted confirmation link, also when a whole message was pasted around it; null without one. */
export function linkFragment(text: string): string | null {
  // Punctuation a message put after the link is not part of it.
  return /\/confirm\/?(?:\?[\w=&]*)?#([A-Za-z0-9_.-]+)/.exec(text)?.[1].replace(/\.+$/, "") || null;
}
