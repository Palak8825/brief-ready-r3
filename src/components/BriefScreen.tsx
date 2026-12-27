"use client";

import { useState, type ReactNode } from "react";
import { CopyButton } from "@/components/CopyButton";
import { downloadMarkdown, printBrief } from "@/components/export";
import { AddForm, btnMuted, btnQuiet, btnSecondary, EditableText, monoLabel, pageTitle, Pill, type Tone } from "@/components/ui";
import { EmailLink } from "@/components/EmailLink";
import { clientMessage, type BriefDoc, type BriefEdits, type DocLine, type EditAction } from "@/lib/brief-doc";
import {
  buildBriefDocument,
  decisionDetail,
  documentToMarkdown,
  lineEvidence,
  NO_VALUE,
  noAdditions,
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
import { formatDay } from "@/lib/briefs";
import { readiness } from "@/lib/readiness";
import { formatIsoDate } from "@/lib/copy";
import { BRIEF_COPIED_TOAST, BRIEF_COPY_HINT } from "@/lib/export";
import type { DecisionHistory, HistoryEntry, HistoryOutcome } from "@/lib/decision-history";
import type { Sentence } from "@/lib/sentences";
import type { AnalyzeResponse } from "@/lib/types";

type Dispatch = (action: EditAction) => void;

/** Every label in one colour scheme: evidence (Settled), your decisions and edits (… by you), still open. */
const TAG_TONE: Record<DecisionStatus | typeof SUMMARY_EDITED, Tone> = {
  Settled: "confirmed",
  "Settled by you": "added",
  "Set by you": "added",
  "Added by you": "added",
  "Edited by you": "added",
  Unclear: "unclear",
  Missing: "missing",
};

function Tag({ label }: { label: keyof typeof TAG_TONE }) {
  return <Pill tone={TAG_TONE[label]}>{label}</Pill>;
}

export interface BriefScreenProps {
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
  /** How the brief got here (decision-history.ts). Shown after the document; never in Copy, PDF or .md. */
  history?: DecisionHistory;
}

/** "Copy · PDF · .md": every way of getting the brief out, together (the Brief tour's last step). */
function Toolbar({ markdown, title }: { markdown: () => string; title: string }) {
  return (
    <div data-tour="brief-send" className="flex flex-wrap items-center gap-2 self-start sm:self-end print:hidden">
      <span title={BRIEF_COPY_HINT}>
        <CopyButton label="Copy" ariaLabel="Copy brief" getText={markdown} toast={BRIEF_COPIED_TOAST} />
      </span>
      <button type="button" className={btnSecondary} aria-label="Download PDF" onClick={() => printBrief(title)}>
        PDF
      </button>
      <button type="button" className={btnSecondary} aria-label="Download .md" onClick={() => downloadMarkdown(title, markdown())}>
        .md
      </button>
    </div>
  );
}

/** The document the screen shows, and every export: one builder. */
export function briefDocumentOf(p: Pick<BriefScreenProps, "result" | "doc" | "edits" | "title" | "date" | "replies">): BriefDocument {
  return buildBriefDocument({ title: p.title, date: p.date, analysis: p.result, doc: p.doc, edits: p.edits, replies: p.replies });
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
            {line.clarified && <span className="ml-2 text-xs text-ink">Clarified in reply</span>}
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
    <span className={className}>{r.value ?? NO_VALUE}</span>
  ) : (
    <EditableText
      value={r.value ?? NO_VALUE}
      editValue={r.value ?? ""}
      label={`Set ${r.name}`}
      onSave={(text) => dispatch({ type: "setDecision", decision: r.key, text, original: r.original })}
      className={className}
      actions={
        r.status === "Set by you" ? (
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
function DecisionTable({ rows, dispatch }: { rows: DecisionRow[]; dispatch: Dispatch }) {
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
          return (
            <tr
              key={r.key}
              role="row"
              data-decision={r.key}
              data-quiet-actions
              className="group/row max-sm:flex max-sm:flex-wrap max-sm:items-center max-sm:gap-x-3 max-sm:gap-y-1 max-sm:border-b max-sm:border-line-soft max-sm:py-3 max-sm:last:border-b-0"
            >
              <th role="rowheader" scope="row" className={`${td} text-left font-medium text-body max-sm:flex-1`}>
                {r.name}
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
        <p className="text-sm text-muted">Nothing yet. A value you set or a deliverable you add is listed here, apart from the client’s decisions.</p>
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
      <p data-summary className="text-[16px] leading-relaxed text-ink">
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

function SubList({ title, lines, dispatch, strike, main }: { title: string; lines: DocumentLine[]; dispatch: Dispatch; strike?: boolean; /** Out of scope reads as a section of its own, beside Deliverables. */ main?: boolean }) {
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

/** "Decision history · 6 changes": collapsed until opened; read-only. */
function DecisionHistorySection({ history }: { history: DecisionHistory }) {
  return (
    <details data-decision-history className="group/history mt-7 border-t border-line pt-3 print:hidden">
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
 * Decisions, Deliverables beside Out of scope, Your additions, Open questions,
 * Your notes, Original request. Download PDF prints exactly this.
 */
export function BriefScreen(props: BriefScreenProps) {
  const { doc, dispatch, title, onRename, pendingReplies = 0, onMatchReply, onMessageCopied } = props;
  const d = briefDocumentOf(props);
  const markdown = () => documentToMarkdown(briefDocumentOf(props));
  const verdict = readiness(props.result, props.edits);

  return (
    <div className="mx-auto flex w-full max-w-[900px] flex-col gap-3">
      <Toolbar markdown={markdown} title={d.title} />
      {pendingReplies > 0 && onMatchReply && (
        <p className="flex flex-wrap items-center gap-x-2 rounded-xl bg-unclear-bg px-[18px] py-1.5 text-sm font-medium text-unclear-fg print:hidden">
          {pendingReplies === 1 ? "1 proposed update is" : `${pendingReplies} proposed updates are`} waiting.
          <button type="button" className={btnQuiet} onClick={onMatchReply}>
            Open Client reply
          </button>
        </p>
      )}

      <div className="rounded-xl border border-line bg-white px-5 py-7 sm:px-12 sm:py-10 print:border-0 print:p-0">
        {/* Printed alone (Download PDF): no buttons or inputs. */}
        <article data-print-brief data-tour="brief" className="flex min-w-0 flex-col gap-7 print:gap-6">
          <header data-doc-section="header" data-quiet-actions className="flex flex-col gap-2.5">
            <p className={`${monoLabel} text-muted`}>Project brief · {formatIsoDate(d.date)}</p>
            {onRename ? (
              <EditableText as="h1" value={d.title} label="Rename the brief" onSave={onRename} className={`${pageTitle} text-[34px] leading-[1.1] sm:text-[42px]`} />
            ) : (
              <h1 className={`${pageTitle} text-[34px] leading-[1.1] sm:text-[42px]`}>{title}</h1>
            )}
            <p className="flex flex-wrap gap-2">
              <Pill tone="confirmed">
                {d.settled.num} of {d.settled.den} decisions settled
              </Pill>
              <Pill tone="missing">
                {d.openQuestions} {d.openQuestions === 1 ? "question" : "questions"} open
              </Pill>
              <span data-readiness={verdict.ready ? "ready" : "blocked"} title={verdict.ready ? undefined : `Still open: ${verdict.blockers.map((b) => b.name).join(", ")}`}>
                <Pill tone={verdict.ready ? "confirmed" : "unclear"}>{verdict.label}</Pill>
              </span>
            </p>
          </header>

          <Section
            id="summary"
            className="relative"
            tour="brief-summary"
            aside={!d.summary.edited && <span className="text-[13px] text-muted print:hidden">Written by code from settled facts only; it updates as the brief does.</span>}
          >
            <Summary d={d} dispatch={dispatch} />
          </Section>

          <Section id="decisions" tour="brief-decisions">
            {d.decisions.length === 0 ? <Empty>None</Empty> : <DecisionTable rows={d.decisions} dispatch={dispatch} />}
          </Section>

          <div className="grid gap-x-8 gap-y-7 sm:grid-cols-2">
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
              <SubList title={SCOPE_PARTS[0]} lines={d.scope.outOfScope} dispatch={dispatch} strike main />
              <SubList title={SCOPE_PARTS[1]} lines={d.scope.later} dispatch={dispatch} />
              {/* Nothing owed by the client: no line at all, never "None" beside open questions. */}
              {d.scope.waiting.length > 0 && <SubList title={SCOPE_PARTS[2]} lines={d.scope.waiting} dispatch={dispatch} />}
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
              <Empty>{d.openQuestions === 0 ? "No questions left." : "No questions are ticked. Tick some on the Review tab."}</Empty>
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
            <span className="flex flex-wrap items-center gap-x-3 print:hidden">
              <CopyButton label="Copy client message" getText={() => clientMessage(doc)} onCopied={onMessageCopied} />
              <EmailLink subject={`Questions about ${title}`} body={clientMessage(doc)} onSent={onMessageCopied} />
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

        </article>

        {/* In the same card, but outside what Download PDF prints; Copy and .md never include it. */}
        {props.history && <DecisionHistorySection history={props.history} />}
      </div>
    </div>
  );
}
