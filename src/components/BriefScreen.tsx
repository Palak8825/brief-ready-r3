"use client";

import { CircleAlert, Download, Link2 } from "@/components/icons";
import { Fragment, useCallback, useRef, useState, type ReactNode, type RefObject } from "react";
import { CopyButton } from "@/components/CopyButton";
import { downloadMarkdown, printBrief } from "@/components/export";
import { AddForm, btnMuted, btnPrimary, btnQuiet, btnSecondary, EditableText, InfoTip, monoLabel, pageTitle, Pill, STAGE_ICONS, STAGE_TONE, type Tone } from "@/components/ui";
import { BriefSide } from "@/components/BriefSide";
import { besidePanel } from "@/components/ui-classes";
import { MainAction } from "@/components/MainAction";
import { messageIn } from "@/lib/hinglish";
import { type BriefDoc, type BriefEdits, type DocLine, type EditAction } from "@/lib/brief-doc";
import {
  buildBriefDocument,
  decisionDetail,
  documentToMarkdown,
  CHANGES_TITLE,
  HOW_DECIDED,
  lineEvidence,
  NO_VALUE,
  rowValueShown,
  noAdditions,
  preparedBy,
  OPEN_TOPICS,
  questionTag,
  SCOPE_PARTS,
  SECTION_TITLE,
  sourceText,
  SUMMARY_EDITED,
  untickedLine,
  type BriefDocument,
  type DecisionRow,
  type DecisionStatus,
  type DocumentLine,
  type DocumentSection,
} from "@/lib/brief-document";
import type { ChangeTable } from "@/lib/changes";
import { formatDay } from "@/lib/briefs";
import { MessageToneToggle, useMessageTone } from "@/components/MessageTone";
import { ReminderCard } from "@/components/ReminderCard";
import { TimelinePanel } from "@/components/TimelinePanel";
import { changedTimelines, stepLine, type DecisionTimeline, type TimelineInput } from "@/lib/decision-timeline";
import { readiness, stillOpen } from "@/lib/readiness";
import type { Reminder } from "@/lib/reminder";
import { formatIsoDate } from "@/lib/copy";
import { BRIEF_COPIED_TOAST, BRIEF_COPY_HINT } from "@/lib/export";
import type { DecisionHistory, HistoryEntry, HistoryOutcome } from "@/lib/decision-history";
import type { Sentence } from "@/lib/sentences";
import type { AnalyzeResponse } from "@/lib/types";
import { DecisionIcon } from "@/components/DecisionIcon";
import { AgreedStamp } from "@/components/AgreedStamp";
import { agreedParts, EDITED_AFTER, type AgreementRecord, type LinkStatus } from "@/lib/agreement";
import type { StopResult } from "@/lib/confirm-reply";
import { EmailLink } from "@/components/EmailLink";
import { emailSubject, LINK_PRIVACY, LINK_TRIMMED_NOTE, MAX_FROM, shareMessage, type Agreement, type AgreementStage, type ConfirmationState } from "@/lib/confirmation";

type Dispatch = (action: EditAction) => void;

/** Every label in one colour scheme: evidence (Settled), your decisions and edits (… by you), still open. */
const TAG_TONE: Record<DecisionStatus | typeof SUMMARY_EDITED, Tone> = {
  Settled: "confirmed",
  "Settled by you": "added",
  "Set by you": "added",
  "Decided by you": "added",
  "Added by you": "added",
  "Edited by you": "added",
  Unclear: "unclear",
  Missing: "missing",
};

function Tag({ label }: { label: keyof typeof TAG_TONE }) {
  return <Pill tone={TAG_TONE[label]}>{label}</Pill>;
}

export interface BriefScreenProps {
  /** Room for the rail (1024 px): one bar for the agreement, the document at the page's full width, and the list of decisions in a panel that slides in. */
  wide?: boolean;
  /** The analysis with accepted reply answers applied. */
  result: AnalyzeResponse;
  doc: BriefDoc;
  edits: BriefEdits;
  dispatch: Dispatch;
  /** The stored brief title (renamed here or on My briefs). */
  title: string;
  onRename?: (title: string) => void;
  date: Date;
  /** Matched replies: shown under Original request. */
  replies: { texts: readonly string[]; sentences: readonly Sentence[] };
  /** Proposed updates from client replies still waiting for a decision. */
  pendingReplies?: number;
  /** Opens the Client reply tab with the reply box focused. */
  onMatchReply?: () => void;
  /** The client message was copied. */
  onMessageCopied?: () => void;
  /** "Ask the client", beside what is still open: the questions on Review. */
  onAskClient?: () => void;
  /** How the brief got here (decision-history.ts). Shown after the document; never in Copy, PDF or .md. */
  history?: DecisionHistory;
  /** Every reply's proposals and times, and when the brief was made: behind each decision's "History". */
  replyState?: TimelineInput["replies"];
  saved?: Pick<TimelineInput, "createdAt" | "lastReplyAt">;
  /** Share for confirmation: the agreement state and the link maker. Absent: no share panel. */
  confirmation?: {
    agreement: Agreement;
    onShare: (from: string) => Promise<{ url: string; trimmed: boolean }>;
    /** Your name, as last used; "" when you skipped it, absent when you were never asked. */
    from?: string;
    /** A new name typed on the Brief itself. */
    onName?: (name: string) => void;
    /** An example shared in someone else's name: "Prepared by" says theirs. */
    by?: string;
    /** Where the latest link stands, and how to turn it off. */
    link?: LinkStatus | null;
    onStop?: () => Promise<StopResult>;
    /** What the client confirmed, and when: shown here and at the foot of every export. */
    record?: AgreementRecord | null;
    /** Two days without an answer: a reminder to send yourself. */
    reminder?: Reminder | null;
    state?: ConfirmationState;
    /** What changed after the agreement. */
    changes?: ChangeTable | null;
  };
}


/** "Turn this link off?": said before it can't be undone. */
export const STOP_CONFIRM = "Turn this link off? Your client won’t be able to open it, and a reply still waiting on our server is deleted. Replies already here stay.";
const STOP_FAILED: Record<Exclude<StopResult, "ok">, string> = {
  no_storage: "This link can’t be turned off from here, because this copy of BriefReady has no reply storage set up. It still stops working by itself on the date above.",
  failed: "Couldn’t turn the link off. Check your connection and try again.",
};

/** Where the link stands, on every visit: live with "Stop sharing", turned off, or expired. */
function LinkLine({ link, timesBelow, onStop, onStopped }: { link: LinkStatus; /** The agreement bar under it already says them. */ timesBelow: boolean; onStop?: () => Promise<StopResult>; onStopped: () => void }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  async function stop() {
    if (!onStop || !window.confirm(STOP_CONFIRM)) return;
    setBusy(true);
    setFailed(null);
    const result = await onStop();
    setBusy(false);
    if (result === "ok") onStopped();
    else setFailed(STOP_FAILED[result]);
  }
  return (
    <div data-link-status={link.state} className="flex flex-wrap items-center gap-x-2 text-sm text-muted sm:self-end lg:self-center">
      {!timesBelow && (
        <>
          <span data-link-times className="font-medium text-body">
            {link.times}
          </span>
          <span aria-hidden>·</span>
        </>
      )}
      <span role="status">
        {link.waiting && "Checking for their reply… · "}
        {link.line}
      </span>
      {link.canStop && onStop && (
        <button type="button" data-stop-sharing className={btnQuiet} disabled={busy} onClick={() => void stop()}>
          {busy ? "Turning it off…" : "Stop sharing"}
        </button>
      )}
      {failed && (
        <span role="alert" className="basis-full text-out-fg">
          {failed}
        </span>
      )}
    </div>
  );
}

/** Your name on the link: asked the first time, editable whenever a link is open. */
function NameField({ value, hint, focus = false, onChange }: { value: string; hint: string; focus?: boolean; onChange: (value: string) => void }) {
  return (
    <label className="flex w-full max-w-md flex-1 basis-64 flex-col gap-1">
      <span className="text-sm font-medium text-ink">
        Your name <span className="font-normal text-muted">({hint})</span>
      </span>
      <input
        id="confirm-from"
        value={value}
        maxLength={MAX_FROM}
        autoComplete="name"
        autoFocus={focus}
        placeholder="e.g. Palak · freelance designer"
        onChange={(e) => onChange(e.target.value)}
        className="min-h-11 w-full rounded-[10px] border border-line-strong bg-white px-3 text-base text-ink pointer-fine:min-h-9 pointer-fine:text-[15px]"
      />
    </label>
  );
}

/**
 * "Share for confirmation · Copy · PDF · .md". Sharing makes a link the client
 * opens without an account: the brief rides in the link's fragment (after #),
 * so it never reaches our server. The first time, it asks for your name.
 */
function Toolbar({ extra, wide, confirmation, agreed, markdown, title, onMatchReply, shareButton }: { /** At the row's other end. */ extra?: ReactNode; wide: boolean; /** The client agreed to this version: getting it out comes next, not sharing it again. */ agreed: boolean; shareButton: RefObject<HTMLButtonElement | null>; confirmation: BriefScreenProps["confirmation"]; markdown: () => string; title: string; onMatchReply?: () => void }) {
  const [link, setLink] = useState<{ url: string; trimmed: boolean } | null>(null);
  const [asking, setAsking] = useState(false);
  const [name, setName] = useState(confirmation?.from ?? "");
  // The name is part of the link: while it is typed, only the latest link counts.
  const latest = useRef(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function share(from: string = name) {
    if (!confirmation) return;
    const n = ++latest.current;
    setBusy(true);
    setError(null);
    try {
      const made = await confirmation.onShare(from);
      if (n === latest.current) {
        setLink(made);
        setAsking(false);
      }
    } catch {
      setError("Couldn’t make the link in this browser. Try again.");
    } finally {
      if (n === latest.current) setBusy(false);
    }
  }
  const status = confirmation?.link;
  const shareLink = confirmation && (
    <button
      ref={shareButton}
      type="button"
      data-share-start
      className={agreed ? btnSecondary : btnPrimary}
      title="Your client marks each item correct or to be changed. No account needed."
      // Never shared from this browser before: ask for the name first.
      onClick={() => {
        if (confirmation.from === undefined && !link) setAsking(true);
        else void share();
        // The button stays in sight anywhere on the page; what it opens is at the top.
        window.scrollTo({ top: 0 });
      }}
      disabled={busy && !link}
    >
      <Link2 aria-hidden className="size-4 shrink-0" />
      {busy && !link ? "Making the link…" : link ? "Make a fresh link" : "Share for confirmation"}
    </button>
  );
  const pdf = (
    <button type="button" className={agreed ? btnPrimary : btnSecondary} aria-label="Download PDF" onClick={() => printBrief(title)}>
      <Download aria-hidden className="size-4 shrink-0" />
      {agreed ? "Download PDF" : "PDF"}
    </button>
  );
  const buttons = (
    <>
      {/* The Brief tour's last step: every way of getting it out, together. */}
      <div data-tour="brief-send" className={`flex flex-wrap items-center gap-2 self-start ${wide ? "" : "sm:self-end"}`}>
        {agreed ? <MainAction>{pdf}</MainAction> : shareLink && <MainAction>{shareLink}</MainAction>}
        {agreed && shareLink}
        <span title={BRIEF_COPY_HINT}>
          <CopyButton label="Copy" ariaLabel="Copy brief" getText={markdown} toast={BRIEF_COPIED_TOAST} />
        </span>
        {!agreed && pdf}
        <button type="button" className={btnSecondary} aria-label="Download .md" onClick={() => downloadMarkdown(title, markdown())}>
          <Download aria-hidden className="size-4 shrink-0" />
          .md
        </button>
      </div>
      {status && <LinkLine link={status} timesBelow={!!confirmation?.record} onStop={confirmation?.onStop} onStopped={() => setLink(null)} />}
    </>
  );
  return (
    <div className="flex flex-col gap-3 empty:hidden print:hidden">
      {wide ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {buttons}
          <span className="ml-auto">{extra}</span>
        </div>
      ) : (
        buttons
      )}
      {confirmation?.reminder && <ReminderCard reminder={confirmation.reminder} subject={emailSubject(title)} />}
      {asking && !link && (
        <form
          data-ask-name
          aria-label="Your name for your client"
          className="flex flex-wrap items-end gap-3 rounded-xl border border-line bg-white px-5 py-4"
          onSubmit={(e) => {
            e.preventDefault();
            void share();
          }}
        >
          <NameField focus value={name} hint="your client sees it, and it goes on the PDF" onChange={setName} />
          <button type="submit" className={btnPrimary} disabled={busy || !name.trim()}>
            Make the link
          </button>
          <button type="button" className={btnQuiet} disabled={busy} onClick={() => void share("")}>
            Skip
          </button>
          <p className="basis-full text-sm text-muted">Asked once and saved in this browser. You can change it any time.</p>
        </form>
      )}
      {link && (
        <section data-confirmation aria-label="Client confirmation" className="flex flex-col gap-3 rounded-xl border border-line bg-white px-5 py-4">
          <div className="flex">
            <NameField
              value={name}
              hint="on your client’s page and the PDF"
              onChange={(value) => {
                setName(value);
                void share(value);
              }}
            />
          </div>
          <label htmlFor="confirm-link" className={`${monoLabel} text-muted`}>
            Sign-off link
          </label>
          <input id="confirm-link" readOnly value={link.url} onFocus={(e) => e.currentTarget.select()} className="w-full rounded-[10px] border border-line-strong bg-field px-3 py-2 text-sm text-ink" />
          <div className="flex flex-wrap items-center gap-3">
            <CopyButton label="Copy link" getText={() => link.url} />
            <a data-open-as-client className={btnSecondary} href={link.url.replace("/confirm#", "/confirm?preview#")} target="_blank" rel="noopener noreferrer" title="See the page your client gets. A reply sent there arrives in this tab.">
              Open as client <span aria-hidden className="ml-1">↗</span>
            </a>
            <a className={btnQuiet} href={`https://wa.me/?text=${encodeURIComponent(shareMessage(link.url))}`} target="_blank" rel="noopener noreferrer">
              Share on WhatsApp
            </a>
            <EmailLink subject={emailSubject(title)} body={shareMessage(link.url)} />
          </div>
          <p data-link-privacy className="text-sm font-medium text-ink">
            {LINK_PRIVACY}
          </p>
          {link.trimmed && <p className="text-sm text-unclear-fg">{LINK_TRIMMED_NOTE}</p>}
          <p className="text-sm text-muted">
            Your client sees each item beside their own words, marks it correct or to be changed, and sends one reply back. No account needed. Their reply arrives here by itself, under Client reply
            {onMatchReply && (
              <>
                {" "}
                (
                <button type="button" className="font-medium text-ink underline-offset-2 hover:underline" onClick={onMatchReply}>
                  open it
                </button>
                )
              </>
            )}
            ; you accept or reject each change. If it can’t be delivered, they send you the same reply as text to paste there.
          </p>
        </section>
      )}
      {error && (
        <p role="alert" className="text-sm text-out-fg">
          {error}
        </p>
      )}
    </div>
  );
}

/** The agreement record, word for word as in Copy, .md and PDF: a bar over the document on screen, at the foot of the printed page. */
function AgreementRecordLines({ lines, stage, detail, times, onShare, foot = false, bar = false }: { /** One line across the page (wide screens). */ bar?: boolean; lines: readonly string[]; stage?: AgreementStage; /** "3 changes accepted", beside "Agreed". */ detail?: string | null; times?: string; onShare?: () => void; foot?: boolean }) {
  if (lines.length === 0) return null;
  const edited = lines.includes(EDITED_AFTER);
  const pill = stage && (
    <Pill tone={edited ? "unclear" : stage === "Agreed" ? "confirmed" : STAGE_TONE[stage]} icon={edited ? undefined : STAGE_ICONS[stage]}>{stage === "Agreed" ? (detail?.includes("accepted") ? `Agreed (${detail})` : "Agreed by client") : stage}</Pill>
  );
  if (bar)
    return (
      <div data-agreement-record="screen" className={`flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-l-4 border-line bg-white px-3 py-1.5 text-sm text-body print:hidden ${edited ? "border-l-unclear-dot" : "border-l-ok-dot"}`}>
        {pill}
        {lines.map((l) => (
          <p key={l} className={l === EDITED_AFTER ? "font-medium text-unclear-fg" : undefined}>
            {l}
          </p>
        ))}
        {edited && onShare && (
          <button type="button" className={btnQuiet} onClick={onShare}>
            Share the new version
          </button>
        )}
        {times && <span className="ml-auto text-[13px] text-muted">{times}</span>}
      </div>
    );
  return (
    <div data-agreement-record={foot ? "print" : "screen"} className={foot ? "hidden border-t border-line pt-3 text-[13px] text-body print:block" : `flex flex-col gap-1.5 rounded-xl border border-l-4 border-line bg-white px-[18px] py-3 text-[15px] text-body print:hidden ${edited ? "border-l-unclear-dot" : "border-l-ok-dot"}`}>
      {stage && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          {pill}
          {times && <span className="text-sm text-muted">{times}</span>}
        </div>
      )}
      {lines.map((l) => (
        <p key={l} className={l === EDITED_AFTER ? "font-medium text-unclear-fg" : undefined}>
          {l}
        </p>
      ))}
      {edited && onShare && (
        <button type="button" className={`${btnQuiet} -ml-2 self-start`} onClick={onShare}>
          Share the new version
        </button>
      )}
    </div>
  );
}

/** The document the screen shows, and every export: one builder. */
export function briefDocumentOf(p: Pick<BriefScreenProps, "result" | "doc" | "edits" | "title" | "date" | "replies" | "confirmation" | "replyState" | "saved">): BriefDocument {
  return buildBriefDocument({
    history: { replies: p.replyState ?? { proposals: [] }, ...(p.confirmation?.state && { confirmation: p.confirmation.state }), ...p.saved },
     title: p.title, date: p.date, analysis: p.result, doc: p.doc, edits: p.edits, replies: p.replies, by: p.confirmation?.by ?? p.confirmation?.from, agreement: p.confirmation?.record, changes: p.confirmation?.changes });
}

const heading = "text-[17px] font-semibold text-ink";

function Section({ id, tour, children, aside, noPrint, hideTitle, className = "" }: { id: DocumentSection; tour?: string; children: ReactNode; aside?: ReactNode; noPrint?: boolean; hideTitle?: boolean; className?: string }) {
  return (
    <section data-doc-section={id} data-tour={tour} aria-labelledby={`doc-${id}`} className={`flex min-w-0 flex-col gap-2 ${className}${noPrint ? " print:hidden" : ""}`}>
      <div className={hideTitle ? "sr-only" : "flex flex-wrap items-baseline gap-x-3 gap-y-1"}>
        <h2 id={`doc-${id}`} className={id === "additions" ? "text-[17px] font-semibold text-added-fg" : heading}>
          {SECTION_TITLE[id]}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

const rowClass = "flex flex-wrap items-start gap-x-2 gap-y-1 border-b border-line-soft py-2 last:border-b-0";

function Sources({ sources, replaces }: { sources: readonly string[]; replaces?: readonly string[] }) {
  const text = sourceText(sources, replaces);
  return text ? <span className="text-xs text-muted">({text})</span> : null;
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="py-1 text-muted">{children}</p>;
}

function DoneBox({ line, dispatch }: { line: DocLine; dispatch: Dispatch }) {
  return (
    <label className="-my-2.5 -ml-3 flex size-11 shrink-0 cursor-pointer items-center justify-center">
      <input
        type="checkbox"
        className="size-[18px] accent-ink"
        aria-label={`Delivered: ${line.text}`}
        checked={line.checked}
        onChange={() => dispatch({ type: "toggleLine", id: line.id })}
      />
      {/* Printed: the box as text, since inputs aren't printed. */}
      <span aria-hidden className="hidden print:inline">
        {line.checked ? "☑" : "☐"}
      </span>
    </label>
  );
}

/** A deliverable or scope line: your text, its label, the client's words and sources. */
function LineRow({ l, dispatch, checkable = false, strike = false }: { l: DocumentLine; dispatch: Dispatch; checkable?: boolean; strike?: boolean }) {
  const { line } = l;
  const evidence = lineEvidence(l);
  return (
    <li data-quiet-actions className={rowClass}>
      {checkable && <DoneBox line={line} dispatch={dispatch} />}
      <div className="flex min-w-0 flex-1 basis-48 flex-col gap-0.5">
        <span className="flex flex-wrap items-baseline gap-x-2">
          <EditableText
            value={line.text}
            label={`Edit: ${line.text}`}
            onSave={(text) => dispatch({ type: "editLine", id: line.id, text })}
            className={`text-[15px] ${line.checked ? "text-muted line-through" : strike ? "text-out-fg line-through decoration-out-fg" : "text-ink"}`}
          />
          {/* "Settled" is the normal case, printed and exported; on screen only a line you changed is tagged. */}
          {l.tag && <span className={l.tag === "Settled" ? "sr-only print:not-sr-only" : undefined}>
            <Tag label={l.tag} />
          </span>}
        </span>
        {(evidence || line.sources.length > 0) && (
          <p className="text-sm text-muted">
            {evidence} <Sources sources={line.sources} replaces={line.replaces} />
            {(l.change || line.clarified) && <span className="ml-2 text-xs text-ink">{l.change ?? "Clarified in reply"}</span>}
          </p>
        )}
      </div>
      <span data-row-actions>
      {line.userAdded ? (
        <button type="button" className={btnMuted} aria-label={`Delete: ${line.text}`} onClick={() => dispatch({ type: "deleteLine", id: line.id })}>
          Delete
        </button>
      ) : (
        <button type="button" className={btnMuted} aria-label={`Hide: ${line.text}`} onClick={() => dispatch({ type: "hideLine", id: line.id })}>
          Hide
        </button>
      )}
      </span>
    </li>
  );
}

/** A decision's reason and quotes, without the status its pill already shows. */
const rowDetail = (r: DecisionRow) => decisionDetail(r).slice(r.status.length).replace(/^ · /, "");

function DecisionValue({ r, dispatch }: { r: DecisionRow; dispatch: Dispatch }) {
  const className = `text-[15px] ${r.value ? "text-ink" : "text-muted"}`;
  return r.yours ? (
    <span className={className}>{rowValueShown(r) ?? NO_VALUE}</span>
  ) : (
    <EditableText
      value={rowValueShown(r) ?? NO_VALUE}
      editValue={r.value ?? ""}
      label={`Set ${r.name}`}
      onSave={(text) => dispatch({ type: "setDecision", decision: r.key, text, original: r.original })}
      className={className}
      actions={
        r.status === "Set by you" || (r.status === "Decided by you" && r.value !== r.original) ? (
          <button type="button" className={btnMuted} aria-label={`Reset ${r.name} to the brief’s value`} onClick={() => dispatch({ type: "resetDecision", decision: r.key })}>
            Reset
          </button>
        ) : undefined
      }
    />
  );
}

/**
 * The client's decisions, as a table; on a phone each row stacks. The roles
 * are written out because a restyled table loses its own. Your values are
 * never here: they are in Your additions.
 */
function DecisionTable({ rows, timelines, dispatch }: { rows: DecisionRow[]; timelines: readonly DecisionTimeline[]; dispatch: Dispatch }) {
  const [open, setOpen] = useState<string | null>(null);
  const th = "border-b border-line py-2 pr-4 text-left text-[13px] font-medium text-muted";
  // With a mouse, Edit floats over the row's end, so hidden buttons leave no gap.
  const actions = "pointer-fine:relative pointer-fine:[&_[data-row-actions]]:absolute pointer-fine:[&_[data-row-actions]]:top-1.5 pointer-fine:[&_[data-row-actions]]:right-1 pointer-fine:[&_[data-row-actions]]:rounded-full pointer-fine:[&_[data-row-actions]]:bg-white";
  const td = "sm:border-b sm:border-line-soft sm:py-2.5 sm:pr-4 sm:align-top sm:group-last/row:border-b-0";
  return (
    <table role="table" className="w-full border-collapse text-[15px] max-sm:block">
      <thead role="rowgroup" className="max-sm:sr-only">
        <tr role="row">
          <th role="columnheader" scope="col" className={`${th} w-[24%]`}>
            Decision
          </th>
          <th role="columnheader" scope="col" className={th}>
            Value
          </th>
          <th role="columnheader" scope="col" className={`${th} w-[15%]`}>
            Source
          </th>
          <th role="columnheader" scope="col" className={`${th} w-[17%]`}>
            Status
          </th>
        </tr>
      </thead>
      <tbody role="rowgroup" className="max-sm:block">
        {rows.map((r) => {
          const detail = rowDetail(r);
          const source = sourceText(r.sources, r.replaces);
          const timeline = timelines.find((t) => t.key === r.key);
          const shown = timeline && open === r.key;
          return (
            <Fragment key={r.key}>
            <tr
              role="row"
              data-decision={r.key}
              data-quiet-actions
              className="group/row max-sm:flex max-sm:flex-wrap max-sm:items-center max-sm:gap-x-3 max-sm:gap-y-1 max-sm:border-b max-sm:border-line-soft max-sm:py-3 max-sm:last:border-b-0"
            >
              <th role="rowheader" scope="row" className={`${td} text-left font-medium text-body max-sm:flex-1`}>
                <DecisionIcon decision={r.key} className="mr-2 -mt-0.5 inline size-4" />
                {r.name}
                {timeline && (
                  <button
                    type="button"
                    data-history={r.key}
                    aria-expanded={!!shown}
                    aria-label={`History: ${r.name}`}
                    className="-my-2 ml-1.5 inline-flex min-h-11 items-center px-1 text-[13px] font-normal text-muted underline underline-offset-4 hover:text-ink pointer-fine:min-h-7 print:hidden"
                    onClick={() => setOpen(shown ? null : r.key)}
                  >
                    History
                  </button>
                )}
              </th>
              <td role="cell" className={`${td} ${actions} min-w-0 max-sm:order-3 max-sm:w-full`}>
                <DecisionValue r={r} dispatch={dispatch} />
                {detail && <p className="text-sm text-muted">{detail}</p>}
              </td>
              <td role="cell" className={`${td} text-sm text-muted ${source ? "max-sm:order-4 max-sm:w-full" : "max-sm:hidden"}`}>
                {source || "–"}
              </td>
              <td role="cell" className={`${td} max-sm:order-2 sm:pr-0`}>
                <Tag label={r.status} />
              </td>
            </tr>
            {shown && (
              <tr role="row" className="max-sm:block print:hidden">
                <td role="cell" colSpan={4} className="py-2 max-sm:block">
                  <TimelinePanel timeline={timeline} />
                </td>
              </tr>
            )}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}

/** Yours, never the client's: a block of its own, so it can't be read as something they decided. */
function Additions({ d, dispatch }: { d: BriefDocument; dispatch: Dispatch }) {
  const empty = noAdditions(d);
  return (
    <Section id="additions" tour="brief-additions" noPrint={empty} className="rounded-xl border border-dashed border-added-line bg-added-card px-4 py-3.5 sm:px-5">
      {empty ? (
        <p className="text-sm text-muted">Nothing yet. A value you set, a suggestion you use or a deliverable you add is listed here, apart from the client’s decisions.</p>
      ) : (
        <ul>
          {d.additions.decisions.map((r) => (
            <li key={r.key} data-addition={r.key} data-quiet-actions className={rowClass}>
              <div className="flex min-w-0 flex-1 basis-48 flex-col gap-0.5">
                <span className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-[15px] font-medium text-body">{r.name}</span>
                  <DecisionValue r={r} dispatch={dispatch} />
                </span>
                <p className="text-sm text-muted">
                  {rowDetail(r)} <Sources sources={r.sources} replaces={r.replaces} />
                </p>
              </div>
              <Tag label={r.status} />
            </li>
          ))}
          {d.additions.deliverables.map((l) => (
            <LineRow key={l.line.id} l={l} dispatch={dispatch} checkable />
          ))}
        </ul>
      )}
      <div className="print:hidden">
        <AddForm label="Add a deliverable" button="Add" onAdd={(text) => dispatch({ type: "addLine", text })} />
      </div>
    </Section>
  );
}

/** The summary: generated from the brief until you edit it. */
function Summary({ d, dispatch }: { d: BriefDocument; dispatch: Dispatch }) {
  const [draft, setDraft] = useState<string | null>(null);
  if (draft !== null) {
    return (
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          dispatch({ type: "editSummary", text: draft });
          setDraft(null);
        }}
      >
        <textarea
          aria-label="Edit the summary"
          autoFocus
          rows={4}
          className="w-full rounded-lg border border-line-strong bg-field p-3 text-base leading-relaxed"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <span className="flex gap-2">
          <button type="submit" className={`${btnSecondary} min-h-11 px-3 text-sm`}>
            Save
          </button>
          <button type="button" className={btnQuiet} onClick={() => setDraft(null)}>
            Cancel
          </button>
        </span>
      </form>
    );
  }
  return (
    <div data-quiet-actions className="flex flex-col gap-1">
      <p data-summary className="text-[16px] leading-relaxed text-ink lg:max-w-[92ch] lg:text-[15px]">
        {d.summary.text} {d.summary.edited && <Tag label={SUMMARY_EDITED} />}
      </p>
      <span className="flex flex-wrap gap-1 pointer-fine:absolute pointer-fine:top-0 pointer-fine:right-0 pointer-fine:bg-white" data-row-actions>
        <button type="button" className={btnQuiet} aria-label="Edit the summary" onClick={() => setDraft(d.summary.text)}>
          Edit
        </button>
        {d.summary.edited && (
          <button type="button" className={btnQuiet} onClick={() => dispatch({ type: "regenerateSummary" })}>
            Regenerate from brief
          </button>
        )}
      </span>
    </div>
  );
}

function SubList({ title, lines, dispatch, strike, main }: { title: string; lines: DocumentLine[]; dispatch: Dispatch; strike?: boolean; /** Not included reads as a section of its own, beside Deliverables. */ main?: boolean }) {
  return (
    // An empty part is one quiet line, so the short column stays short.
    <div className={lines.length === 0 && !main ? "mt-2 flex flex-wrap items-baseline gap-x-2" : `flex flex-col gap-1 print:break-inside-avoid ${main ? "" : "mt-2"}`}>
      <h3 className={main ? heading : `${monoLabel} text-muted`}>{title}</h3>
      {lines.length === 0 ? (
        <p className="text-sm text-muted">None</p>
      ) : (
        <ul>
          {lines.map((l) => (
            <LineRow key={l.line.id} l={l} dispatch={dispatch} strike={strike} />
          ))}
        </ul>
      )}
    </div>
  );
}

function OriginalRequest({ d }: { d: BriefDocument }) {
  const [open, setOpen] = useState(false);
  const block = (rows: { id: string; text: string }[]) => (
    <ol className="flex flex-col gap-1">
      {rows.map((s, i) => (
        <li key={i} className="flex gap-3 text-[15px] leading-relaxed text-body">
          <span className="min-w-8 shrink-0 text-xs leading-6 text-muted">{s.id}</span>
          <span className="min-w-0">{s.text}</span>
        </li>
      ))}
    </ol>
  );
  return (
    <div className="flex flex-col gap-3">
      <button type="button" className={`${btnQuiet} self-start`} aria-expanded={open} aria-controls="doc-original-text" onClick={() => setOpen(!open)}>
        {open ? "Hide the client’s words" : `Show the client’s words (${d.original.request.length} sentences${d.original.replies.length ? `, ${d.original.replies.length} ${d.original.replies.length === 1 ? "reply" : "replies"}` : ""})`}
      </button>
      {/* Collapsed on screen; always printed. */}
      <div id="doc-original-text" className={`${open ? "flex" : "hidden"} flex-col gap-4 print:flex`}>
        {block(d.original.request)}
        {d.original.replies.map((r, i) => (
          <div key={i} className="flex flex-col gap-1">
            <h3 className={`${monoLabel} text-ink`}>Client reply {i + 1}</h3>
            {block(r)}
          </div>
        ))}
      </div>
    </div>
  );
}

/** The same colour scheme as the document's labels: your decisions indigo, open ones amber, rejected red. */
const OUTCOME_TONE: Record<HistoryOutcome, Tone> = {
  accepted: "confirmed",
  settled_by_you: "added",
  decided_by_you: "added",
  conflict_resolved: "added",
  confirms: "confirmed",
  rejected: "out",
  kept_open: "unclear",
  pending: "unclear",
};

function HistoryStep({ entry }: { entry: HistoryEntry }) {
  return (
    <li className={`${rowClass} flex-col`}>
      <span className="flex flex-wrap items-baseline gap-x-3">
        <span className="text-[15px] font-semibold text-ink">{entry.title}</span>
        {entry.at && <span className="text-[13px] text-muted">{formatDay(entry.at)}</span>}
      </span>
      {entry.kind === "reply" &&
        (entry.groups.length === 0 ? (
          <p className="text-sm text-muted">No proposed updates.</p>
        ) : (
          <div className="flex w-full flex-col gap-2">
            {entry.groups.map((g) => (
              <div key={g.outcome} data-history-outcome={g.outcome} className="flex flex-col gap-1">
                <span>
                  <Pill tone={OUTCOME_TONE[g.outcome]}>{g.title}</Pill>
                </span>
                <ul className="flex flex-col gap-1 pl-1">
                  {g.items.map((it) => (
                    <li key={it.proposalId} className="text-[15px] leading-relaxed text-body">
                      <span className="font-medium text-ink">{it.decision}</span>
                      {it.quotes.map((q) => (
                        <span key={q.sentenceId}>
                          {" · “"}
                          {q.quote}
                          {"” "}
                          <span className="text-[13px] text-muted">({q.source ?? q.sentenceId})</span>
                        </span>
                      ))}
                      {it.side && <span className="text-muted"> · {it.side}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ))}
    </li>
  );
}

/** "Changes since agreement": on screen, and after the agreement record in the PDF. On a phone each row stacks. */
function ChangesSection({ table }: { table: ChangeTable }) {
  const th = "border-b border-line py-2 pr-4 text-left text-[13px] font-medium text-muted";
  const td = "align-top max-sm:block sm:border-b sm:border-line-soft sm:py-2.5 sm:pr-4";
  return (
    <section data-changes-table aria-labelledby="changes-since" className="flex flex-col gap-2 border-t border-line pt-5">
      <h2 id="changes-since" className={heading}>
        {CHANGES_TITLE}
      </h2>
      <table role="table" className="w-full border-collapse text-[15px] max-sm:block">
        <thead role="rowgroup" className="max-sm:sr-only">
          <tr role="row">
            <th role="columnheader" scope="col" className={`${th} w-[42%]`}>
              Change
            </th>
            <th role="columnheader" scope="col" className={`${th} w-[22%]`}>
              Agreed before
            </th>
            <th role="columnheader" scope="col" className={`${th} w-[14%]`}>
              Terms
            </th>
            <th role="columnheader" scope="col" className={th}>
              Outcome
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup" className="max-sm:block">
          {table.rows.map((r) => (
            <tr key={r.n} role="row" className="max-sm:block max-sm:border-b max-sm:border-line-soft max-sm:py-3 print:break-inside-avoid">
              <th role="rowheader" scope="row" className={`${td} text-left font-normal text-body`}>
                <span className="font-medium text-ink">
                  {r.label}
                </span>
                <span className="block text-sm text-muted">
                  “{r.words}” <span className="text-xs">({r.source})</span>
                </span>
                {r.note && <span className="block text-sm text-muted">{r.note}</span>}
              </th>
              <td role="cell" className={`${td} text-sm text-muted`}>
                {r.was ? (
                  <>
                    <span className="sm:hidden">Agreed before: </span>“{r.was}”
                  </>
                ) : (
                  "Not in the agreed brief"
                )}
              </td>
              <td role="cell" className={`${td} text-ink`}>
                {r.terms || <span className="text-muted max-sm:hidden">–</span>}
              </td>
              <td role="cell" className={`${td} text-body sm:pr-0`}>
                {r.outcome}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** "Decision history · 4 changes": collapsed until opened; read-only. */
function DecisionHistorySection({ history }: { history: DecisionHistory }) {
  return (
    <details data-decision-history className="scroll-mt-20 group/history mt-7 border-t border-line pt-3 print:hidden">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-[15px] text-body hover:text-ink [&::-webkit-details-marker]:hidden">
        <span aria-hidden className="text-[10px] transition-transform group-open/history:rotate-90 motion-reduce:transition-none">
          ▶
        </span>
        <span>
          Decision history · {history.decisions} {history.decisions === 1 ? "change" : "changes"}
        </span>
      </summary>
      <div className="flex flex-col gap-1 pt-1">
        <p className="text-sm text-muted">How this brief got here, from your saved replies and decisions. Read-only.</p>
        <ol>
          {history.entries.map((e, i) => (
            <HistoryStep key={i} entry={e} />
          ))}
        </ol>
        {history.replies === 0 && <p className="py-1 text-muted">No client replies yet.</p>}
      </div>
    </details>
  );
}

/**
 * The Brief tab: one project document in one card. Title and chips, Summary,
 * Decisions, Deliverables beside Not included, Your additions, Open questions,
 * Your notes, Original request. Download PDF prints exactly this.
 */
export function BriefScreen(props: BriefScreenProps) {
  const { doc, dispatch, title, onRename, pendingReplies = 0, onMatchReply, onMessageCopied, confirmation } = props;
  const tone = useMessageTone();
  const d = briefDocumentOf(props);
  const markdown = () => documentToMarkdown(briefDocumentOf(props));
  const agreement = confirmation?.agreement;
  const shareButton = useRef<HTMLButtonElement | null>(null);
  // Agreed, and unchanged since: the header says so first, then what is still open.
  const agreed = agreement?.stage === "Agreed" && !d.agreement.includes(EDITED_AFTER);
  const verdict = readiness(props.result, props.edits);
  const changed = changedTimelines(d.timelines);
  const { wide = false } = props;
  const [side, setSide] = useState(false);
  const sideButton = useRef<HTMLButtonElement | null>(null);
  const closeSide = useCallback(() => {
    setSide(false);
    sideButton.current?.focus({ preventScroll: true });
  }, []);
  const record = (
    <AgreementRecordLines
      bar={wide}
      lines={d.agreement}
      stage={agreement?.stage}
      detail={agreement?.detail}
      times={confirmation?.link?.times}
      onShare={() => {
        shareButton.current?.scrollIntoView({ block: "center" });
        shareButton.current?.click();
      }}
    />
  );

  return (
    <div className={`flex w-full min-w-0 flex-col gap-3 ${wide ? "" : "mx-auto max-w-[760px]"}`}>
      {wide && record}
      <Toolbar
        wide={wide}
        extra={
          d.decisions.length > 0 && (
            <button ref={sideButton} type="button" data-side-toggle aria-expanded={side} className={btnSecondary} onClick={() => setSide(!side)}>
              Jump to a decision
            </button>
          )
        }
        agreed={agreed} shareButton={shareButton} confirmation={confirmation} markdown={markdown} title={d.title} onMatchReply={onMatchReply} />
      {pendingReplies > 0 && onMatchReply && (
        <p className="flex flex-wrap items-center gap-x-2 rounded-xl bg-unclear-bg px-[18px] py-1.5 text-sm font-medium text-unclear-fg print:hidden">
          {pendingReplies === 1 ? "1 proposed update is" : `${pendingReplies} proposed updates are`} waiting.
          <button type="button" className={btnQuiet} onClick={onMatchReply}>
            Open Client reply
          </button>
        </p>
      )}

      {!wide && record}

      <div className={wide ? `grid items-start gap-3 print:block ${side ? besidePanel : "grid-cols-[minmax(0,1fr)]"}` : "contents"}>
      <div className="rounded-xl border border-line bg-white px-5 py-7 sm:px-12 sm:py-10 lg:px-8 lg:py-6 print:border-0 print:p-0">
        {/* Printed alone (Download PDF): no buttons or inputs. */}
        <article data-print-brief data-tour="brief" className="flex min-w-0 flex-col gap-7 lg:gap-5 print:gap-6">
          <header data-doc-section="header" data-quiet-actions className="flex flex-col gap-2.5">
            <p className={`${monoLabel} text-muted`}>Project brief · {formatIsoDate(d.date)}{d.changes && d.changes.version > 1 ? ` · Version ${d.changes.version}` : ""}</p>
            {onRename ? (
              <EditableText as="h1" value={d.title} label="Rename the brief" onSave={onRename} className={`${pageTitle} text-[34px] leading-[1.1] sm:text-[42px] lg:text-[32px]`} />
            ) : (
              <h1 className={`${pageTitle} text-[34px] leading-[1.1] sm:text-[42px] lg:text-[32px]`}>{title}</h1>
            )}
            {d.by && (
              <p data-prepared-by className="text-[15px] text-muted">
                {confirmation?.onName ? <EditableText value={preparedBy(d.by)} editValue={d.by} label="Your name" onSave={confirmation.onName} /> : preparedBy(d.by)}
              </p>
            )}
            {agreed && (
              <p className="py-1.5 pl-1">
                <AgreedStamp parts={agreedParts(confirmation?.state)} brief={props.saved?.createdAt} />
              </p>
            )}
            <p className="flex flex-wrap gap-2">
              <Pill tone="confirmed">
                {d.settled.num} of {d.settled.den} decisions settled
              </Pill>
              <Pill tone="missing">
                {d.openQuestions} {d.openQuestions === 1 ? "question" : "questions"} open
              </Pill>
              <span data-readiness={verdict.ready ? "ready" : "blocked"} title={verdict.ready ? undefined : `Still open: ${verdict.blockers.map((b) => b.name).join(", ")}`}>
                <Pill wrap tone={verdict.ready ? "confirmed" : "unclear"} icon={verdict.ready ? undefined : CircleAlert}>{agreed && !verdict.ready ? stillOpen(verdict.blockers) : verdict.label}</Pill>
              </span>
              {agreement && !agreed && (
                <span data-agreement className="print:hidden">
                  <Pill wrap tone={STAGE_TONE[agreement.stage]} icon={STAGE_ICONS[agreement.stage]}>
                    {agreement.stage}
                    {agreement.detail && <span data-agreement-detail>&nbsp;· {agreement.detail}</span>}
                  </Pill>
                </span>
              )}
            </p>
            {d.changes && (
              <p data-change-tally className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[15px] font-medium text-ink">
                <span>
                  {/* Never split inside "+₹4,000". */}
                  {d.changes.line.split(" · ").map((part, i) => (
                    <Fragment key={i}>
                      {i > 0 && " · "}
                      <span className={i > 0 ? "whitespace-nowrap" : undefined}>{part}</span>
                    </Fragment>
                  ))}
                </span>
                {d.changes.waiting && <span className="font-normal text-unclear-fg">{d.changes.waiting}</span>}
              </p>
            )}
          </header>

          <Section
            id="summary"
            className="relative"
            tour="brief-summary"
            aside={!d.summary.edited && <span className="print:hidden"><InfoTip label="Who writes the summary" align="left">Written by code from settled facts only; it updates as the brief does.</InfoTip></span>}
          >
            <Summary d={d} dispatch={dispatch} />
          </Section>

          <Section id="decisions" tour="brief-decisions">
            {d.decisions.length === 0 ? <Empty>None</Empty> : <DecisionTable rows={d.decisions} timelines={d.timelines} dispatch={dispatch} />}
            {/* On screen each row has its History; printed, the decisions that changed are listed. */}
            {changed.length > 0 && (
              <div data-print-timelines className="hidden text-[13px] text-body print:block">
                <h3 className="font-semibold text-ink">{HOW_DECIDED}</h3>
                {changed.map((t) => (
                  <div key={t.key} className="print:break-inside-avoid">
                    <p className="pt-1 font-medium">{t.name}</p>
                    <ol className="pl-4">
                      {t.steps.map((s, i) => (
                        <li key={i}>{stepLine(s)}</li>
                      ))}
                    </ol>
                  </div>
                ))}
              </div>
            )}
          </Section>

          <div className="grid gap-x-8 gap-y-7 sm:grid-cols-2 lg:gap-y-5">
            <Section id="deliverables" tour="brief-deliverables">
              {d.deliverables.length === 0 ? (
                <Empty>{d.settled.num === 0 ? "Nothing is settled yet. Send the questions first." : "No features or pages are settled yet. Ask for them on the Review tab."}</Empty>
              ) : (
                <ul>
                  {d.deliverables.map((l) => (
                    <LineRow key={l.line.id} l={l} dispatch={dispatch} checkable />
                  ))}
                </ul>
              )}
            </Section>

            <Section id="scope" hideTitle>
              <SubList title={d.scope.notIncluded} lines={d.scope.outOfScope} dispatch={dispatch} strike main />
              <SubList title={SCOPE_PARTS[1]} lines={d.scope.later} dispatch={dispatch} />
              {/* Nothing owed by the client: no line at all, never "None" beside open questions. */}
              {d.scope.waiting.length > 0 && <SubList title={SCOPE_PARTS[2]} lines={d.scope.waiting} dispatch={dispatch} />}
              {d.scope.openTopics.length > 0 && (
                <div data-open-topics className="mt-2 flex flex-col gap-1 print:break-inside-avoid">
                  {d.scope.waiting.length === 0 && <h3 className={`${monoLabel} text-muted`}>{SCOPE_PARTS[2]}</h3>}
                  <p className="text-[15px] leading-normal text-body">
                    <span className="text-muted">{OPEN_TOPICS}</span> {d.scope.openTopics.join(", ")}
                  </p>
                </div>
              )}
              {d.scope.context.length > 0 && <SubList title="Context from the client" lines={d.scope.context} dispatch={dispatch} />}
              {d.scope.askedYou.length > 0 && (
                <div className="flex flex-col gap-1">
                  <h3 className={`${monoLabel} text-muted`}>Client asked you to</h3>
                  <ul>
                    {d.scope.askedYou.map((n) => (
                      <li key={n.id} className={rowClass}>
                        <span className="text-[15px] text-body">“{n.text}”</span> <Sources sources={[n.id]} />
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Section>
          </div>

          <Additions d={d} dispatch={dispatch} />

          <Section id="questions" tour="brief-questions">
            {d.questions.length === 0 ? (
              <Empty>{d.openQuestions === 0 ? "No questions left. Share the brief for confirmation next." : "No questions are ticked. Tick some on the Review tab."}</Empty>
            ) : (
              <ol className="flex flex-col">
                {d.questions.map((q, i) => (
                  <li key={q.id} data-quiet-actions className={`${rowClass} flex-nowrap`}>
                    <span className="w-5 shrink-0 pt-px text-[15px] text-muted">{i + 1}.</span>
                    <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
                      <EditableText
                        value={q.text}
                        label={`Edit question: ${q.text}`}
                        onSave={(text) => dispatch({ type: "editQuestion", id: q.id, text })}
                        className="text-[15px] text-ink"
                      />
                      {questionTag(q) && <Tag label={questionTag(q)!} />}
                    </span>
                  </li>
                ))}
              </ol>
            )}
            {untickedLine(d.unticked) && <p className="text-sm text-muted">{untickedLine(d.unticked)}</p>}
            {d.questions.length > 0 && <MessageToneToggle doc={doc} />}
            <span className="flex flex-wrap items-center gap-x-3 print:hidden">
              <CopyButton label="Copy client message" getText={() => messageIn(tone, doc)} onCopied={onMessageCopied} />
              <EmailLink subject={emailSubject(title)} body={messageIn(tone, doc)} onSent={onMessageCopied} />
            </span>
          </Section>

          {/* Empty notes stay editable on screen but are left out of the PDF, as of Copy and .md. */}
          <Section id="notes" noPrint={!d.notes.trim()}>
            <label htmlFor="your-notes" className="text-sm text-muted print:hidden">
              For you: saved with this brief, included in Copy and downloads, never shown as the client’s.
            </label>
            <textarea
              id="your-notes"
              rows={2}
              className="w-full resize-y rounded-[10px] border border-line-strong bg-field p-3 text-base leading-relaxed"
              placeholder="Anything you want to remember about this project…"
              value={d.notes}
              onChange={(e) => dispatch({ type: "editNotes", text: e.target.value })}
            />
            <p className="hidden whitespace-pre-wrap text-body print:block">
              {d.notes.trim()} <Tag label="Added by you" />
            </p>
          </Section>

          <Section id="original">
            <OriginalRequest d={d} />
          </Section>

          {d.hidden.length > 0 && (
            <section className="flex flex-col gap-1 print:hidden">
              <h2 className={`${monoLabel} text-muted`}>Hidden by you · left out of Copy and downloads</h2>
              <ul>
                {d.hidden.map((line) => (
                  <li key={line.id} className={`${rowClass} items-center`}>
                    <span className="min-w-0 flex-1 text-muted line-through">{line.text}</span>
                    <button type="button" className={btnQuiet} aria-label={`Restore: ${line.text}`} onClick={() => dispatch({ type: "restoreLine", id: line.id })}>
                      Restore
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <AgreementRecordLines lines={d.agreement} foot />
          {d.changes && <ChangesSection table={d.changes} />}
        </article>

        {/* In the same card, but outside what Download PDF prints; Copy and .md never include it. */}
        {props.history && <DecisionHistorySection history={props.history} />}
      </div>
      {wide && side && <BriefSide blockers={verdict.blockers} rows={d.decisions} onAskClient={d.openQuestions > 0 ? props.onAskClient : undefined} onClose={closeSide} />}
      </div>
    </div>
  );
}
