import { buildBrief } from "./brief";
import { openConflicts } from "./conflicts";
import { buildReplyText, isAlreadyApplied, parseConfirmationReply, type Mark } from "./confirmation";
import { contactMask } from "./contact-mask";
import { dedupeScreenshots } from "./conversation";
import { primaryReason, reasonLabel } from "./copy";
import { easierQuestion } from "./easier";
import { movingFestival, parseNamedDay } from "./holidays";
import { withoutRepeat } from "./limits";
import { isRepeatedReply } from "./reply";
import type { Candidate } from "./schema";
import { splitSentences } from "./sentences";
import type { BriefItem } from "./status";
import { parseWhatsAppExport } from "./whatsapp-export";

/**
 * "Run checks" on the judges' Proof tab: the app's own rules, run in the
 * visitor's browser on built-in cases. Each one calls the same function the app
 * calls and says what came back; nothing is stored and nothing is assumed. No
 * AI: where a rule reads an AI answer, the answer is written here, often a wrong
 * one on purpose. Loaded only when the button is pressed.
 */
export interface ProofCheck {
  id: string;
  group: string;
  name: string;
  /** What goes in, in plain words. */
  input: string;
  expected: string;
  run: () => string;
}

export interface CheckResult extends Omit<ProofCheck, "run"> {
  got: string;
  ok: boolean;
}

/** Every date below is read from this day, so the answers never change with the calendar. */
const DAY = new Date(2026, 11, 28);

type Says = [decision: Candidate["decision"], sentenceId: string, quote: string, modality?: Candidate["modality"]];
/** A message and a scripted AI answer, through the app's checks. */
function itemsOf(text: string, says: Says[], vague: { term: string; sentenceId: string }[] = []): BriefItem[] {
  const candidates = says.map(([decision, sentenceId, quote, modality = "required"]) => ({ label: quote, decision, modality, sentenceId, quote }));
  return buildBrief(text, splitSentences(text), { candidates, vagueTerms: vague }, DAY).items;
}
const STATUS: Record<BriefItem["status"], string> = { Confirmed: "Confirmed", Unclear: "Unclear", OutOfScope: "Out of scope", Rejected: "Refused", Superseded: "Replaced" };
const read = (i: BriefItem | undefined) => {
  if (!i) return "Nothing";
  const why = i.status === "Unclear" ? primaryReason(i.reasons) : null;
  return STATUS[i.status] + (why ? `: ${reasonLabel(why)}` : "");
};

/** Each sentence with its status: a joined item ("online payments" + "cash on delivery too") answers for every sentence it quotes. */
const bySentence = (items: BriefItem[]) => items.flatMap((i) => [i.sentenceId, ...(i.also ?? []).filter((a) => a.adds).map((a) => a.sentenceId)].map((s) => `${s} ${read(i)}`)).join(" · ");

const day = (text: string) => parseNamedDay(text, DAY)?.latest ?? "No date set";
const LINK = { h: "3f2a9c10", items: [{ id: "C1", label: "Payment", status: "Confirmed" as const }, { id: "C2", label: "Pages", status: "Confirmed" as const }, { id: "U1", label: "Visual style", status: "Unclear" as const }] };
const MARKS: Record<string, Mark> = { C1: { kind: "change", note: "Cash or UPI" }, C2: { kind: "confirm" }, U1: { kind: "unsure" } };

export const PROOF_CHECKS: ProofCheck[] = [
  {
    id: "quote-real",
    group: "Quote check",
    name: "The client’s real words are kept",
    input: "“We need online booking.” The AI quotes “online booking”",
    expected: "Confirmed",
    run: () => read(itemsOf("We need online booking.", [["online_ordering", "S1", "online booking"]])[0]),
  },
  {
    id: "quote-invented",
    group: "Quote check",
    name: "Invented words are refused",
    input: "“We need online booking.” The AI quotes “online payments”",
    expected: "Refused",
    run: () => read(itemsOf("We need online booking.", [["payment", "S1", "online payments"]])[0]),
  },
  {
    id: "quote-elsewhere",
    group: "Quote check",
    name: "Real words, wrong sentence: refused",
    input: "“We need a website. Payment is cash.” The AI says “cash” is in S1",
    expected: "Refused",
    run: () => read(itemsOf("We need a website. Payment is cash.", [["payment", "S1", "cash"]])[0]),
  },
  {
    id: "wording-no",
    group: "Wording",
    name: "The AI heard “yes”, the words say “no”: never Confirmed",
    input: "“We don't want online payments.” The AI says it is required",
    expected: "Unclear: Client's wording says no",
    run: () => read(itemsOf("We don't want online payments.", [["payment", "S1", "online payments"]])[0]),
  },
  {
    id: "wording-maybe",
    group: "Wording",
    name: "“Maybe” is never Confirmed",
    input: "“Maybe we need a gallery.” The AI says it is required",
    expected: 'Unclear: Tentative ("maybe")',
    run: () => read(itemsOf("Maybe we need a gallery.", [["other", "S1", "need a gallery"]])[0]),
  },
  {
    id: "wording-vague",
    group: "Wording",
    name: "A vague word is asked about",
    input: "“We want a modern website.”",
    expected: "Unclear: Vague: “modern”",
    run: () => read(itemsOf("We want a modern website.", [["visual_style", "S1", "modern"]], [{ term: "modern", sentenceId: "S1" }])[0]),
  },
  {
    id: "correction-date",
    group: "Corrections",
    name: "A corrected date replaces the first one",
    input: "“Launch on 10 January. Actually, make it 20 January.”",
    expected: "S1 Replaced · S2 Confirmed",
    run: () => bySentence(itemsOf("Launch on 10 January. Actually, make it 20 January.", [["launch_date", "S1", "Launch on 10 January"], ["launch_date", "S2", "make it 20 January"]])),
  },
  {
    id: "correction-payment",
    group: "Corrections",
    name: "“Let’s start with COD” replaces online payments",
    input: "“We want online payments. Hmm, let's start with COD, online payments later.”",
    expected: "S1 Replaced · S2 Confirmed",
    run: () => bySentence(itemsOf("We want online payments. Hmm, let's start with COD, online payments later.", [["payment", "S1", "online payments"], ["payment", "S2", "let's start with COD"]])),
  },
  {
    id: "correction-only",
    group: "Corrections",
    name: "“Actually, cash on delivery only” replaces online payments",
    input: "“We want online payments. Actually, cash on delivery only.”",
    expected: "S1 Replaced · S2 Confirmed",
    run: () => bySentence(itemsOf("We want online payments. Actually, cash on delivery only.", [["payment", "S1", "online payments"], ["payment", "S2", "cash on delivery only"]])),
  },
  {
    id: "correction-add",
    group: "Corrections",
    name: "“Cash on delivery too” adds, and replaces nothing",
    input: "“We want online payments. Actually, cash on delivery too.”",
    expected: "S1 Confirmed · S2 Confirmed",
    run: () => bySentence(itemsOf("We want online payments. Actually, cash on delivery too.", [["payment", "S1", "online payments"], ["payment", "S2", "cash on delivery too"]])),
  },
  {
    id: "conflict",
    group: "Corrections",
    name: "Two different budgets: you pick, not the AI",
    input: "“Our budget is 20k. Our budget is 30k.”",
    expected: "1 choice for you",
    run: () => `${openConflicts(itemsOf("Our budget is 20k. Our budget is 30k.", [["budget", "S1", "Our budget is 20k"], ["budget", "S2", "Our budget is 30k"]])).length} choice for you`,
  },
  { id: "day-republic", group: "Holidays and dates", name: "A fixed holiday becomes a date", input: "“by Republic Day”, written on 28 Dec 2026", expected: "2027-01-26", run: () => day("by Republic Day") },
  { id: "day-newyear", group: "Holidays and dates", name: "The same in Hinglish", input: "“New Year se pehle”, written on 28 Dec 2026", expected: "2026-12-31", run: () => day("New Year se pehle") },
  {
    id: "day-diwali",
    group: "Holidays and dates",
    name: "Diwali moves every year, so the client is asked",
    input: "“by Diwali”",
    expected: "No date set · asks about “by Diwali”",
    run: () => `${day("by Diwali")} · asks about “${movingFestival("by Diwali")}”`,
  },
  { id: "day-other", group: "Holidays and dates", name: "Words that mean another day are not guessed at", input: "“2 weeks before Christmas”", expected: "No date set", run: () => day("2 weeks before Christmas") },
  {
    id: "reply-read",
    group: "Reply reading",
    name: "A client’s link reply is read by code",
    input: "Payment ✎ “Cash or UPI”, Pages ✓, Visual style ? Not sure",
    expected: "C1 change “Cash or UPI” · C2 confirm · U1 unsure",
    run: () => {
      const r = parseConfirmationReply(buildReplyText(LINK, MARKS, "Riya"));
      return r ? r.lines.map((l) => `${l.id} ${l.kind}${"note" in l && l.note ? ` “${l.note}”` : ""}`).join(" · ") : "Not read";
    },
  },
  {
    id: "reply-twice",
    group: "Reply reading",
    name: "The same link reply twice is applied once",
    input: "The reply above, pasted again",
    expected: "Already applied",
    run: () => {
      const text = buildReplyText(LINK, MARKS, "Riya");
      const r = parseConfirmationReply(text);
      return r && isAlreadyApplied(r, [text]) ? "Already applied" : "Applied again";
    },
  },
  {
    id: "reply-plain",
    group: "Reply reading",
    name: "An ordinary message is not taken for a link reply",
    input: "“Yes all correct, thanks!”",
    expected: "Not a link reply",
    run: () => (parseConfirmationReply("Yes all correct, thanks!") ? "Read as a link reply" : "Not a link reply"),
  },
  {
    id: "easier",
    group: "Reply reading",
    name: "Three vague answers: each question is easier",
    input: "Launch date: “not sure”, three times",
    expected: "3 options → 2 options → yes or no",
    run: () =>
      [1, 2, 3]
        .map((n) => easierQuestion("launch_date", n, "not sure", DAY))
        .map((e) => (e?.step === 3 ? "yes or no" : `${(e?.options.length ?? 1) - 1} options`))
        .join(" → "),
  },
  {
    id: "dedupe-shots",
    group: "Repeats",
    name: "Overlapping screenshots: repeated messages are dropped",
    input: "Screenshot 1 ends with “Only pickup for now”; screenshot 2 starts with it",
    expected: "3 messages kept of 4",
    run: () => {
      const shots = [["Need a website", "Only pickup for now"], ["Only pickup for now", "Cash is fine"]].map((s) => s.map((text) => ({ speaker: "client" as const, text })));
      return `${dedupeScreenshots(shots).flat().length} messages kept of ${shots.flat().length}`;
    },
  },
  {
    id: "dedupe-message",
    group: "Repeats",
    name: "A message pasted twice is read once",
    input: "“We need a website for our bakery.” pasted two times",
    expected: "We need a website for our bakery.",
    run: () => withoutRepeat("We need a website for our bakery.\n\nWe need a website for our bakery."),
  },
  {
    id: "dedupe-reply",
    group: "Repeats",
    name: "The same reply with other spacing is recognised",
    input: "“Just home and contact.” then “just  home and contact”",
    expected: "Already added",
    run: () => (isRepeatedReply("just  home and contact", ["Just home and contact."]) ? "Already added" : "Added again"),
  },
  {
    id: "mask",
    group: "Privacy",
    name: "Phone numbers and emails in text are hidden before sending",
    input: "“Call 98765 43210 or mail riya@example.com. Budget 80000-90000.”",
    expected: "Number hidden · email hidden · budget kept",
    run: () => {
      const text = "Call 98765 43210 or mail riya@example.com. Budget 80000-90000.";
      const sent = contactMask(text).hide(text);
      return [sent.includes("43210") ? "number sent" : "Number hidden", sent.includes("riya") ? "email sent" : "email hidden", sent.includes("80000-90000") ? "budget kept" : "budget hidden"].join(" · ");
    },
  },
  {
    id: "whatsapp",
    group: "Privacy",
    name: "A WhatsApp export is read in the browser",
    input: "Two messages, one “<Media omitted>” line",
    expected: "2 messages · 1 left out · names: Riya, Palak",
    run: () => {
      const chat = parseWhatsAppExport("28/12/26, 10:14 pm - Riya: Website chahiye\n28/12/26, 10:15 pm - Palak: By when?\n28/12/26, 10:16 pm - Riya: <Media omitted>");
      return chat ? `${chat.messages.length} messages · ${chat.skipped} left out · names: ${chat.names.join(", ")}` : "Not read";
    },
  },
];

/** Every check, run now. A check that breaks is a fail that says so, never a skipped row. */
export function runProofChecks(checks: readonly ProofCheck[] = PROOF_CHECKS): CheckResult[] {
  return checks.map(({ run, ...check }) => {
    let got: string;
    try {
      got = run();
    } catch (e) {
      got = `Stopped with an error: ${e instanceof Error ? e.message : "unknown"}`;
    }
    return { ...check, got, ok: got === check.expected };
  });
}
