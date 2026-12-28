"use client";

import { CircleAlert, X } from "@/components/icons";
import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { ClientMessage, itemRowId } from "@/components/ClientMessage";
import { ConflictCard } from "@/components/ConflictCard";
import { MessageToneToggle, useMessageTone } from "@/components/MessageTone";
import { NextStep } from "@/components/NextStep";
import { DetectedLine } from "@/components/ProjectChecklist";
import { SourceButton, SourceProvider, useIsTarget, useOptionalHighlight, type Highlight } from "@/components/SourceHighlight";
import { SourceLabels, useRelabel, useSourceLabel } from "@/components/SourceLabels";
import { SummaryBar } from "@/components/SummaryBar";
import { SpeakerChoice } from "@/components/SpeakerChoice";
import { AddForm, btnMuted, btnPrimary, btnQuiet, btnSecondary, card, Dot, EditableText, EditTag, InfoTip, monoLabel, Pill, type Tone } from "@/components/ui";
import { besidePanel, slidePanel } from "@/components/ui-classes";
import { easierOf, easierTag } from "@/lib/easier";
import { messageIn } from "@/lib/hinglish";
import { EMPTY_EDITS, projectName, type BriefDoc, type BriefEdits, type DocQuestion, type EditAction } from "@/lib/brief-doc";
import type { ChecklistRow } from "@/lib/checklist";
import { decisionName, formatIsoDate, fulfilmentLabel, REVIEW_STATUS_NAMES, reasonLabel, reasonLabels } from "@/lib/copy";
import { openConflicts } from "@/lib/conflicts";
import { evidenceCheck, type CheckPart } from "@/lib/evidence-check";
import { wordsOf } from "@/lib/one-item";
import { readiness, type Readiness } from "@/lib/readiness";
import { emailSubject } from "@/lib/confirmation";
import { AtAGlance } from "@/components/AtAGlance";
import { atAGlance } from "@/lib/at-a-glance";
import { PRECOMPUTED_LABEL } from "@/lib/precomputed-label";
import { typeDecisionName, typeOf } from "@/lib/project-type";
import { findContradictions, passagesOf, type Proposal, type ReplyAction } from "@/lib/reply";
import type { Sentence } from "@/lib/sentences";
import { limitWord } from "@/lib/launch-range";
import { itemSources, NAMED_DAY_REASON, parkedKind, type BriefItem } from "@/lib/status";
import { DecideForm } from "@/components/DecideForm";
import { isLeftToYou } from "@/lib/decide";
import { openSuggestions, suggestedValue, ideasHeading, suggestionCount } from "@/lib/suggestions";
import type { AnalyzeResponse } from "@/lib/types";

type Dispatch = (action: EditAction) => void;

const spansOf = (item: BriefItem) => (item.offsets ? [item.offsets, ...(item.also ?? []).flatMap((a) => (a.offsets ? [a.offsets] : []))] : []);
const highlightOf = (item: BriefItem): Highlight => ({ key: `item:${item.id}`, spans: spansOf(item), targets: [item.id] });
const missingHighlight = (decision: string): Highlight => ({ key: `decision:${decision}`, spans: [], targets: [`decision:${decision}`] });

/** Said once, in the tooltip beside the counts. */
export const CONFIRMED_MEANS =
  "Confirmed means stated in the client’s message and passed the evidence checks. It is not yet signed off by the client.";

/** Each status in one plain line: the tooltip on its pill, group title and selected item, and together behind the (i) beside the pills. */
export const STATUS_LEGEND: [Tone, string, string][] = [
  ["confirmed", "Confirmed", "the client said it clearly"],
  ["unclear", "Unclear", "said, but vague"],
  ["later", "Later", "agreed for a later phase"],
  ["missing", "Missing", "not mentioned yet"],
  ["out", "Out of scope", "the client ruled it out"],
];

/** "Confirmed: the client said it clearly"; undefined for a name that isn't a status (Note, Replaced). */
export function statusTip(name: string): string | undefined {
  const meaning = STATUS_LEGEND.find(([, n]) => n === name)?.[2];
  return meaning && `${name}: ${meaning}`;
}

/** The client agreed to it, for a later phase: shown as Later, not as something left to clear up. */
const isLater = (item: BriefItem) => parkedKind(item) === "deferred";
/** Unclear on Review: without what was put off until later. */
export const unclearCount = (result: { items: BriefItem[] }) => result.items.filter((i) => i.status === "Unclear" && !isLater(i)).length;

/** "Visual style: \"modern\"" → "Visual style" when the reasons already name the vague word. */
function unclearTitle(item: BriefItem): string {
  const m = item.label.match(/^(.+): "(.+)"$/);
  return m && item.reasons.includes(`vague: "${m[2]}"`) ? m[1] : item.label;
}
/** A logo has a deadline, not a launch: "Launch date before 15 January" → "Deadline before 15 January". Only how it is shown; the client's words are quoted as they are. */
export function logoLabels(result: AnalyzeResponse): AnalyzeResponse {
  if (typeOf(result) !== "logo") return result;
  return { ...result, items: result.items.map((i) => (i.decision === "launch_date" ? { ...i, label: i.label.replace(/^launch(?:\s+date)?\b/i, "Deadline") } : i)) };
}
const unclearReasons = (item: BriefItem) => reasonLabels(item.reasons.filter((r) => !r.startsWith("stated as ")));

/** "1 retry", "2 retries": transient model errors absorbed by an automatic retry. */
function retryCount(n: number): string {
  return `${n} ${n === 1 ? "retry" : "retries"}`;
}

function checksLine(item: BriefItem, review: AnalyzeResponse["meta"]["reviewStatus"]): string {
  const parts = [item.fromReply ? "Exact quote found in the client’s reply" : "Exact quote found"];
  // Settled by you: what made the client's answer unclear is still shown, never "no hedging".
  const unclear = item.settledByYou ? reasonLabels(item.reasons.filter((r) => r !== "settled by you" && !r.startsWith("stated as "))) : [];
  if (unclear.length) parts.push(`client said it loosely: ${unclear.join(", ")}`);
  else parts.push(item.reasons.includes("milestone condition") ? reasonLabel("milestone condition") : "no negation or hedging");
  // The AI review ran on the original request only; reply answers were accepted by you.
  if (item.settledByYou) parts.push("settled by you (the client's answer was not clear)");
  else if (item.fromReply) parts.push("accepted by you");
  else if (review === "done") parts.push("AI check: no doubts");
  else if (review === "disabled") parts.push("AI check: off");
  if (item.parsedDate) {
    // "on or before 26 Jan 2027 (Republic Day = 26 January)"
    const limit = limitWord(item.parsedDate, item.launch)?.toLowerCase();
    const day = item.reasons.find((r) => r.startsWith(`${NAMED_DAY_REASON}: `));
    parts.push(`date: ${limit ? `${limit} ` : ""}${formatIsoDate(item.parsedDate)}${day ? ` (${reasonLabel(day)})` : ""}`);
  }
  if (item.fulfilment?.length) parts.push(fulfilmentLabel(item.fulfilment));
  if (item.reasons.includes("stated as preferred")) parts.push("a preference");
  return parts.join(" · ");
}

function rowName(result: AnalyzeResponse, row: ChecklistRow): string {
  const label = result.items.find((i) => i.id === row.itemIds[0])?.label;
  return typeDecisionName(row.decision, typeOf(result)) ?? decisionName(row.decision, label);
}

// ---------------------------------------------------------------- the grouped list

function GroupTitle({ title, count }: { title: string; count: number }) {
  return (
    <h3 title={statusTip(title)} className="border-b border-line-soft bg-field px-4 py-2 text-sm font-semibold text-ink">
      {title} <span className="font-normal text-muted">{count}</span>
    </h3>
  );
}

/** "Exact words found ✓ · no hedging · AI review: kept"; amber where a check lowered the item. */
function EvidenceLine({ parts, later }: { parts: readonly CheckPart[]; later: boolean }) {
  return (
    <span data-evidence className="col-start-2 col-end-[-1] text-xs leading-normal lg:text-[13px] text-muted max-sm:row-start-3">
      Evidence check:{" "}
      {parts.map((p, i) => (
        <span key={p.text}>
          {i > 0 && " · "}
          <span className={p.tone === "warn" ? (later ? "text-later-fg" : "text-unclear-fg") : i === 0 ? "text-ok-fg" : undefined}>{p.text}</span>
        </span>
      ))}
    </span>
  );
}

/**
 * One compact row: dot, label, short quote, source. The whole row is a button:
 * it outlines its exact words in the client's message and fills the detail
 * panel. A click on those words comes back here (itemRowId).
 */
function ItemRow({
  highlight,
  rowId,
  tour,
  label,
  tone,
  status,
  note,
  item,
  review,
}: {
  highlight: Highlight;
  rowId?: string;
  tour?: string;
  label: string;
  tone: Tone;
  status: string;
  /** Read out with the status (why an item is unclear); shown in the detail panel. */
  note?: string;
  item?: BriefItem;
  /** How the AI review went: with it, the row says how its words were checked. */
  review?: AnalyzeResponse["meta"]["reviewStatus"];
}) {
  const api = useOptionalHighlight();
  const source = useSourceLabel();
  const selected = useIsTarget(...highlight.targets);
  return (
    <li id={rowId} data-tour={tour} className="scroll-my-24 border-b border-line-soft last:border-b-0">
      <button
        type="button"
        data-source-trigger
        aria-pressed={selected}
        className={`grid min-h-11 w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 border-l-[3px] py-2 pr-4 pl-[13px] text-left text-[15px] sm:grid-cols-[auto_minmax(0,12rem)_minmax(0,1fr)_auto] lg:grid-cols-[auto_minmax(0,14rem)_minmax(0,1fr)_auto] pointer-fine:min-h-10 ${
          selected ? "border-ink bg-selected" : "border-transparent hover:bg-field"
        }`}
        onClick={() => api?.toggle(highlight)}
      >
        <Dot tone={tone} />
        <span className="font-medium text-ink">
          {label}
          <span className="sr-only">
            {" "}
            · {status}
            {note && ` · ${note}`}
          </span>
        </span>
        {item?.quote ? <span className="truncate text-muted max-sm:col-start-2 max-sm:row-start-2 max-sm:text-sm">“{wordsOf([item])}”</span> : <span className="max-sm:hidden" />}
        {item && <span className="text-xs text-muted max-sm:col-start-3 max-sm:row-start-1">{item.offsets ? itemSources(item).map(source).join(", ") : "No source"}</span>}
        {item && review && <EvidenceLine parts={evidenceCheck(item, review)} later={isLater(item)} />}
      </button>
    </li>
  );
}

/** A closed line of the list. It opens by itself while the selected item is one of its entries. */
function Fold({ summary, ids = [], line, children }: { summary: ReactNode; ids?: string[]; line?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const pointedAt = useIsTarget(...ids);
  return (
    <details data-fold={line} open={open || pointedAt} onToggle={(e) => setOpen(e.currentTarget.open)} className="group border-t border-line-soft">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-x-4 bg-field px-4 py-2 text-sm hover:bg-selected pointer-fine:min-h-9 [&::-webkit-details-marker]:hidden">
        {summary}
        <span aria-hidden className="ml-auto shrink-0 text-[10px] text-muted transition-transform group-open:rotate-90 motion-reduce:transition-none">
          ▶
        </span>
      </summary>
      {children}
    </details>
  );
}

/** "Not needed yet (3) · only if the project grows": the quieter folds under the statuses. */
function QuietFold({ title, count, note, ids, children }: { title: string; count: number; note?: string; ids?: string[]; children: ReactNode }) {
  return (
    <Fold
      ids={ids}
      summary={
        <span className="text-muted">
          <span className="font-medium text-body">
            {title} ({count})
          </span>
          {note && ` · ${note}`}
        </span>
      }
    >
      <ul className="divide-y divide-line-soft border-t border-line-soft text-sm">{children}</ul>
    </Fold>
  );
}

function Entry({ ids, children }: { ids: string[]; children: ReactNode }) {
  const active = useIsTarget(...ids);
  return <li className={`flex flex-col gap-0.5 px-4 py-2.5 ${active ? "bg-selected" : ""}`}>{children}</li>;
}

function SentenceEntry({ result, id, text, note }: { result: AnalyzeResponse; id: string; text: string; note: string }) {
  const source = useSourceLabel();
  const sentence = result.sentences.find((s) => s.id === id);
  return (
    <Entry ids={[`sentence:${id}`]}>
      <p className="flex flex-wrap items-center gap-x-1 text-ink">
        “{text}”
        <SourceButton sourceKey={`sentence:${id}`} spans={sentence ? [{ start: sentence.start, end: sentence.end }] : []} targets={[`sentence:${id}`]} label={source(id)} />
      </p>
      <p className="text-[13px] text-muted">{note}</p>
    </Entry>
  );
}

function SortedList({ result }: { result: AnalyzeResponse }) {
  const source = useSourceLabel();
  const byId = new Map(result.items.map((i) => [i.id, i]));
  const of = (status: BriefItem["status"]) => result.items.filter((i) => i.status === status);
  const rows = (state: ChecklistRow["state"]) => result.checklist.filter((r) => r.state === state);
  const confirmed = of("Confirmed").filter((i) => !i.decidedValue);
  // "u decide" → your choice: settled, but never listed as something the client confirmed.
  const decided = of("Confirmed").filter((i) => i.decidedValue);
  // The tour's "Exact words" step: the first Confirmed row with a source.
  const firstSourced = confirmed.findIndex((i) => i.offsets);
  const later = result.items.filter(isLater);
  const unclear = of("Unclear").filter((i) => !isLater(i));
  const out = of("OutOfScope");
  const corrected = of("Superseded");
  const rejected = of("Rejected");
  const missing = rows("Missing");
  const dormant = rows("Dormant");
  // "Share some sample designs": asked of you, kept apart from sentences with no requirement.
  const askedYou = result.notUsed.filter((n) => n.askedYou);
  const notUsed = result.notUsed.filter((n) => !n.askedYou);

  return (
    <section id="client-said" aria-labelledby="trace-heading" className={`${card} min-w-0 scroll-mt-4 overflow-hidden`}>
      <h2 id="trace-heading" className="sr-only">
        What the client said, sorted
      </h2>

      {confirmed.length > 0 && (
        <>
          <GroupTitle title="Confirmed" count={confirmed.length} />
          <ul>
            {confirmed.map((item, index) => (
              <ItemRow
                key={item.id}
                highlight={highlightOf(item)}
                rowId={itemRowId(item.id)}
                tour={index === firstSourced ? "confirmed-row" : undefined}
                label={item.label}
                tone="confirmed"
                status="Confirmed"
                item={item}
                review={result.meta.reviewStatus}
              />
            ))}
          </ul>
        </>
      )}

      {decided.length > 0 && (
        <>
          <GroupTitle title="Decided by you" count={decided.length} />
          <ul>
            {decided.map((item) => (
              <ItemRow
                key={item.id}
                highlight={highlightOf(item)}
                rowId={itemRowId(item.id)}
                label={decisionName(item.decision, item.label)}
                tone="added"
                status="Decided by you"
                note={item.decidedValue}
                item={item}
                review={result.meta.reviewStatus}
              />
            ))}
          </ul>
        </>
      )}

      {unclear.length > 0 && (
        <>
          <GroupTitle title="Unclear" count={unclear.length} />
          <ul>
            {unclear.map((item) => (
              <ItemRow
                key={item.id}
                highlight={highlightOf(item)}
                rowId={itemRowId(item.id)}
                label={unclearTitle(item)}
                tone="unclear"
                status="Unclear"
                note={unclearReasons(item).join(" · ")}
                item={item}
                review={result.meta.reviewStatus}
              />
            ))}
          </ul>
        </>
      )}

      {later.length > 0 && (
        <>
          <GroupTitle title="Later" count={later.length} />
          <ul>
            {later.map((item) => (
              <ItemRow
                key={item.id}
                highlight={highlightOf(item)}
                rowId={itemRowId(item.id)}
                label={item.label}
                tone="later"
                status="Later"
                note={unclearReasons(item).join(" · ")}
                item={item}
                review={result.meta.reviewStatus}
              />
            ))}
          </ul>
        </>
      )}

      {out.length > 0 && (
        <>
          <GroupTitle title="Out of scope" count={out.length} />
          <ul>
            {out.map((item) => (
              <ItemRow key={item.id} highlight={highlightOf(item)} rowId={itemRowId(item.id)} label={item.label} tone="out" status="Out of scope" item={item} review={result.meta.reviewStatus} />
            ))}
          </ul>
        </>
      )}

      {missing.length > 0 && (
        <Fold
          line="missing"
          ids={missing.map((r) => `decision:${r.decision}`)}
          summary={
            <>
              <h3 title={statusTip("Missing")} className="shrink-0 font-semibold text-ink">
                Missing <span className="font-normal text-muted">{missing.length}</span>
              </h3>
              <span className="min-w-0 flex-1 text-muted sm:text-right">{missing.map((r) => rowName(result, r)).join(" · ")}</span>
            </>
          }
        >
          <ul className="border-t border-line-soft">
            {missing.map((row) => (
              <ItemRow key={row.decision} highlight={missingHighlight(row.decision)} label={rowName(result, row)} tone="missing" status="Missing" />
            ))}
          </ul>
        </Fold>
      )}

      {(result.notes?.length ?? 0) > 0 && (
        <QuietFold title="Notes" count={result.notes!.length} note="context, not a deliverable" ids={result.notes!.map((n) => `note:${n.id}`)}>
          {result.notes!.map((n) => (
            <Entry key={n.id} ids={[`note:${n.id}`]}>
              <span className="font-medium text-ink">{n.text}</span>
              <p className="flex flex-wrap items-center gap-x-1 text-body">
                “{n.quote}”
                <SourceButton sourceKey={`note:${n.id}`} spans={[n.offsets]} targets={[`note:${n.id}`]} label={source(n.sentenceId)} describe={n.text} />
              </p>
              <p className="text-[13px] text-muted">Context from the client, not a deliverable. Nothing is asked about it.</p>
            </Entry>
          ))}
        </QuietFold>
      )}

      {dormant.length > 0 && (
        <QuietFold title="Not needed yet" count={dormant.length} note="only if the project grows">
          {dormant.map((row) => (
            <li key={row.decision} className="flex flex-wrap items-center justify-between gap-x-3 px-4 py-2 text-muted">
              <span className="font-medium">{rowName(result, row)}</span>
              <span>{row.note && reasonLabel(row.note)}</span>
            </li>
          ))}
        </QuietFold>
      )}

      {corrected.length > 0 && (
        <QuietFold
          title={corrected.some((i) => i.reasons.some((r) => r.startsWith("clarified by "))) ? "Corrected or clarified by the client" : "Corrected by the client"}
          count={corrected.length}
          ids={corrected.map((i) => i.id)}
        >
          {corrected.map((item) => {
            const later = item.supersededBy ? byId.get(item.supersededBy) : undefined;
            return (
              <Entry key={item.id} ids={[item.id]}>
                <span className="font-medium text-ink">{item.label}</span>
                <p className="flex flex-wrap items-center gap-x-1 text-body">
                  <span className="line-through decoration-muted">“{item.quote}”</span>
                  <SourceButton sourceKey={`item:${item.id}`} spans={spansOf(item)} targets={[item.id]} label={item.offsets ? source(item.sentenceId) : "No source"} describe={item.label} />
                </p>
                {later && (
                  <p className="flex flex-wrap items-center gap-x-1 text-body">
                    <span aria-hidden>→</span>
                    <span className="sr-only">Replaced by</span>“{later.quote}”
                    <SourceButton sourceKey={`item:${later.id}`} spans={spansOf(later)} targets={[later.id]} label={itemSources(later).map(source).join(", ")} describe={later.label} />
                  </p>
                )}
              </Entry>
            );
          })}
        </QuietFold>
      )}

      {askedYou.length > 0 && (
        <QuietFold title="Client asked you to" count={askedYou.length} ids={askedYou.map((n) => `sentence:${n.sentenceId}`)}>
          {askedYou.map((n) => (
            <SentenceEntry key={n.sentenceId} result={result} id={n.sentenceId} text={n.text} note="For you to do, not a requirement for the site." />
          ))}
        </QuietFold>
      )}

      {notUsed.length > 0 && (
        <QuietFold title="Sentences with no requirement" count={notUsed.length} ids={notUsed.map((n) => `sentence:${n.sentenceId}`)}>
          {notUsed.map((n) => (
            <SentenceEntry key={n.sentenceId} result={result} id={n.sentenceId} text={n.text} note="No requirement was taken from this sentence. Check it yourself." />
          ))}
        </QuietFold>
      )}

      {rejected.length > 0 && (
        <QuietFold title="Rejected" count={rejected.length} note="the model’s quote isn’t in the message">
          {rejected.map((item) => (
            <li key={item.id} className="px-4 py-2 text-body">
              <span className="font-medium text-ink">{item.label}</span> · “{item.quote}” <span className="text-muted">· {reasonLabels(item.reasons).join(" · ")}</span>
            </li>
          ))}
        </QuietFold>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- the detail panel

/** What the panel says about the selected entry. */
interface Detail {
  tone: Tone;
  status: string;
  title: string;
  quote?: string;
  sources?: string[];
  /** "Why unclear:" and its text. */
  why: [string, string];
  item?: BriefItem;
}

/** The entry a highlight points at: an item, a Missing decision, or a sentence or note from the folded groups. */
function detailOf(target: string | undefined, result: AnalyzeResponse): Detail | null {
  if (!target) return null;
  const item = result.items.find((i) => i.id === target);
  if (item) {
    const base = { quote: wordsOf([item]), sources: item.offsets ? itemSources(item) : undefined, item };
    switch (item.status) {
      case "Confirmed":
        if (item.settledByYou && !item.fromReply) {
          const over = result.items.filter((i) => item.supersedes?.includes(i.id) && i.reasons.some((r) => r.startsWith("you chose ")));
          return { ...base, tone: "added", status: "Settled by you", title: item.label, why: ["Your choice", `the client said two things. You kept this${over.length ? ` over ${over.map((o) => `“${o.quote}”`).join(", ")}` : ""}.`] };
        }
        if (item.decidedValue)
          return { ...base, tone: "added", status: "Decided by you", title: `${decisionName(item.decision, item.label)}: ${item.decidedValue}`, why: ["Your choice", "the client left this to you. It counts as settled, and the confirmation link lets them approve it."] };
        return { ...base, tone: "confirmed", status: "Confirmed", title: item.label, why: ["Why confirmed", checksLine(item, result.meta.reviewStatus)] };
      case "Unclear":
        if (isLater(item)) return { ...base, tone: "later", status: "Later", title: item.label, why: ["Why later", unclearReasons(item).join(" · ")] };
        return { ...base, tone: "unclear", status: "Unclear", title: unclearTitle(item), why: ["Why unclear", unclearReasons(item).join(" · ")] };
      case "OutOfScope":
        return { ...base, tone: "out", status: "Out of scope", title: item.label, why: ["Why out of scope", reasonLabels(item.reasons).join(" · ")] };
      default:
        return { ...base, tone: "missing", status: "Replaced", title: item.label, why: ["Why replaced", reasonLabels(item.reasons).join(" · ")] };
    }
  }
  const [kind, id] = [target.slice(0, target.indexOf(":")), target.slice(target.indexOf(":") + 1)];
  if (kind === "decision") {
    const row = result.checklist.find((r) => r.decision === id);
    if (!row) return null;
    // An open decision that has evidence is shown through its item.
    const evidence = row.itemIds.find((x) => result.items.some((i) => i.id === x));
    if (row.state !== "Missing") return detailOf(evidence, result);
    return { tone: "missing", status: "Missing", title: rowName(result, row), why: ["Why missing", "this project needs it, and the client never mentioned it."] };
  }
  const note = result.notes?.find((n) => kind === "note" && n.id === id);
  if (note) return { tone: "missing", status: "Note", title: note.text, quote: note.quote, sources: [note.sentenceId], why: ["Context", "from the client, not a deliverable."] };
  const sentence = result.notUsed.find((n) => kind === "sentence" && n.sentenceId === id);
  if (sentence)
    return {
      tone: "missing",
      status: "Not used",
      title: sentence.askedYou ? "Client asked you to" : "No requirement here",
      quote: sentence.text,
      sources: [id],
      why: sentence.askedYou ? ["For you to do", "not a requirement for the site."] : ["Not used", "no requirement was taken from this sentence. Check it yourself."],
    };
  return null;
}

/** The question about this entry, as it is in "Send to client". */
function questionFor(target: string, doc: BriefDoc, result: AnalyzeResponse): DocQuestion | undefined {
  const decision = target.startsWith("decision:") ? target.slice(9) : null;
  const about = result.questions.filter(
    (q) => q.itemIds.includes(target) || (decision !== null && q.decision === decision) || (target.startsWith("sentence:") && q.sentenceId === target.slice(9)),
  );
  return about.map((q) => doc.questions.find((d) => d.id === q.id)).find((d) => d !== undefined);
}

function QuestionForm({ initial = "", label, button, onSave, onCancel }: { initial?: string; label: string; button: string; onSave: (text: string) => void; onCancel: () => void }) {
  const [text, setText] = useState(initial);
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) onSave(text.trim());
      }}
    >
      <textarea
        aria-label={label}
        autoFocus
        rows={3}
        placeholder="Type a question for the client…"
        className="w-full resize-y rounded-[10px] border border-line-strong bg-field px-3 py-2 text-base leading-normal text-ink placeholder:text-missing sm:text-[15px]"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onCancel();
        }}
      />
      <span className="flex flex-wrap gap-2">
        <button type="submit" className={btnPrimary} disabled={!text.trim()}>
          {button}
        </button>
        <button type="button" className={btnQuiet} onClick={onCancel}>
          Cancel
        </button>
      </span>
    </form>
  );
}

const checkboxId = (questionId: string) => `include-${questionId}`;

/** The selected entry: its words, where they are, why it has its status, and what to do about it. */
function SelectedPanel({ target, detail, doc, result, dispatch, chosen, onClose }: { /** Slid in beside the page: it can be closed. */ onClose?: () => void; target: string; detail: Detail; doc: BriefDoc; result: AnalyzeResponse; dispatch: Dispatch; chosen?: BriefEdits["chosen"] }) {
  const source = useSourceLabel();
  const relabel = useRelabel();
  const [form, setForm] = useState<"edit" | "add" | "decide" | null>(null);
  const [said, setSaid] = useState("");
  const q = questionFor(target, doc, result);
  const open = q && !q.answeredIn ? q : undefined;
  const { item } = detail;
  // "You decide" in the original message. A reply's own is decided on the Client reply tab, where it can be undone.
  const canDecide = !!item && !item.fromReply && isLeftToYou(item);

  /** Ticks the question and takes the visitor to it in "Send to client". */
  function ask(question: DocQuestion) {
    if (!question.included) dispatch({ type: "toggleQuestion", id: question.id });
    setSaid("Ticked in Send to client.");
    const box = document.getElementById(checkboxId(question.id));
    box?.focus({ preventScroll: true });
    box?.scrollIntoView({ block: "nearest" });
  }

  return (
    <section data-selected aria-labelledby="selected-title" className={`${card} flex flex-col gap-3 p-[18px] lg:p-4`}>
      <div className="flex items-center justify-between gap-2">
        <h2 className={`${monoLabel} text-muted`}>Selected</h2>
        <span title={statusTip(detail.status)} className={onClose && "ml-auto"}>
          <Pill tone={detail.tone}>{detail.status}</Pill>
        </span>
        {onClose && (
          <button type="button" data-close-selected aria-label="Close" title="Close (Esc)" className="-mr-2 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-field hover:text-ink pointer-fine:size-7" onClick={onClose}>
            <X aria-hidden className="size-4" />
          </button>
        )}
      </div>
      <p id="selected-title" className="text-lg leading-snug font-semibold text-ink lg:text-base">
        {detail.title}
      </p>
      {item?.fromReply && (
        <p className="text-[11px] font-semibold tracking-wide text-muted">
          FROM CLIENT REPLY · {itemSources(item).join(", ")}
          {item.settledByYou && " · SETTLED BY YOU"}
          {item.decidedValue && " · DECIDED BY YOU"}
        </p>
      )}
      {detail.quote && (
        <p className="rounded-[10px] bg-field px-3 py-2 text-[15px] leading-normal text-ink">
          “{detail.quote}”<span className="text-xs text-muted">{detail.sources ? ` · ${[...new Set(detail.sources.map(source))].join(", ")} · outlined in the message` : " · No source"}</span>
        </p>
      )}
      <p className="text-[15px] leading-relaxed text-body">
        <span className="font-semibold">{detail.why[0]}:</span> {relabel(detail.why[1])}
      </p>
      {q && form !== "edit" && (
        <p className="border-t border-line-soft pt-3 text-sm leading-normal text-muted">
          {q.answeredIn ? `Answered in ${source(q.answeredIn)}: ` : "Question: "}
          <span className="text-ink">{q.text}</span>
        </p>
      )}
      {form === "decide" && canDecide ? (
        <DecideForm
          topic={decisionName(item.decision, item.label)}
          suggested={item.decision === "project" || item.decision === "fulfilment" ? null : suggestedValue(result, item.decision)}
          onSave={(text) => {
            dispatch({ type: "decideItem", id: item.id, text });
            setForm(null);
            setSaid("Saved as decided by you.");
          }}
          onCancel={() => setForm(null)}
        />
      ) : form === "edit" && open ? (
        <QuestionForm
          initial={open.text}
          label="Edit the question about this"
          button="Save"
          onSave={(text) => {
            dispatch({ type: "editQuestion", id: open.id, text });
            setForm(null);
          }}
          onCancel={() => setForm(null)}
        />
      ) : form === "add" ? (
        <QuestionForm
          label="New question about this"
          button="Add question"
          onSave={(text) => {
            dispatch({ type: "addQuestion", text });
            setForm(null);
            setSaid("Added to Send to client.");
          }}
          onCancel={() => setForm(null)}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {item?.decidedValue && !item.fromReply ? (
            <button type="button" className={btnSecondary} onClick={() => dispatch({ type: "undoDecideItem", id: item.id })}>
              Undo my decision
            </button>
          ) : item && chosen && item.id in chosen ? (
            <button type="button" className={btnSecondary} onClick={() => dispatch({ type: "undoChooseStatement", id: item.id })}>
              Undo my choice
            </button>
          ) : open ? (
            <>
              {canDecide && (
                <button type="button" className={btnSecondary} onClick={() => setForm("decide")}>
                  Decide for the client
                </button>
              )}
              <button type="button" className={btnSecondary} onClick={() => ask(open)}>
                Ask the client
              </button>
              <button type="button" className={btnSecondary} aria-label="Edit the question" onClick={() => setForm("edit")}>
                Edit
              </button>
            </>
          ) : (
            <button type="button" className={btnSecondary} onClick={() => setForm("add")}>
              Ask about this
            </button>
          )}
        </div>
      )}
      <p aria-live="polite" className="text-sm text-muted empty:hidden">
        {said}
      </p>
    </section>
  );
}

function Selected({ fallback, ...props }: { fallback?: string; doc: BriefDoc; result: AnalyzeResponse; dispatch: Dispatch; chosen?: BriefEdits["chosen"] }) {
  const active = useOptionalHighlight()?.active;
  const target = [...(active?.targets ?? []), fallback].find((t) => detailOf(t, props.result));
  const detail = detailOf(target, props.result);
  return target && detail ? <SelectedPanel key={target} target={target} detail={detail} {...props} /> : null;
}

/**
 * Wide screens: the page at its full width, and the selected entry in a panel
 * that slides in at the right when one is picked (a row, highlighted words, a
 * blocker). ✕ or Escape closes it.
 */
function WithPanel({ children, ...props }: { children: ReactNode; doc: BriefDoc; result: AnalyzeResponse; dispatch: Dispatch; chosen?: BriefEdits["chosen"] }) {
  const api = useOptionalHighlight();
  const target = api?.active?.targets.find((t) => detailOf(t, props.result));
  const detail = detailOf(target, props.result);
  const clear = api?.clear;
  const shown = !!detail;
  useEffect(() => {
    if (!shown || !clear) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target instanceof Element ? e.target : null;
      // Escape in a field cancels the field; a dialog, the tour and the Ask panel have their own.
      if (e.key !== "Escape" || e.defaultPrevented || el?.closest("input:not([type=checkbox]), textarea, [data-ask-panel]") || document.querySelector("dialog[open], .driver-popover")) return;
      clear();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [shown, clear]);

  function close() {
    // Back to the row it came from, so the keyboard goes on from there.
    const from = document.querySelector<HTMLElement>('#client-said [data-source-trigger][aria-pressed="true"]');
    clear?.();
    from?.focus({ preventScroll: true });
  }
  return (
    <div className={`grid items-start gap-3 ${shown ? besidePanel : "grid-cols-[minmax(0,1fr)]"}`}>
      <div className="flex min-w-0 flex-col gap-3">{children}</div>
      {target && detail && (
        <div data-side-panel className={slidePanel}>
          <SelectedPanel key={target} target={target} detail={detail} onClose={close} {...props} />
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Send to client

function QuestionRow({ q, result, dispatch }: { q: DocQuestion; result: AnalyzeResponse; dispatch: Dispatch }) {
  const source = result.questions.find((x) => x.id === q.id);
  const easier = easierOf(source);
  const labelOf = useSourceLabel();
  const items = (source?.itemIds ?? []).map((id) => result.items.find((i) => i.id === id)).filter((i) => i !== undefined);
  const sentenceIds = [...new Set([...items.map((i) => i.sentenceId), ...(source?.sentenceId ? [source.sentenceId] : [])])].sort(
    (a, b) => Number(a.slice(1)) - Number(b.slice(1)),
  );
  const topic = source?.decision ? decisionName(source.decision, items[0]?.label) : source ? "Unused sentence" : null;
  const tags = [q.priority, topic, q.userAdded ? "Added by you" : undefined, easier && !q.edited ? easierTag(easier) : undefined].filter(Boolean);
  const targets = [
    ...(source?.itemIds ?? []),
    ...(source?.decision ? [`decision:${source.decision}`] : []),
    ...(source?.sentenceId ? [`sentence:${source.sentenceId}`] : []),
  ];

  return (
    <li data-hover-actions className="relative flex gap-1.5 py-1.5">
      <label htmlFor={checkboxId(q.id)} className="-ml-1 flex size-11 shrink-0 cursor-pointer items-start justify-center pt-[3px] pointer-fine:size-6">
        <input
          id={checkboxId(q.id)}
          type="checkbox"
          className="size-4 accent-ink"
          checked={q.included}
          aria-label={`Include in client message: ${q.text}`}
          onChange={() => dispatch({ type: "toggleQuestion", id: q.id })}
        />
      </label>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className={`text-[15px] leading-snug ${q.included ? "text-ink" : "text-muted"}`}>
          <EditableText
            value={q.text}
            label={`Edit question: ${q.text}`}
            onSave={(text) => dispatch({ type: "editQuestion", id: q.id, text })}
            actions={
              <button type="button" className={btnMuted} aria-label={`Remove question: ${q.text}`} onClick={() => dispatch({ type: "removeQuestion", id: q.id })}>
                Remove
              </button>
            }
          />
        </div>
        <p className="flex flex-wrap items-center gap-x-1 text-xs text-muted pointer-fine:min-h-6 pointer-fine:pr-28">
          {tags.join(" · ")}
          {/* Only a question about the client's words gets a source button: one with no sentence (a Missing decision) has nothing to show. */}
          {source && targets.length > 0 && sentenceIds.length > 0 && (
            <>
              <span aria-hidden>·</span>
              <SourceButton sourceKey={`question:${q.id}`} spans={q.spans} targets={targets} label={sentenceIds.map(labelOf).join(", ")} describe={`question “${q.text}”`} compact />
            </>
          )}
          {q.edited && <EditTag />}
        </p>
      </div>
    </li>
  );
}

function SendToClient({ doc, result, dispatch, ways }: { /** Wide screens: the language and the ways to send, under the questions. */ ways?: ReactNode; doc: BriefDoc; result: AnalyzeResponse; dispatch: Dispatch }) {
  const source = useSourceLabel();
  const [adding, setAdding] = useState(false);
  const open = doc.questions.filter((q) => !q.answeredIn);
  const answered = doc.questions.filter((q) => q.answeredIn);
  const included = open.filter((q) => q.included).length;
  return (
    <section id="client-questions" data-tour={ways ? "questions" : undefined} aria-labelledby="questions-heading" className={`${card} flex min-w-0 scroll-mt-4 flex-col gap-2 p-[18px] lg:scroll-mt-20 lg:p-4`}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="questions-heading" className="text-[15px] font-semibold text-ink">
          Send to client
        </h2>
        {open.length > 0 && (
          <span className="text-sm text-muted">
            {included} of {open.length} ticked
          </span>
        )}
      </div>
      {open.length === 0 ? (
        <p className="text-[15px] text-body">No open questions: the client covered everything. Next, open the Brief tab and share it for confirmation.</p>
      ) : (
        <ul className="flex flex-col">
          {open.map((q) => (
            <QuestionRow key={q.id} q={q} result={result} dispatch={dispatch} />
          ))}
        </ul>
      )}
      {adding ? (
        <AddForm
          label="New question"
          button="Add"
          placeholder="Type a question for the client…"
          autoFocus
          onAdd={(text) => {
            dispatch({ type: "addQuestion", text });
            setAdding(false);
          }}
        />
      ) : (
        <button type="button" className={`${btnMuted} -ml-2 self-start`} onClick={() => setAdding(true)}>
          + Add question
        </button>
      )}
      {ways}
      {answered.length > 0 && (
        <div className="flex flex-col gap-1 border-t border-line-soft pt-3">
          <h3 className="text-sm font-semibold text-ink">
            Answered ({answered.length}) <span className="font-normal text-muted">· not in the client message</span>
          </h3>
          <ul className="flex flex-col gap-1">
            {answered.map((q) => (
              <li key={q.id} className="text-sm text-muted">
                <span className="text-xs font-semibold text-ok-fg">ANSWERED IN {source(q.answeredIn!)}</span> {q.text}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- header line and suggestions

/** The (i) text on the one count: one sentence, then the real numbers as a worked example. */
export function scoreTip({ num, den }: { num: number; den: number }): string {
  return `Decisions stated clearly enough to build from; unclear ones don’t count. ${num} of ${den}: ${num} of the ${den} decisions on this project’s checklist are settled. Features the client asked for, such as online ordering, are listed as items but aren’t counted here.`;
}

function Score({ num, den }: { num: number; den: number }) {
  return (
    <span className="flex items-center">
      <span className="text-[22px] leading-none font-semibold tracking-[-0.01em] text-ink">
        {num} of {den}
      </span>
      <span className="ml-1.5 text-[15px] text-muted">decisions settled</span>
      <InfoTip label="About this count" align="left">
        {scoreTip({ num, den })}
      </InfoTip>
    </span>
  );
}

/** "Not ready to quote · 2 blockers: Pages (Missing) · Budget (Missing)": the first thing on the page. */
function Verdict({ verdict }: { verdict: Readiness }) {
  const { ready, blockers } = verdict;
  return (
    <div className="flex min-w-0 flex-[1_1_16rem] flex-wrap items-center gap-x-3 gap-y-1">
      <Pill tone={ready ? "confirmed" : "out"} icon={ready ? undefined : CircleAlert}>{verdict.label}</Pill>
      <span className="text-[15px] text-body">
        {ready ? (
          "Everything a price depends on is settled."
        ) : (
          <>
            {blockers.length} {blockers.length === 1 ? "blocker" : "blockers"}:{" "}
            {blockers.map((b, i) => (
              <span key={b.key}>
                {i > 0 && " · "}
                <strong className="font-semibold text-ink">{b.name}</strong> ({b.state})
              </span>
            ))}
          </>
        )}
      </span>
    </div>
  );
}

/** Every place where the client's words disagree: in the message itself, or between the brief and a waiting reply. */
function Conflicts({ result, proposals, dispatch, onReplyAction }: { result: AnalyzeResponse; proposals: readonly Proposal[]; dispatch: Dispatch; onReplyAction?: (action: ReplyAction) => void }) {
  const inMessage = openConflicts(result.items);
  const waiting = onReplyAction ? proposals.filter((p) => p.state === "pending") : [];
  return (
    <>
      {inMessage.map((c) => (
        <ConflictCard
          key={c.options.map((o) => o.id).join()}
          topic={c.decision === "project" ? "Project" : decisionName(c.decision, c.options[0].label)}
          options={c.options.map((o) => ({
            key: o.id,
            quote: o.quote,
            sentenceId: o.sentenceId,
            where: o.fromReply ? "in the reply" : "in the message",
            onPick: () => dispatch({ type: "chooseStatement", id: o.id, at: new Date().toISOString() }),
          }))}
        />
      ))}
      {waiting.map((p) => {
        const topic = decisionName(p.decision, p.label);
        if (p.innerConflict?.length) {
          const passages = passagesOf(p);
          return (
            <ConflictCard
              key={p.id}
              topic={topic}
              options={p.innerConflict.map((i) => ({ key: String(i), quote: passages[i].quote, sentenceId: passages[i].sentenceId, where: "in the reply", onPick: () => onReplyAction!({ type: "choose", id: p.id, passage: i }) }))}
              onLater={() => onReplyAction!({ type: "keepOpen", id: p.id })}
            />
          );
        }
        const earlier = findContradictions(p, result.items);
        if (earlier.length === 0) return null;
        return (
          <ConflictCard
            key={p.id}
            topic={topic}
            options={[
              { key: "before", quote: earlier[0].quote, sentenceId: earlier[0].sentenceId, where: "in the brief now", onPick: () => onReplyAction!({ type: "keepOriginal", id: p.id }) },
              { key: "after", quote: p.quote, sentenceId: p.sentenceId, where: "in the reply", onPick: () => onReplyAction!({ type: "useReply", id: p.id }) },
            ]}
          />
        );
      })}
    </>
  );
}

/** A few of BriefReady's own ideas, dashed and apart from the client's items; the rest are on the Suggestions tab. */
function SuggestedBlock({ result, edits, dispatch, onOpen }: { result: AnalyzeResponse; edits: BriefEdits; dispatch: Dispatch; onOpen: () => void }) {
  const count = suggestionCount(result, edits);
  if (count === 0) return null;
  const shown = openSuggestions(result, edits)
    .filter((s) => s.kind !== "style")
    .slice(0, 3);
  return (
    <section data-suggested aria-labelledby="suggested-heading" className="flex flex-col gap-1 rounded-xl border border-dashed border-line-strong px-4 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="suggested-heading" className="text-[15px] font-semibold text-ink">
          {ideasHeading(result)} <span className="font-normal text-muted">{count}</span>
        </h2>
      </div>
      {shown.map((s) => (
        <div key={s.id} className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="min-w-0 flex-[1_1_14rem] text-[15px] text-ink">{s.label}</span>
          <span className="flex items-center gap-1">
            <button type="button" className={`${btnSecondary} pointer-fine:min-h-8`} aria-label={`Use: ${s.label}`} onClick={() => dispatch({ type: "useSuggestion", id: s.id })}>
              Use
            </button>
            <button type="button" className={btnMuted} aria-label={`Dismiss: ${s.label}`} onClick={() => dispatch({ type: "dismissSuggestion", id: s.id })}>
              Dismiss
            </button>
          </span>
        </div>
      ))}
      <button type="button" data-suggestions-link className={`${btnQuiet} -ml-2 self-start`} onClick={onOpen}>
        {count} suggestion{count === 1 ? "" : "s"} for this brief →
      </button>
    </section>
  );
}

/** Selected on arrival: the first Unclear item, else the first item with a source, else the first Missing decision. */
function firstSelection(result: AnalyzeResponse, wanted?: string): Highlight | null {
  const item =
    result.items.find((i) => i.id === wanted) ??
    result.items.find((i) => i.status === "Unclear" && !isLater(i) && i.offsets) ??
    result.items.find((i) => (i.status === "Confirmed" || i.status === "OutOfScope") && i.offsets);
  const missing = result.checklist.find((r) => (wanted ? `decision:${r.decision}` === wanted : r.state === "Missing"));
  // From the message's side: nothing scrolls when the tab opens.
  if (item && !(wanted && missing)) return { ...highlightOf(item), origin: "message" };
  return missing ? missingHighlight(missing.decision) : null;
}

/** The Review tab (steps 1–2). The client reply has its own tab (ReplyScreen). */
export function ReviewScreen({
  result: analysis,
  doc,
  dispatch,
  replySentences = [],
  onMessageCopied,
  onChooseYou,
  proposals,
  requests,
  onOpenProposal,
  edits = EMPTY_EDITS,
  onOpenSuggestions,
  initialSelected,
  title,
  onReplyAction,
  pendingReplies = 0,
  messageCopied = false,
  onOpenReply,
  onOpenBrief,
  wide = false,
}: {
  result: AnalyzeResponse;
  /** Room for the rail (1024 px): one bar for the summary, the page at its full width, and the selected entry in a panel that slides in. */
  wide?: boolean;
  /** The brief's title, for the email's subject. Default: the project's name. */
  title?: string;
  doc: BriefDoc;
  dispatch: Dispatch;
  /** Reply sentences (R…), so accepted reply evidence in the list can show its words. */
  replySentences?: readonly Sentence[];
  /** The client message was copied (step 2 done). */
  onMessageCopied?: () => void;
  /** A chat's "Which one is you?" choice: analyses again with that speaker as the freelancer. */
  onChooseYou?: (name: string) => Promise<void>;
  /** The reply's proposals, coloured in the client's message (pending or kept open, confirmations). */
  proposals?: readonly Proposal[];
  /** Requests after the agreement: decided on Client reply, never here. */
  requests?: ReadonlySet<string>;
  /** Opens a proposal on the Client reply tab. */
  onOpenProposal?: (id: string) => void;
  /** Your edits: which business suggestions you used or dismissed. */
  edits?: BriefEdits;
  /** Opens the Suggestions tab. */
  onOpenSuggestions?: () => void;
  /** The entry selected on arrival: an item id or "decision:pages". Default: the first Unclear item. */
  initialSelected?: string;
  /** Settles a conflict between the message and a reply, right here. */
  onReplyAction?: (action: ReplyAction) => void;
  /** What the next-step card needs: updates waiting, whether the questions went out, and the two other tabs. */
  pendingReplies?: number;
  messageCopied?: boolean;
  onOpenReply?: () => void;
  onOpenBrief?: () => void;
}) {
  const result = useMemo(() => logoLabels(analysis), [analysis]);
  const count = (status: BriefItem["status"]) => result.items.filter((i) => i.status === status).length;
  const laterCount = result.items.filter(isLater).length;
  const counts: Record<string, number> = {
    Confirmed: count("Confirmed"),
    Unclear: unclearCount(result),
    Later: laterCount,
    Missing: result.checklist.filter((r) => r.state === "Missing").length,
    "Out of scope": count("OutOfScope"),
  };
  const review = result.meta.reviewStatus;
  // Wide screens start without a selection: the panel opens when something is picked.
  const initial = wide && !initialSelected ? null : firstSelection(result, initialSelected);
  const tone = useMessageTone();
  const verdict = readiness(result, edits);
  const ticked = doc.questions.filter((q) => q.included);
  const asked = new Set(ticked.map((q) => result.questions.find((x) => x.id === q.id)?.decision));

  const next = (
    <NextStep
      bare={wide}
      questions={ticked.length}
      blockersAsked={verdict.blockers.filter((b) => asked.has(b.key as ChecklistRow["decision"])).length}
      pendingReplies={pendingReplies}
      messageCopied={messageCopied}
      message={() => messageIn(tone, doc)}
      tone={<MessageToneToggle doc={doc} />}
      subject={emailSubject(title ?? projectName(doc))}
      onMessageCopied={onMessageCopied}
      onOpenReply={onOpenReply}
      onOpenBrief={onOpenBrief}
    />
  );

  const notices = (
    <>
      {review === "disabled" && (
        <p role="status" className={`${card} px-4 py-3 text-sm text-body`}>
          AI review is off: Confirmed items haven’t been double-checked.
        </p>
      )}
      {!result.meta.quick && (review === "failed" || review === "skipped_retry") && (
        <p role="status" className="rounded-xl bg-unclear-bg px-4 py-3 text-sm text-unclear-fg">
          AI review didn’t run; confirmed items are marked Unclear until you check them.
        </p>
      )}
      {result.chat && !result.chat.auto && onChooseYou && <SpeakerChoice chat={result.chat} onChoose={onChooseYou} />}
    </>
  );
  const message = (
    <ClientMessage
      sentences={result.sentences}
      replySentences={replySentences}
      items={result.items}
      hint={
        <>
          Click any item: its words are outlined here. Click highlighted words to select their item.
          {result.project.length > 0 && ` Project: ${result.project.map((p) => `“${p.clause}”`).join(" ")}`}
        </>
      }
      proposals={proposals}
      onOpenProposal={onOpenProposal}
      follow={!wide}
    />
  );
  const glance = <AtAGlance {...atAGlance(result, edits, ticked.length, [...replySentences])} />;
  const conflicts = <Conflicts result={result} proposals={(proposals ?? []).filter((p) => !requests?.has(p.id))} dispatch={dispatch} onReplyAction={onReplyAction} />;
  const suggested = onOpenSuggestions && <SuggestedBlock result={result} edits={edits} dispatch={dispatch} onOpen={onOpenSuggestions} />;
  /** A blocker's own entry: the item that speaks of it, or the missing decision. */
  const highlightFor = (key: string): Highlight | null => {
    const row = result.checklist.find((r) => r.decision === key);
    const item = row && row.state !== "Missing" ? result.items.find((i) => row.itemIds.includes(i.id)) : undefined;
    return item ? highlightOf(item) : row?.state === "Missing" ? missingHighlight(key) : null;
  };

  return (
    // Another checklist or another "you" is another reading: the selection starts afresh.
    <SourceProvider key={`${typeOf(result)}:${result.chat?.you ?? ""}`} sticky initial={initial}>
      <SourceLabels sentences={[...result.sentences, ...replySentences]}>
        <div className="flex flex-col gap-4 lg:gap-3">
          {wide ? (
            <>
              <SummaryBar
                verdict={verdict}
                settled={result.resolution}
                counts={STATUS_LEGEND.filter(([, name]) => name !== "Later" || laterCount > 0).map(([tone, name]) => ({ tone, name, count: counts[name], tip: statusTip(name) }))}
                about={scoreTip(result.resolution)}
                tips={STATUS_LEGEND.map(([, name, meaning]) => [name, meaning])}
                note={CONFIRMED_MEANS}
                highlightFor={highlightFor}
              />
              {glance}
              <WithPanel doc={doc} result={result} dispatch={dispatch} chosen={edits.chosen}>
                {notices}
                {message}
                {conflicts}
                <SortedList result={result} />
                {suggested}
                <SendToClient doc={doc} result={result} dispatch={dispatch} ways={next} />
              </WithPanel>
            </>
          ) : (
            <>
          {/* Why this checklist, under the bar at every width: the bar itself has no room for it below about 1600px. */}
          <p data-detected className="-mb-1 px-1 text-sm text-muted">
            <DetectedLine result={result} />
          </p>
          {glance}
          <div className="grid grid-cols-1 items-start gap-4 roomy:grid-cols-[minmax(0,760px)_340px] roomy:grid-rows-[auto_1fr] roomy:gap-x-5">
            <div className="flex min-w-0 flex-col gap-4">
              <section aria-label="Summary" data-readiness={verdict.ready ? "ready" : "blocked"} className={`${card} flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5 border-l-4 px-[18px] py-3 ${verdict.ready ? "border-l-ok-dot" : "border-l-out-dot"}`}>
                <Verdict verdict={verdict} />
                <div data-tour="scores" className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Score {...result.resolution} />
                </div>
                <div data-tour="legend" className="flex items-center gap-1">
                  <ul aria-label="Item counts" className="flex flex-wrap gap-1.5">
                    {/* Later only when something was put off: four counts otherwise. */}
                    {STATUS_LEGEND.filter(([, name]) => name !== "Later" || laterCount > 0).map(([tone, name]) => (
                      <li key={name} title={statusTip(name)}>
                        <Pill tone={tone}>
                          {counts[name]} {name}
                        </Pill>
                      </li>
                    ))}
                  </ul>
                  <InfoTip label="What the statuses mean">
                    {STATUS_LEGEND.map(([, name, meaning]) => (
                      <Fragment key={name}>
                        <strong className="font-semibold">{name}</strong>: {meaning}.<br />
                      </Fragment>
                    ))}
                    {CONFIRMED_MEANS}
                  </InfoTip>
                </div>
              </section>
              {notices}
              {message}
              <SortedList result={result} />
              {suggested}
            </div>
            <div className="flex min-w-0 flex-col gap-4 roomy:col-start-2 roomy:row-span-2 roomy:row-start-1">
              {conflicts}
              <Selected doc={doc} result={result} dispatch={dispatch} fallback={initial?.targets[0]} chosen={edits.chosen} />
              {next}
              <SendToClient doc={doc} result={result} dispatch={dispatch} />
            </div>
          </div>
            </>
          )}

          {/* Technical detail, last on the page and closed: small and muted. */}
          <footer className="text-[11px] text-muted">
            <details data-technical>
              <summary className="inline-flex min-h-11 cursor-pointer items-center underline-offset-4 hover:underline pointer-fine:min-h-7">Details</summary>
            {result.meta.quick ? (
              <>Quick check: keyword and date rules in this browser, no AI.</>
            ) : result.meta.precomputed ? (
              // The example's committed result: no request was sent, so no timing to show.
              <>
                Model: {PRECOMPUTED_LABEL} ({result.meta.model}) · AI review: {REVIEW_STATUS_NAMES[review]}
              </>
            ) : (
              <>
                Model: {result.meta.model.replace(/ \(fallback\)$/, "")} · {result.meta.ms} ms{result.meta.retries ? ` (${retryCount(result.meta.retries)})` : ""}
                {result.meta.cached && " · cached"} · AI review: {REVIEW_STATUS_NAMES[review]}
                {result.meta.reviewMs !== null &&
                  ` (${result.meta.reviewMs} ms${result.meta.reviewRetries ? `, ${retryCount(result.meta.reviewRetries)}` : ""})`}
              </>
            )}
            </details>
          </footer>
        </div>
      </SourceLabels>
    </SourceProvider>
  );
}
