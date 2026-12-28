"use client";

import { Check, CircleHelp, Pencil, type Icon } from "@/components/icons";
import { AgreedStamp } from "@/components/AgreedStamp";
import { AgreedBrief, ChangesToApprove } from "@/components/ConfirmChanges";
import { ConfirmSkeleton } from "@/components/Skeletons";
import { useEffect, useRef, useState, type FormEvent } from "react";
// prefetch={false} on every link here: a client on a phone shouldn't download the freelancer's app.
import Link from "next/link";
import { CopyButton } from "@/components/CopyButton";
import { btnPrimary, btnQuiet, btnSecondary, InfoTip, monoLabel, pageTitle, Pill, Wordmark, type Tone } from "@/components/ui";
import { confirmedCount } from "@/lib/agreed-stamp";
import { shownValue } from "@/lib/shown-value";
import { answersFrom, isTurnedOff, MAX_ANSWER_CHARS, REPLY_TTL_DAYS, reportSeen, sendAnswers } from "@/lib/confirm-send";
import {
  buildReplyText,
  cleanName,
  dayOf,
  decodePayload,
  isExpired,
  LINK_TTL_DAYS,
  linkFragment,
  MAX_CLIENT_NAME,
  NOT_A_SIGNATURE,
  NOT_SURE_YET,
  SAMPLE_FRAGMENT,
  senderNames,
  splitFragment,
  STATUS_ORDER,
  type ConfirmItem,
  type LaterLine,
  type ConfirmPayload,
  type ConfirmStatus,
  type Mark,
} from "@/lib/confirm-link";
import { noteSampleAnswered } from "@/lib/sample-link";

/**
 * /confirm#<payload>.<link id>: the client's side of the confirmation link.
 * No login. The brief comes from the link's fragment and never reaches our
 * server; "Send reply" stores only the client's answers, for up to 7 days.
 * When that can't work, the same reply is there to copy and send by hand.
 */

const TONE: Record<ConfirmStatus, Tone> = { Confirmed: "confirmed", Unclear: "unclear", Missing: "missing", OutOfScope: "out", Added: "added" };
const STATUS_WORD: Record<ConfirmStatus, string> = { Confirmed: "Confirmed", Unclear: "Unclear", Missing: "To be confirmed", OutOfScope: "Not included", Added: "Added by your freelancer" };

type Load = { state: "loading" } | { state: "empty" } | { state: "invalid" } | { state: "off" | "expired"; from?: string; title: string; payload?: undefined } | { state: "ready"; payload: ConfirmPayload; linkId: string | null; sample: boolean };

/** The bakery example's brief, for /confirm#sample. Loaded only then, so a real client's page stays small. */
async function openSample(): Promise<{ payload: ConfirmPayload | null; linkId: string | null }> {
  const [{ confirmationDemoLink }, { precomputedAnalysis }, { EXAMPLE_REQUEST }] = await Promise.all([
    import("@/lib/judge-demo"),
    import("@/lib/example-precomputed"),
    import("@/lib/example"),
  ]);
  const analysis = precomputedAnalysis(EXAMPLE_REQUEST);
  const fragment = analysis ? (linkFragment(await confirmationDemoLink(analysis, window.location.origin)) ?? "") : "";
  return { payload: await decodePayload(fragment), linkId: splitFragment(fragment).linkId };
}

/** "I'm a client" on the landing page: paste the freelancer's link, or see a sample. No login: the link holds the brief. */
export function ClientWelcome({ broken = false }: { broken?: boolean }) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  async function open(e: FormEvent) {
    e.preventDefault();
    const fragment = linkFragment(text);
    if (!fragment || !(await decodePayload(fragment))) {
      setError("That isn’t a complete BriefReady link. Copy the whole link from your freelancer’s message and paste it again.");
      return;
    }
    setError(null);
    window.location.hash = fragment;
  }
  return (
    <div data-client-welcome className="mx-auto flex w-full max-w-[640px] flex-1 flex-col px-5 pt-6 pb-16">
      <Link prefetch={false} href="/?new" aria-label="BriefReady home" className="self-start">
        <Wordmark />
      </Link>
      <div className="flex flex-col gap-6 pt-14">
        <div className="flex flex-col gap-3">
          <h1 className="font-serif font-normal tracking-[-0.02em] text-[40px] leading-[1.08] text-balance text-ink sm:text-[52px]">
            {broken ? "This link is incomplete" : "Check the brief your freelancer wrote"}
          </h1>
          <p className="text-[17px] leading-relaxed text-body">
            {broken
              ? "Part of it is missing, so the brief can’t open. Paste the whole link below, or ask your freelancer for a new one."
              : "See each point beside your own words, mark it correct or ask for a change, then send one reply back. No account or password."}
          </p>
        </div>
        <form onSubmit={(e) => void open(e)} className="flex flex-col gap-3 rounded-xl border border-line bg-white p-5 shadow-lg">
          <label htmlFor="client-link" className="text-[15px] font-semibold text-ink">
            Paste the link your freelancer sent you
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="client-link"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="https://…/confirm#…"
              autoComplete="off"
              aria-invalid={!!error}
              aria-describedby={error ? "client-link-error" : undefined}
              className="min-h-11 min-w-0 flex-1 rounded-[10px] border border-line-strong bg-field px-3 text-base text-ink"
            />
            <button type="submit" className={`${btnPrimary} px-5`} disabled={!text.trim()}>
              Open my brief
            </button>
          </div>
          {error && (
            <p id="client-link-error" role="alert" className="text-sm text-out-fg">
              {error}
            </p>
          )}
        </form>
        <p className="text-[15px] text-body">
          No link yet?{" "}
          <a href={`/confirm#${SAMPLE_FRAGMENT}`} data-client-sample className="font-medium text-ink underline underline-offset-4">
            See a sample brief as a client
          </a>
        </p>
      </div>
    </div>
  );
}

/** The link was turned off by the freelancer, or is older than a week: who to ask, and nothing of the brief. */
export function LinkClosed({ reason, from, title }: { reason: "off" | "expired"; from?: string; title: string }) {
  const { inSentence } = senderNames(from);
  return (
    <div data-link-closed={reason} className="mx-auto flex w-full max-w-[640px] flex-1 flex-col px-5 pt-6 pb-16">
      <Wordmark />
      <div role="status" className="flex flex-col gap-3 pt-14">
        <h1 className="font-serif font-normal tracking-[-0.02em] text-[40px] leading-[1.08] text-balance text-ink sm:text-[52px]">
          {reason === "off" ? `This link was turned off by ${inSentence}.` : "This link has expired."}
        </h1>
        <p className="text-[17px] leading-relaxed text-body">
          {reason === "expired" && `Links work for ${LINK_TTL_DAYS} days. `}
          Ask {inSentence} for a new link to “{title.replace(/[.\s]+$/, "")}”.
        </p>
      </div>
    </div>
  );
}

/** One point of the brief, in the client's terms: what was decided, their own words, and three answers to choose from. */
export function ItemCard({ item, mark, sender = "your freelancer", onMark }: { item: ConfirmItem; mark: Mark | undefined; sender?: string; onMark: (m: Mark | undefined) => void }) {
  const kind = mark?.kind;
  const border = kind === "confirm" ? "border-ok-dot/50" : kind === "change" ? "border-unclear-dot" : kind === "unsure" ? "border-missing" : "border-line";
  const choice = (k: "confirm" | "change" | "unsure", Icon: Icon, label: string, on: string) => (
    <button
      type="button"
      aria-pressed={kind === k}
      className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-2.5 text-[15px] font-medium whitespace-nowrap min-[420px]:px-4 disabled:cursor-default ${kind === k ? on : "border-line-strong bg-white text-ink hover:bg-field disabled:opacity-40"}`}
      onClick={() => onMark(kind === k ? undefined : k === "change" ? { kind: k, note: "" } : { kind: k })}
    >
      <Icon aria-hidden className="size-4 shrink-0" /> {label}
    </button>
  );
  return (
    <li data-confirm-item={item.id} className={`flex flex-col gap-2 rounded-xl border bg-white px-[18px] py-4 ${border}`}>
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <Pill tone={TONE[item.status]}>{item.status === "Added" ? `Added by ${sender}` : STATUS_WORD[item.status]}</Pill>
        <h2 className="min-w-0 text-[17px] font-semibold text-ink">{item.label}</h2>
      </div>
      {item.value && item.value !== item.label && item.value !== item.quote && <p className="text-[16px] text-body">{item.status === "Added" ? item.value : shownValue(item.label, item.value)}</p>}
      {item.status === "Unclear" && item.question && (
        <p className="text-[16px] text-body">
          {sender[0].toUpperCase() + sender.slice(1)} needs a bit more: {item.question}
        </p>
      )}
      {item.quote && <blockquote className="border-l-[3px] border-line-strong pl-3 text-[15px] text-muted">You said: “{item.quote}”</blockquote>}
      {/* "? Not sure" is a button of its own below. */}
      <AnswerOptions item={item} chosen={kind === "change" ? mark!.note : undefined} without={NOT_SURE_YET} onPick={(note) => onMark({ kind: "change", note })} />
      <div className="flex flex-wrap gap-2 pt-1" role="group" aria-label={item.label}>
        {choice("confirm", Check, "Correct", "border-ok-dot bg-ok-dot text-white")}
        {choice("change", Pencil, "Change", "border-unclear-dot bg-unclear-dot text-white")}
        {choice("unsure", CircleHelp, "Not sure", "border-missing-fg bg-missing-fg text-white")}
      </div>
      {kind === "change" && (
        <label className="flex flex-col gap-1 pt-1">
          <span className="text-sm text-muted">What should it be?</span>
          <textarea
            id={`note-${item.id}`}
            rows={2}
            autoFocus={!mark?.note}
            maxLength={MAX_ANSWER_CHARS}
            className={answerBox}
            placeholder="Write it in your own words"
            value={mark?.note ?? ""}
            onChange={(e) => onMark({ kind: "change", note: e.target.value })}
          />
        </label>
      )}
    </li>
  );
}

/** An easier question's answers, to tap. Tapping writes the words into the answer, where they can still be changed. */
function AnswerOptions({ item, chosen, without, onPick }: { item: ConfirmItem; chosen: string | undefined; without?: string; onPick: (note: string) => void }) {
  const options = Array.isArray(item.options) ? item.options.filter((o) => typeof o === "string" && o !== without) : [];
  if (options.length === 0) return null;
  return (
    <div data-answer-options role="group" aria-label={`Answers for ${item.label}`} className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button key={o} type="button" aria-pressed={chosen === o} className={`min-h-11 rounded-full border px-4 text-left text-[15px] font-medium ${chosen === o ? "border-ink bg-ink text-white" : "border-line-strong bg-white text-ink hover:bg-field"}`} onClick={() => onPick(o)}>
          {o}
        </button>
      ))}
    </div>
  );
}

const answerBox = "w-full rounded-[10px] border border-line-strong bg-white px-3 py-2.5 text-base text-ink placeholder:text-missing";

/** What this agreement leaves out: ruled out, to mark like any other point, and put off for later, to read. */
export function NotIncluded({ out, later, marks, sender, onMark }: { out: readonly ConfirmItem[]; later: readonly LaterLine[]; marks: Marks; sender: string; onMark: (id: string, m: Mark | undefined) => void }) {
  if (out.length + later.length === 0) return null;
  return (
    <section data-not-included aria-labelledby="not-included-heading" className="flex flex-col gap-3 border-dashed border-line-strong max-[519px]:border-t max-[519px]:pt-4 min-[520px]:rounded-xl min-[520px]:border min-[520px]:p-4">
      <div className="flex flex-col gap-0.5 min-[520px]:px-1">
        <h2 id="not-included-heading" className="text-[17px] font-semibold text-ink">
          Not included in this agreement
        </h2>
        <p className="text-[15px] text-muted">If you need any of this now, tell {sender} before you agree.</p>
      </div>
      {out.length > 0 && (
        <ul className="flex flex-col gap-3">
          {out.map((item) => (
            <ItemCard key={item.id} item={item} mark={marks[item.id]} sender={sender} onMark={(m) => onMark(item.id, m)} />
          ))}
        </ul>
      )}
      {later.length > 0 && (
        <ul className="flex flex-col divide-y divide-line-soft rounded-xl border border-line bg-white px-[18px]">
          {later.map((l, i) => (
            <li key={i} data-later className="flex flex-col gap-1.5 py-3">
              <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <Pill tone="later">For later</Pill>
                <span className="min-w-0 text-[17px] font-semibold text-ink">{l.label}</span>
              </span>
              {l.quote && <blockquote className="border-l-[3px] border-line-strong pl-3 text-[15px] text-muted">You said: “{l.quote}”</blockquote>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** What was never mentioned: each open question with a box for the answer. */
export function QuestionsCard({ items, marks, sender, onMark }: { items: readonly ConfirmItem[]; marks: Marks; sender: string; onMark: (id: string, m: Mark | undefined) => void }) {
  return (
    <section data-questions aria-labelledby="questions-heading" className="flex flex-col gap-4 rounded-xl border border-line bg-white px-[18px] py-4">
      <h2 id="questions-heading" className="text-[17px] font-semibold text-ink">
        {sender[0].toUpperCase() + sender.slice(1)} has {items.length === 1 ? "1 question" : `${items.length} questions`}
      </h2>
      <ol className="flex flex-col gap-4">
        {items.map((item, i) => {
          const mark = marks[item.id];
          return (
            <li key={item.id} data-confirm-item={item.id} className="flex flex-col gap-2">
              <label className="flex flex-col gap-1.5">
                <span className="text-[13px] text-muted">{item.label} · To be confirmed</span>
                <span className="text-[16px] text-body">
                  {i + 1}. {item.question ?? "Anything to add?"}
                </span>
                <textarea
                  rows={2}
                  maxLength={MAX_ANSWER_CHARS}
                  className={answerBox}
                  placeholder={item.options?.length ? "Pick one below, or write your own" : "Your answer (optional)"}
                  value={mark?.kind === "answer" ? mark.note : ""}
                  onChange={(e) => onMark(item.id, e.target.value ? { kind: "answer", note: e.target.value } : undefined)}
                />
              </label>
              <AnswerOptions item={item} chosen={mark?.kind === "answer" ? mark.note : undefined} onPick={(note) => onMark(item.id, { kind: "answer", note })} />
            </li>
          );
        })}
      </ol>
    </section>
  );
}

type Marks = Record<string, Mark | undefined>;
/** `copy`: the reply couldn't be delivered (or the link can't deliver), so the client sends the text themselves. */
type Sending = "no" | "sending" | "sent" | "copy";

/** The counts the client sees beside the button. */
export function replyCounts(items: readonly ConfirmItem[], marks: Marks) {
  const kinds = items.filter((i) => i.status !== "Missing").map((i) => marks[i.id]?.kind);
  return {
    correct: kinds.filter((k) => k === "confirm").length,
    change: kinds.filter((k) => k === "change").length,
    unsure: kinds.filter((k) => k === "unsure").length,
    left: kinds.filter((k) => !k).length,
    answers: items.filter((i) => i.status === "Missing" && marks[i.id]).length,
  };
}

/** "Your reply": counts and one button; then "Sent", or the text to copy when it couldn't be delivered. Never a dead end. */
export function ReplyPanel({
  payload,
  marks,
  state,
  sentAt = null,
  justSent = false,
  sample = false,
  name = "",
  onName,
  onSend,
  onEdit,
  onRest,
}: {
  payload: ConfirmPayload;
  marks: Marks;
  state: Sending;
  /** When the reply went out. */
  sentAt?: string | null;
  /** Sent a moment ago, not on an earlier visit. */
  justSent?: boolean;
  sample?: boolean;
  /** The client's own name: needed before the reply can go. */
  name?: string;
  onName?: (name: string) => void;
  onSend: () => void;
  onEdit: () => void;
  /** Marks every item not answered yet as correct. */
  onRest: () => void;
}) {
  const { full, inSentence } = senderNames(payload.from);
  const counts = replyCounts(payload.items, marks);
  // Changes to approve: the counts, the words and the text are about those alone.
  const asked = payload.changes;
  const text = buildReplyText(asked ? { h: payload.h, items: asked.map(({ id, label }) => ({ id, label, status: "Confirmed" })) } : payload, marks, name);
  const kinds = asked?.map((c) => marks[c.id]?.kind) ?? [];
  const nothing = answersFrom(marks).length === 0 && counts.change === 0;
  const copy = (
    <div data-reply className="flex flex-col gap-3">
      <textarea readOnly aria-label="Your reply as text" rows={Math.min(9, text.split("\n").length + 1)} value={text} onFocus={(e) => e.currentTarget.select()} className="w-full rounded-[10px] border border-line-strong bg-field p-3 text-[13px] text-ink" />
      <div className="flex flex-wrap items-center gap-2">
        <CopyButton label="Copy reply" getText={() => text} />
        <a className={btnSecondary} href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">
          Send on WhatsApp
        </a>
      </div>
    </div>
  );
  return (
    <section data-reply-panel={state} aria-labelledby="your-reply" className="flex flex-col gap-3.5 rounded-xl border border-line bg-white px-[18px] py-[18px]">
      <h2 id="your-reply" className={`${monoLabel} text-muted`}>
        Your reply
      </h2>
      {state === "sent" ? (
        <>
          {/* Only when they agreed to everything: a change still needs the freelancer's yes. */}
          {!asked && counts.correct > 0 && counts.change + counts.unsure + counts.left === 0 && (
            <p className="px-1 py-1.5">
              <AgreedStamp animate={justSent} parts={[...(cleanName(name) ? [cleanName(name)] : []), ...(sentAt ? [dayOf(sentAt)] : []), confirmedCount(counts.correct, counts.correct)]} />
            </p>
          )}
          <div role="status" className="flex flex-col gap-1.5 rounded-[10px] bg-ok-bg px-3.5 py-3 text-ok-fg">
            <p className="text-lg font-semibold">Sent. Thank you.</p>
            <p className="text-[15px]">{full === "Your freelancer" ? full : inSentence} will see your {asked ? "answer" : "reply"} in BriefReady.</p>
          </div>
          {sample && (
            <Link prefetch={false} href="/?demo=confirmation" className={btnPrimary}>
              See your freelancer’s side <span aria-hidden>→</span>
            </Link>
          )}
          {/* An approval is used the moment it arrives, so it isn't taken back here. */}
          {asked ? (
            <p className="text-sm text-body">Changed your mind? Message {inSentence} directly.</p>
          ) : (
            <button type="button" className={btnSecondary} onClick={onEdit}>
              Edit my reply
            </button>
          )}
          <details>
            <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-medium text-ink pointer-fine:min-h-9 pointer-fine:py-1.5">Also copy as text (for WhatsApp)</summary>
            <div className="pt-2">{copy}</div>
          </details>
        </>
      ) : state === "copy" ? (
        <>
          <p role="alert" className="rounded-[10px] bg-unclear-bg px-3.5 py-3 text-[15px] text-unclear-fg">
            One more step: we couldn’t deliver this from here. Copy your reply and send it to {inSentence} yourself. Nothing you marked is lost.
          </p>
          {copy}
          {sample && (
            <p className="text-sm text-body">
              To see your freelancer’s side, copy the reply,{" "}
              <Link prefetch={false} href="/?demo=confirmation" className="font-medium text-ink underline underline-offset-2">
                open the bakery brief
              </Link>{" "}
              and paste it there.
            </p>
          )}
          <button type="button" className={btnSecondary} onClick={onSend}>
            Try sending again
          </button>
          <button type="button" className={`${btnQuiet} self-start`} onClick={onEdit}>
            Edit my reply
          </button>
        </>
      ) : (
        <>
          <p data-counts className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[16px] text-muted">
            {asked ? (
              <>
                <Count n={kinds.filter((k) => k === "confirm").length} label="approved" />
                <Count n={kinds.filter((k) => k === "unsure").length} label="not now" />
                <Count n={kinds.filter((k) => !k).length} label="left" />
              </>
            ) : (
              <>
                <Count n={counts.correct} label="correct" />
                <Count n={counts.change} label="to change" />
                {counts.unsure > 0 && <Count n={counts.unsure} label="not sure" />}
                <Count n={counts.left} label="left" />
              </>
            )}
          </p>
          <label className="flex flex-col gap-1.5">
            <span className="text-[15px] font-medium text-ink">Your name</span>
            <input
              id="client-name"
              value={name}
              maxLength={MAX_CLIENT_NAME}
              autoComplete="name"
              placeholder="e.g. Riya Sharma"
              aria-describedby="not-a-signature"
              disabled={state === "sending"}
              onChange={(e) => onName?.(e.target.value)}
              className="min-h-11 w-full rounded-[10px] border border-line-strong bg-white px-3 text-base text-ink placeholder:text-missing"
            />
          </label>
          <button type="button" className={`${btnPrimary} min-h-11 w-full pointer-fine:min-h-11`} disabled={nothing || state === "sending"} onClick={onSend}>
            {state === "sending" ? "Sending…" : `Send ${asked ? "my answer" : "reply"} to ${inSentence}`}
          </button>
          <p id="not-a-signature" className="text-sm leading-relaxed text-body">
            {NOT_A_SIGNATURE}
          </p>
          {!asked && counts.left > 0 && (
            <button type="button" className={`${btnQuiet} self-start px-0`} disabled={state === "sending"} onClick={onRest}>
              Mark the {counts.left === payload.items.filter((i) => i.status !== "Missing").length ? "points" : "rest"} correct
            </button>
          )}
          <p className="text-sm leading-relaxed text-muted">
            {asked ? "What you approve becomes part of the brief you agreed to. “Not now” changes nothing." : `Points you skip are sent as “not answered”. Nothing changes until ${inSentence} accepts it.`}
          </p>
        </>
      )}
    </section>
  );
}

const Count = ({ n, label }: { n: number; label: string }) => (
  <span>
    <b className="text-[22px] font-semibold text-ink">{n}</b> {label}
  </span>
);

/** Marks survive a refresh in this tab (WhatsApp's browser reloads easily); gone when the tab closes. */
const saveKey = (p: ConfirmPayload, linkId: string | null) => `briefready:reply:${p.h}:${linkId ?? ""}`;
function readSaved(key: string): { marks: Marks; sent: boolean; sentAt: string | null; name: string } {
  try {
    const v = JSON.parse(window.sessionStorage.getItem(key) ?? "null") as { marks?: Marks; sent?: boolean; sentAt?: string; name?: string } | null;
    return { marks: v?.marks && typeof v.marks === "object" ? v.marks : {}, sent: v?.sent === true, sentAt: typeof v?.sentAt === "string" ? v.sentAt : null, name: typeof v?.name === "string" ? v.name : "" };
  } catch {
    return { marks: {}, sent: false, sentAt: null, name: "" };
  }
}

export default function ConfirmPage() {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [marks, setMarks] = useState<Marks>({});
  const [sending, setSending] = useState<Sending>("no");
  const [sentAt, setSentAt] = useState<string | null>(null);
  const [justSent, setJustSent] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  // A second click before React re-renders the disabled button must not send twice.
  const busy = useRef(false);

  useEffect(() => {
    let cancelled = false;
    const read = async () => {
      const fragment = window.location.hash.replace(/^#/, "");
      const sample = fragment === SAMPLE_FRAGMENT;
      const opened = !fragment ? null : sample ? await openSample() : { payload: await decodePayload(fragment), linkId: splitFragment(fragment).linkId };
      if (cancelled) return;
      const payload = opened?.payload;
      const linkId = opened?.linkId ?? null;
      const closed = !payload ? null : isExpired(payload) ? "expired" : linkId && !sample && (await isTurnedOff(linkId)) ? "off" : null;
      if (cancelled) return;
      if (payload && closed) {
        window.scrollTo({ top: 0 });
        return setLoad({ state: closed, title: payload.title, ...(payload.from && { from: payload.from }) });
      }
      const saved = payload ? readSaved(saveKey(payload, linkId)) : { marks: {}, sent: false, sentAt: null, name: "" };
      // The freelancer's own look ("Open as client") and the sample are not the client opening it.
      if (payload && linkId && !sample && !new URLSearchParams(window.location.search).has("preview")) void reportSeen(linkId);
      setMarks(saved.marks);
      setName(saved.name);
      setSending(saved.sent ? "sent" : "no");
      setSentAt(saved.sentAt);
      setJustSent(false);
      setError(null);
      setLoad(!fragment ? { state: "empty" } : payload ? { state: "ready", payload, linkId, sample } : { state: "invalid" });
      window.scrollTo({ top: 0 });
    };
    const onHash = () => void read();
    onHash();
    window.addEventListener("hashchange", onHash);
    return () => {
      cancelled = true;
      window.removeEventListener("hashchange", onHash);
    };
  }, []);

  useEffect(() => {
    if (load.state !== "ready") return;
    try {
      window.sessionStorage.setItem(saveKey(load.payload, load.linkId), JSON.stringify({ marks, name, sent: sending === "sent", ...(sentAt && { sentAt }) }));
    } catch {
      // Storage blocked: a refresh starts over, nothing else is affected.
    }
  }, [load, marks, sending, sentAt, name]);

  if (load.state === "loading") return <ConfirmSkeleton />;
  if (load.state === "off" || load.state === "expired") return <LinkClosed reason={load.state} from={load.from} title={load.title} />;
  if (load.state !== "ready") return <ClientWelcome key={load.state} broken={load.state === "invalid"} />;

  const { payload, linkId, sample } = load;
  const { full, inSentence } = senderNames(payload.from);
  const points = STATUS_ORDER.filter((s) => s !== "Missing").flatMap((s) => payload.items.filter((i) => i.status === s));
  const questions = payload.items.filter((i) => i.status === "Missing");
  const setMark = (id: string, m: Mark | undefined) => {
    setError(null);
    setMarks((prev) => ({ ...prev, [id]: m }));
  };

  async function send() {
    if (busy.current) return;
    const blank = points.find((i) => {
      const m = marks[i.id];
      return m?.kind === "change" && !m.note.trim();
    });
    if (blank) {
      setError(`Write what should change for “${blank.label}”, or pick another answer.`);
      document.getElementById(`note-${blank.id}`)?.focus();
      return;
    }
    const open = payload.changes?.find((c) => !marks[c.id]);
    if (open) {
      setError(`Choose Approve or Not now for “${open.label}”.`);
      return;
    }
    const by = cleanName(name);
    if (!by) {
      setError(`Write your name first, so ${inSentence} knows who confirmed.`);
      document.getElementById("client-name")?.focus();
      return;
    }
    if (!linkId) return setSending("copy");
    busy.current = true;
    setSending("sending");
    const result = await sendAnswers({ linkId, version: payload.h, answers: answersFrom(marks), name: by });
    busy.current = false;
    // Turned off while the page was open: nothing was stored, and the page says why.
    if (!result.ok && result.off) return setLoad({ state: "off", title: payload.title, ...(payload.from && { from: payload.from }) });
    if (result.ok) noteSampleAnswered(linkId);
    setJustSent(result.ok);
    if (result.ok) setSentAt(new Date().toISOString());
    setSending(result.ok ? "sent" : "copy");
  }

  return (
    <>
      <header className="border-b border-line bg-white">
        <div className="flex min-h-14 items-center justify-between gap-3 px-5">
          <Wordmark />
          <span className="text-[15px] text-muted">No account needed</span>
        </div>
      </header>
      <div className="mx-auto grid w-full max-w-[1160px] items-start gap-x-6 gap-y-5 px-5 pt-6 pb-16 break-words lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-col gap-2">
            {sample && (
              <p data-sample-note className="mb-2 rounded-xl bg-selected px-4 py-2.5 text-sm text-body">
                Sample: this is what a bakery owner sees when their freelancer shares the brief. Mark a few points and send it.
              </p>
            )}
            <p className="text-[15px] text-muted">{full} sent you this</p>
            <h1 className={`${pageTitle} text-[42px] leading-[1.05]`}>{payload.changes ? "Something new to approve" : "Is this what we agreed?"}</h1>
            <p className="text-[17px] leading-relaxed text-body">
              {payload.title.replace(/[.\s]+$/, "")}.{" "}
              {payload.changes ? (
                <>
                  You agreed to this brief on {dayOf(payload.agreed!.at)}. Since then you asked for {payload.changes.length === 1 ? "something" : `${payload.changes.length} things`} outside it. Approve {payload.changes.length === 1 ? "it" : "each one"}, or pick Not now.
                </>
              ) : (
                <>
              Each point shows what you said. Mark it correct, or tell {inSentence} what to change. Takes about 2 minutes.
                </>
              )}
            </p>
            {payload.trimmed && <p className="text-sm text-unclear-fg">Some long quotes were shortened (…).</p>}
          </div>
          {payload.changes ? (
            <>
              <ChangesToApprove payload={payload} marks={marks} disabled={sending !== "no"} onMark={setMark} />
              <AgreedBrief payload={payload} />
            </>
          ) : (
          <fieldset disabled={sending !== "no"} className="flex min-w-0 flex-col gap-4">
            <legend className="sr-only">Your answers</legend>
            <ul className="flex flex-col gap-4">
              {points
                .filter((i) => i.status !== "OutOfScope")
                .map((item) => (
                  <ItemCard key={item.id} item={item} mark={marks[item.id]} sender={inSentence} onMark={(m) => setMark(item.id, m)} />
                ))}
            </ul>
            <NotIncluded out={points.filter((i) => i.status === "OutOfScope")} later={payload.later ?? []} marks={marks} sender={inSentence} onMark={setMark} />
            {questions.length > 0 && <QuestionsCard items={questions} marks={marks} sender={inSentence} onMark={setMark} />}
          </fieldset>
          )}
        </div>
        <aside className="flex min-w-0 flex-col gap-3 lg:sticky lg:top-6">
          <ReplyPanel
            payload={payload}
            marks={marks}
            state={sending}
            sentAt={sentAt}
            justSent={justSent}
            sample={sample}
            name={name}
            onName={(value) => {
              setError(null);
              setName(value);
            }}
            onSend={() => void send()}
            onEdit={() => setSending("no")}
            onRest={() => setMarks((prev) => ({ ...prev, ...Object.fromEntries(points.filter((i) => !prev[i.id]).map((i) => [i.id, { kind: "confirm" } as Mark])) }))}
          />
          {error && (
            <p role="alert" data-send-error className="rounded-[10px] bg-out-bg px-3.5 py-3 text-[15px] text-out-fg">
              {error}
            </p>
          )}
          <div className="flex items-start gap-1 px-1 text-sm leading-relaxed text-muted">
            <p>We keep your name and reply for up to {REPLY_TTL_DAYS} days.</p>
            <InfoTip label="What is kept">
              The summary is inside this link, not stored on our server. Only your name, your reply and the time you first opened this are kept, for up to {REPLY_TTL_DAYS} days, so {inSentence} can read them.
            </InfoTip>
          </div>
          <p className="px-1 text-sm">
            <Link prefetch={false} href="/?new" className="text-ink underline underline-offset-2">
              What is BriefReady?
            </Link>
          </p>
        </aside>
      </div>
    </>
  );
}
