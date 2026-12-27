import type { ChecklistDecision } from "./checklist";
import { isDelegatedReason, isLeftToYouReason } from "./clause";
import { NOT_SURE_YET } from "./confirm-link";
import { decisionName } from "./copy";
import { movingFestival } from "./holidays";
import type { ProjectType } from "./project-type";
import type { Question } from "./questions";
import type { Proposal, ReplyState } from "./reply";
import { PAYMENT_METHOD_MISSING } from "./status";
import { STYLE_OPTIONS } from "./style";

/**
 * A client who answers "not sure" gets an easier question next time, never
 * the same one: first a few concrete options, then two, then a yes or no.
 * After three easier questions the point stays open and says so. Code only,
 * and only the question changes: an option is the client's answer once they
 * choose it, and goes through the same checks as any answer.
 */

export interface Easier {
  /** 1: options, 2: two choices, 3: yes or no. 4: asked three times, still open. */
  step: 1 | 2 | 3 | 4;
  /** Offered as buttons on the client's page: what each one sends. */
  options: string[];
  text: string;
}

/** A question the client was vague about before. Kept beside it, so the client's page can offer the options. */
export type EasierQuestion = Question & { easier?: Easier };
export const easierOf = (q: Question | undefined): Easier | undefined => (q as EasierQuestion | undefined)?.easier;

export { NOT_SURE_YET };
export const STILL_OPEN = "Asked 3 easier ways, still open";

/** Each option, and the client's words that point at it: those options come first. */
type Option = [text: string, hint?: RegExp];

const OPTIONS: Partial<Record<ChecklistDecision, Option[]>> = {
  visual_style: [
    [STYLE_OPTIONS[0], /modern|simple|minimal|clean|sleek|professional/i],
    [STYLE_OPTIONS[1], /warm|soft|friendly|cosy|cozy|homely|pastel|traditional/i],
    [STYLE_OPTIONS[2], /bold|bright|colou?r|fun|vibrant|loud/i],
  ],
  colours: [
    ["Soft pastel colours", /soft|light|pastel|green|pink/i],
    ["Warm earthy colours", /warm|earth|brown|orange|natural/i],
    ["Bold bright colours", /bold|bright|vibrant|red|yellow/i],
    ["Black and white", /black|white|simple|classic/i],
  ],
  payment: [
    ["Cash on delivery", /cash|cod/i],
    ["UPI", /upi|gpay|phonepe|paytm/i],
    ["Cards and UPI", /card|online/i],
  ],
  order_handling: [
    ["Orders by WhatsApp", /whats ?app|message/i],
    ["Orders by email", /mail/i],
    ["Orders on an admin page", /admin|page|dashboard/i],
  ],
  content_owner: [
    ["I will send the photos and text", /\bi\b|we|me|us/i],
    ["You write the text, I will send the photos", /text|write/i],
  ],
  platforms: [
    ["Android", /android/i],
    ["iPhone (iOS)", /iphone|ios|apple/i],
    ["Android and iPhone", /both/i],
  ],
  user_accounts: [
    ["Sign up with phone number", /phone|number|otp/i],
    ["Sign up with Google", /google|mail/i],
    ["No sign-up needed", /no|without/i],
  ],
  offline_mode: [
    ["Online only is fine", /online|internet/i],
    ["It must work offline", /offline|without/i],
  ],
  logo_deliverables: [
    ["Main logo and icon", /icon|main/i],
    ["Main logo only", /only|one/i],
    ["Main logo, icon and a black and white version", /all|black|every/i],
  ],
  file_formats: [
    ["PNG and SVG", /png|svg/i],
    ["PNG and PDF", /pdf|print/i],
    ["PNG, SVG, PDF and AI", /all|every/i],
  ],
  revision_rounds: [["2 rounds of changes"], ["3 rounds of changes"], ["1 round of changes"]],
};

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const SEASONS: [RegExp, number][] = [
  [/\bsummer\b|\bgarmi/i, 3],
  [/\bmonsoon\b|\brainy\b/i, 6],
  [/\bwinter\b|\bsardi/i, 10],
];
const DAY = 24 * 60 * 60 * 1000;

/** The first mid-month and month-end at least two weeks away, and the end of the month after; from the month or season they named, if any. */
export function launchOptions(asked: Date, said: string): string[] {
  const named = MONTHS.findIndex((m) => new RegExp(`\\b${m.slice(0, 3)}(?:${m.slice(3)})?\\b`, "i").test(said));
  const next = /\bnext month\b|\bagle mah?ine\b/i.test(said) ? (asked.getMonth() + 1) % 12 : null;
  const from = named >= 0 ? named : next !== null ? next : (SEASONS.find(([re]) => re.test(said))?.[1] ?? null);
  const at = { y: asked.getFullYear(), m: asked.getMonth() };
  if (from !== null) {
    if (from < at.m) at.y++;
    at.m = from;
  }
  const out: { m: number; text: string }[] = [];
  for (let k = 0; out.length < 2; k++) {
    const month = at.m + k;
    const name = MONTHS[month % 12];
    if (new Date(at.y, month, 15).getTime() - asked.getTime() >= 14 * DAY) out.push({ m: month, text: `15 ${name}` });
    if (out.length < 2 && new Date(at.y, month + 1, 0).getTime() - asked.getTime() >= 14 * DAY) out.push({ m: month, text: `End of ${name}` });
  }
  return [...out.map((o) => o.text), `End of ${MONTHS[(out[1].m + 1) % 12]}`];
}

function optionsFor(decision: ChecklistDecision, said: string, asked: Date, suggested: string | null): string[] | null {
  if (decision === "launch_date") return launchOptions(asked, said);
  if (decision === "pages") return [...new Set([suggested ?? "Home, About, Contact", "Home, About, Services, Contact", "Home, Gallery, Contact"])];
  const all = OPTIONS[decision];
  if (!all) return null;
  const fits = (o: Option) => (o[1]?.test(said) ? 0 : 1);
  return [...all].sort((a, b) => fits(a) - fits(b)).map((o) => o[0]);
}

const list = (options: readonly string[]) => `${options.slice(0, -1).join("; ")}; or ${options.at(-1)}`;
/** "the launch date", "the colours". */
const topicOf = (decision: ChecklistDecision) => `the ${decisionName(decision).toLowerCase()}`;

/** "Yes, end of January": the whole answer, so it is clear on its own when it comes back. Names keep their capital. */
const yes = (pick: string) => `Yes, ${/^(?:Android|Home)\b/.test(pick) ? pick : pick.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())}`;

/** The question for the `times`-th vague answer in a row, or null when this decision has no options to offer. */
export function easierQuestion(decision: ChecklistDecision, times: number, said: string, asked: Date, suggested: string | null = null): Easier | null {
  const options = optionsFor(decision, said, asked, suggested);
  if (!options || times < 1) return null;
  const topic = topicOf(decision);
  if (times === 1) return { step: 1, options: [...options, NOT_SURE_YET], text: `For ${topic}, which is closest: ${list([...options, "not sure yet"])}?` };
  if (times === 2 && options.length > 1) return { step: 2, options: [options[0], options[1], NOT_SURE_YET], text: `To make it simpler, for ${topic}: ${options[0]}, or ${options[1]}?` };
  // A date gets the later of the two: the safer one to promise.
  const pick = decision === "launch_date" ? options[1] : options[0];
  const text = `For ${topic}, shall we plan for this: ${pick}? A yes or no is enough.`;
  return times <= 3 ? { step: 3, options: [yes(pick), NOT_SURE_YET], text } : { step: 4, options: [], text };
}

/** Left to you, a condition, a decision being reopened, a missing method, a festival: each has its own, better question. */
const OWN_QUESTION = (p: Proposal) =>
  p.kind === "later" || p.kind === "reopens" || p.kind === "confirms" || !!p.narrows?.length || !!p.passages?.some((x) => x.part) ||
  (p.decision === "launch_date" && !!p.parsedDate) ||
  p.reasons.some((r) => isDelegatedReason(r) || r === "conditional" || r.startsWith("condition: ") || r === "reopened" || r === PAYMENT_METHOD_MISSING || r === "weak negative, not an exclusion") ||
  (p.reasons.includes("no concrete date") && !!movingFestival(p.quote));

const isVague = (p: Proposal) => p.status !== "Clear" && !p.settledByYou && !p.decidedValue;

/** One reply to one link, however often the client edited and sent it again, is one answer. */
const LINK_VERSION = /BriefReady\s*confirmation\D{0,12}v\s*([0-9a-f]{8})\b/i;
const askedIn = (state: Pick<ReplyState, "texts">, round: number) => LINK_VERSION.exec(state.texts[round - 1] ?? "")?.[1]?.toLowerCase() ?? String(round);

/** How often the client was vague about a decision, and their latest words about it. */
function vagueAnswers(decision: ChecklistDecision, state: ReplyState): { times: number; said: string; round: number } | null {
  const about = state.proposals.filter((p) => p.decision === decision && (p.state === "accepted" || p.state === "kept_open"));
  const last = about.at(-1);
  if (last && OWN_QUESTION(last)) return null;
  const vague = about.filter((p) => isVague(p) && !OWN_QUESTION(p));
  const unsure = (state.unsure ?? []).filter((u) => u.decision === decision);
  const rounds = [...vague.map((p) => p.round), ...unsure.map((u) => u.round)];
  if (rounds.length === 0) return null;
  const times = new Set(rounds.map((r) => askedIn(state, r))).size;
  // A first "no idea" is yours to decide, or to answer with a suggestion; after that the options help more.
  if (times === 1 && last?.reasons.some(isLeftToYouReason)) return null;
  return { times, said: vague.map((p) => p.quote).join(" "), round: Math.max(...rounds) };
}

/** "Easier question 2 of 3", beside the question on Review. */
export const easierTag = (e: Easier) => (e.step === 4 ? STILL_OPEN : `Easier question ${e.step} of 3`);

/** The open questions, made easier where the client's own answers stayed vague. The brief itself doesn't change. */
export function withEasierQuestions(questions: readonly Question[], state: ReplyState, type: ProjectType, suggest: (d: ChecklistDecision) => string | null): Question[] {
  return questions.map((q): Question => {
    if (!q.decision || q.answeredIn || q.kind === "conflict") return q;
    const past = vagueAnswers(q.decision, state);
    if (!past) return q;
    const sent = state.times?.[past.round - 1];
    // An app's or a logo's pages question doesn't exist; a website's suggestion is for its own business.
    const easier = easierQuestion(q.decision, past.times, past.said, sent ? new Date(sent) : new Date(), type === "website" ? suggest(q.decision) : null);
    if (!easier) return q;
    const next: EasierQuestion = { ...q, text: easier.text, easier, ...(easier.step === 4 ? { defaultIncluded: false } : { defaultIncluded: true }) };
    return next;
  });
}

/** What the question becomes if this vague answer is kept open: shown on its card before you choose. */
export function nextQuestion(p: Proposal, state: ReplyState, suggested: string | null): Easier | null {
  if (!isVague(p)) return null;
  const after = { ...state, proposals: [...state.proposals.filter((x) => x.id !== p.id), { ...p, state: "kept_open" as const }] };
  const past = vagueAnswers(p.decision, after);
  if (!past) return null;
  const sent = state.times?.[past.round - 1];
  return easierQuestion(p.decision, past.times, past.said, sent ? new Date(sent) : new Date(), suggested);
}
