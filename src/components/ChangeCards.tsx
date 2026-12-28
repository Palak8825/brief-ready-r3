"use client";

import { proposalCardId } from "@/components/ClientMessage";
import { CopyButton } from "@/components/CopyButton";
import { EmailLink } from "@/components/EmailLink";
import { Check, Clock, Info, Pencil, X, type Icon } from "@/components/icons";
import { btnMuted, btnPrimary, btnQuiet, btnSecondary, card, monoLabel, Pill, type Tone } from "@/components/ui";
import { useState } from "react";
import { changesBudget, readTerms, waitingForYou, type ChangeClass, type ChangeTerms, type ChangeView } from "@/lib/changes";
import { dayOf, MAX_CHANGE_NOTE, termsLine, type AgreedVersion } from "@/lib/confirm-link";

/**
 * After the agreement: what the client asks for next, each measured against
 * the words they agreed to. You set the terms; they approve on their link.
 */

export interface ChangeActions {
  /** Makes the link with this change, and any other still waiting. */
  onSend: (id: string, terms: ChangeTerms) => Promise<void>;
  onDraft: (id: string, terms: ChangeTerms) => void;
  onFree: (id: string) => void;
  onDecline: (id: string) => void;
  onBringBack: (id: string) => void;
  /** A line that only mentions an amount or a date: a request after all, or nothing to do. */
  onRaise: (id: string) => void;
  onDismiss: (id: string) => void;
  /** Turns the link off first. Resolves with a line when that failed. */
  onWithdraw: (id: string) => Promise<string | void>;
}

/** The link out with the client now: one message for everything on it. */
export interface ChangeMessage {
  url: string;
  message: string;
  subject: string;
  /** "Change 1 and 2". */
  numbers: string;
  until: string;
  seen: boolean;
}

export interface ChangesPanel extends ChangeActions {
  views: readonly ChangeView[];
  agreed: AgreedVersion;
  message: ChangeMessage | null;
  /** The client's answer just came in: "Meera approved change 1". */
  news: string | null;
  /** A line nothing was matched to is a request after all. */
  onRequest: (sentenceId: string) => void;
}

const KIND: Record<Exclude<ChangeClass, "same">, { tone: Tone; pill: string; icon?: Icon }> = {
  change: { tone: "out", pill: "Change to something agreed", icon: Pencil },
  new: { tone: "added", pill: "New, not in the agreement" },
  out: { tone: "out", pill: "Was ruled out" },
  later: { tone: "later", pill: "Was put off for later" },
};

const field = "min-h-11 w-full rounded-[10px] border border-line-strong bg-white px-3 text-base text-ink placeholder:text-missing pointer-fine:min-h-9 pointer-fine:text-[15px]";

function Signed({ v, agreed }: { v: ChangeView; agreed: AgreedVersion }) {
  const who = agreed.name ?? "your client";
  if (v.kind === "new")
    return (
      <p data-signed className="text-[15px] text-body">
        Not in the brief {who} agreed to on {dayOf(agreed.at)}.
      </p>
    );
  const quote = v.signed && (v.signed.quote ?? v.signed.value ?? v.signed.label);
  return (
    <p data-signed className="text-[15px] text-body">
      Outside what {who} agreed on {dayOf(agreed.at)}
      {quote ? (
        <>
          : <span className="text-ink">“{quote}”</span>
          {v.signed?.source && <span className="text-xs text-muted"> ({v.signed.source})</span>}
        </>
      ) : (
        ". Nothing there was about this."
      )}
    </p>
  );
}

function OpenCard({ v, agreed, onSend, onDraft, onFree, onDecline }: { v: ChangeView; agreed: AgreedVersion } & ChangeActions) {
  const id = v.proposal.id;
  const budget = changesBudget(v);
  const [typed, setTyped] = useState({ fee: (budget ? undefined : v.record?.fee?.toLocaleString("en-IN")) ?? "", days: v.record?.days?.toString() ?? "", note: v.record?.note ?? "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const kind = KIND[v.kind as Exclude<ChangeClass, "same">];
  const set = (key: keyof typeof typed) => (e: { target: { value: string } }) => {
    setError(null);
    setTyped({ ...typed, [key]: e.target.value });
  };
  const keep = () => {
    const read = readTerms(typed);
    if ("terms" in read && JSON.stringify(read.terms) !== JSON.stringify({ ...(v.record?.fee !== undefined && { fee: v.record.fee }), ...(v.record?.days !== undefined && { days: v.record.days }), ...(v.record?.note && { note: v.record.note }) })) onDraft(id, read.terms);
  };
  async function send() {
    const read = readTerms(typed);
    if ("error" in read) return setError(read.error);
    setBusy(true);
    try {
      await onSend(id, read.terms);
    } catch {
      setError("Couldn’t make the link in this browser. Try again.");
      setBusy(false);
    }
  }
  return (
    <li id={proposalCardId(id)} tabIndex={-1} data-change={v.n} data-change-kind={v.kind} className="flex min-w-0 flex-col gap-2.5 rounded-xl border border-l-4 border-line border-l-ink bg-white px-[18px] py-4">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <Pill tone={kind.tone} icon={kind.icon}>{kind.pill}</Pill>
        <span className="text-[15px] font-semibold text-ink">{v.label}</span>
      </div>
      <h3 className="text-[16px] font-semibold text-ink">
        Change {v.n} · “{v.words}” <span className="text-xs font-normal text-muted">({v.source})</span>
      </h3>
      <Signed v={v} agreed={agreed} />
      <div className={`grid grid-cols-2 gap-2.5 ${budget ? "sm:grid-cols-[7rem_minmax(0,1fr)]" : "sm:grid-cols-[8rem_7rem_minmax(0,1fr)]"}`} onBlur={keep}>
        {!budget && (
          <label className="flex flex-col gap-1">
            <span className="text-sm text-muted">Fee, ₹ (optional)</span>
            <input data-change-fee inputMode="numeric" autoComplete="off" value={typed.fee} onChange={set("fee")} className={field} />
          </label>
        )}
        <label className="flex flex-col gap-1">
          <span className="text-sm text-muted">Extra days</span>
          <input data-change-days inputMode="numeric" autoComplete="off" value={typed.days} onChange={set("days")} className={field} />
        </label>
        <label className="flex min-w-0 flex-col gap-1 max-sm:col-span-2">
          <span className="text-sm text-muted">Note for {agreed.name ?? "your client"} (optional)</span>
          <input data-change-note maxLength={MAX_CHANGE_NOTE} autoComplete="off" value={typed.note} onChange={set("note")} className={field} />
        </label>
      </div>
      {error && (
        <p role="alert" className="text-sm text-out-fg">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={btnPrimary} aria-label={`Send for approval: ${v.label}`} disabled={busy} onClick={() => void send()}>
          {busy ? "Making the link…" : "Send for approval"}
        </button>
        <button type="button" className={btnSecondary} aria-label={`Accept without charge: ${v.label}`} disabled={busy} onClick={() => onFree(id)}>
          Accept without charge
        </button>
        <button type="button" className={btnQuiet} aria-label={`Not doing this: ${v.label}`} disabled={busy} onClick={() => onDecline(id)}>
          Not doing this
        </button>
      </div>
    </li>
  );
}

/** Sent, or decided: one row, with what can still be done. */
function DoneCard({ v, agreed, onBringBack, onDecline, onWithdraw }: { v: ChangeView; agreed: AgreedVersion } & ChangeActions) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const r = v.record!;
  const id = v.proposal.id;
  const who = agreed.name ?? "your client";
  const state = {
    sent: { tone: "unclear" as Tone, icon: Clock, text: `Waiting for ${who}` },
    approved: { tone: "confirmed" as Tone, icon: Check, text: `Approved by ${r.by ?? who} · ${dayOf(r.at ?? r.since)}` },
    free: { tone: "confirmed" as Tone, icon: Check, text: `Accepted without charge · ${dayOf(r.at ?? r.since)}` },
    not_now: { tone: "later" as Tone, icon: Clock, text: `Not now, said ${r.by ?? who} · ${dayOf(r.at ?? r.since)}` },
    declined: { tone: "missing" as Tone, icon: X, text: "Not doing this" },
    draft: { tone: "missing" as Tone, icon: X, text: "Not sent" },
  }[r.state];
  const terms = termsLine(r);
  return (
    <li id={proposalCardId(id)} tabIndex={-1} data-change={v.n} data-change-state={r.state} className={`${card} flex flex-col gap-1.5 px-[18px] py-3`}>
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <Pill wrap tone={state.tone} icon={state.icon}>
          {state.text}
        </Pill>
        <span className="text-[15px] font-semibold text-ink">
          Change {v.n} · {v.label}
        </span>
        {terms && <span className="text-[15px] font-medium text-ink">{terms}</span>}
      </div>
      <p className="text-[15px] text-body">
        “{v.words}” <span className="text-xs text-muted">({v.source})</span>
        {r.note && <span className="text-muted"> · {r.note}</span>}
      </p>
      {(r.state === "sent" || r.state === "not_now" || r.state === "declined") && (
        <div className="flex flex-wrap items-center gap-x-1">
          {r.state === "declined" ? (
            <button type="button" className={`${btnMuted} min-h-11`} aria-label={`Bring back: ${v.label}`} onClick={() => onBringBack(id)}>
              Bring back
            </button>
          ) : (
            <button
              type="button"
              className={`${btnMuted} min-h-11`}
              aria-label={`${r.state === "sent" ? "Change the terms" : "Offer it again"}: ${v.label}`}
              title={r.state === "sent" ? "Turns the link off first, so nobody approves the old terms." : undefined}
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                const failed = await onWithdraw(id);
                if (failed) {
                  setError(failed);
                  setBusy(false);
                }
              }}
            >
              {busy ? "Turning the link off…" : r.state === "sent" ? "Change the terms" : "Offer it again"}
            </button>
          )}
          {r.state === "not_now" && (
            <button type="button" className={`${btnMuted} min-h-11`} aria-label={`Not doing this: ${v.label}`} onClick={() => onDecline(id)}>
              Not doing this
            </button>
          )}
          {error && (
            <span role="alert" className="text-sm text-out-fg">
              {error}
            </span>
          )}
        </div>
      )}
    </li>
  );
}

/** Only the rule saw it: "share the design by Friday" may be nothing at all, so it takes one line, not a card. */
function Mention({ v, onRaise, onDismiss }: { v: ChangeView } & ChangeActions) {
  const id = v.proposal.id;
  return (
    <li id={proposalCardId(id)} tabIndex={-1} data-mention className="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-xl border border-line bg-white px-3.5 py-0.5 text-[15px] text-body">
      <Info aria-hidden className="size-4 shrink-0 text-muted" />
      <span className="min-w-0 flex-[1_1_16rem] py-1">
        <span className="text-ink">“{v.words}”</span> <span className="text-xs text-muted">({v.source})</span> mentions {v.mentions}
      </span>
      <span className="flex flex-wrap items-center">
        <button type="button" className={btnQuiet} aria-label={`Make it a change request: ${v.words}`} onClick={() => onRaise(id)}>
          Make it a change request
        </button>
        <button type="button" className={`${btnMuted} min-h-11 pointer-fine:min-h-9`} aria-label={`Dismiss: ${v.words}`} onClick={() => onDismiss(id)}>
          Dismiss
        </button>
      </span>
    </li>
  );
}

/** The fixed message with the link: copied, or sent from your own apps. */
function Message({ m, who }: { m: ChangeMessage; who: string }) {
  return (
    <section data-change-message aria-labelledby="change-message" className={`${card} flex flex-col gap-2.5 px-[18px] py-4`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 id="change-message" className={`${monoLabel} text-muted`}>
          Message for {who} · {m.numbers}
        </h3>
        <span className="text-sm text-muted">
          {m.seen ? "Opened by the client · " : ""}Link works until {m.until}
        </span>
      </div>
      <textarea readOnly rows={4} aria-label={`Message for ${who}`} value={m.message} onFocus={(e) => e.currentTarget.select()} className="w-full resize-y rounded-[10px] border border-line-strong bg-field p-3 text-[15px] leading-relaxed break-all text-ink" />
      <div className="flex flex-wrap items-center gap-2">
        <CopyButton label="Copy message" getText={() => m.message} />
        <a className={btnSecondary} href={`https://wa.me/?text=${encodeURIComponent(m.message)}`} target="_blank" rel="noopener noreferrer">
          Send on WhatsApp
        </a>
        <EmailLink subject={m.subject} body={m.message} />
        <a data-open-change className={btnQuiet} href={m.url.replace("/confirm#", "/confirm?preview#")} target="_blank" rel="noopener noreferrer">
          Open as client{" "}
          <span aria-hidden className="ml-1">
            ↗
          </span>
        </a>
      </div>
      <p className="text-sm text-muted">BriefReady sends nothing. Their answer arrives here by itself.</p>
    </section>
  );
}

export function ChangeCards({ panel }: { panel: ChangesPanel }) {
  const { views, agreed, message, news, ...actions } = panel;
  const mentions = views.filter((v) => v.mentions);
  const asked = views.filter((v) => v.kind !== "same" && !v.mentions);
  const same = views.filter((v) => v.kind === "same");
  const open = waitingForYou(asked);
  const done = asked.filter((v) => !open.includes(v));
  const who = agreed.name ?? "Your client";
  return (
    <section data-changes aria-labelledby="changes-heading" className="flex flex-col gap-3.5 lg:gap-3">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h2 id="changes-heading" className="text-lg font-semibold text-ink">
          {open.length > 0 ? `${open.length} ${open.length === 1 ? "request" : "requests"} outside the agreement` : asked.length > 0 ? "Changes since the agreement" : mentions.length > 0 ? `${mentions.length} ${mentions.length === 1 ? "line" : "lines"} to check` : "Nothing new to agree"}
        </h2>
        <span className="text-[15px] text-muted">{asked.length > 0 ? `The brief changes when ${who} approves` : mentions.length > 0 ? "The AI placed none of these. An amount or a date is never skipped, so check each one" : `${who} already agreed to this`}</span>
      </div>
      <p role="status" data-change-news className="rounded-xl bg-ok-bg px-[18px] py-3 text-[15px] text-ok-fg empty:hidden">
        {news}
      </p>
      {open.length > 0 && (
        <ul className="flex flex-col gap-3.5 lg:gap-3">
          {open.map((v) => (
            <OpenCard key={v.proposal.id} v={v} agreed={agreed} {...actions} />
          ))}
        </ul>
      )}
      {mentions.length > 0 && (
        <ul aria-label="Lines that mention an amount or a date" className="flex flex-col gap-2">
          {mentions.map((v) => (
            <Mention key={v.proposal.id} v={v} {...actions} />
          ))}
        </ul>
      )}
      {message && <Message m={message} who={agreed.name ?? "your client"} />}
      {done.length > 0 && (
        <ul className="flex flex-col gap-2.5">
          {done.map((v) => (
            <DoneCard key={`${v.proposal.id}:${v.record?.state}`} v={v} agreed={agreed} {...actions} />
          ))}
        </ul>
      )}
      {same.map((v) => (
        <p key={v.proposal.id} id={proposalCardId(v.proposal.id)} tabIndex={-1} data-already-agreed className="rounded-xl bg-field px-[18px] py-3 text-[15px] text-muted">
          <span className="font-medium text-body">Already agreed:</span> “{v.words}” <span className="text-xs">({v.source})</span>
          {v.signed?.quote && (
            <>
              {" "}
              says the same as “{v.signed.quote}”{v.signed.source && <span className="text-xs"> ({v.signed.source})</span>}
            </>
          )}
          . Nothing to do.
        </p>
      ))}
    </section>
  );
}
