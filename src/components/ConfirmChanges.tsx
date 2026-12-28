"use client";

import { Check, Clock, Pencil, type Icon } from "@/components/icons";
import { Pill, type Tone } from "@/components/ui";
import { dayOf, extraDays, rupees, type ChangeKind, type ConfirmPayload, type LinkChange, type Mark } from "@/lib/confirm-link";
import { shownValue } from "@/lib/shown-value";

/** The client's page after the agreement: what is new, beside what they agreed to, and the brief under it. */

const WHAT: Record<ChangeKind, { tone: Tone; pill: string; was: string; icon?: Icon }> = {
  change: { tone: "out", pill: "Changes what you agreed", was: "You agreed to", icon: Pencil },
  new: { tone: "added", pill: "New", was: "" },
  out: { tone: "out", pill: "Was left out", was: "Before, you said" },
  later: { tone: "later", pill: "Was for later", was: "Before, you said" },
};

type Marks = Record<string, Mark | undefined>;

function ChangeCard({ c, mark, onMark }: { c: LinkChange; mark: Mark | undefined; onMark: (m: Mark | undefined) => void }) {
  const what = WHAT[c.kind] ?? WHAT.new;
  const choice = (kind: "confirm" | "unsure", Icon: typeof Check, label: string, on: string) => (
    <button
      type="button"
      aria-pressed={mark?.kind === kind}
      className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-[15px] font-medium whitespace-nowrap disabled:cursor-default ${mark?.kind === kind ? on : "border-line-strong bg-white text-ink hover:bg-field disabled:opacity-40"}`}
      onClick={() => onMark(mark?.kind === kind ? undefined : { kind })}
    >
      <Icon aria-hidden className="size-4 shrink-0" /> {label}
    </button>
  );
  return (
    <li data-confirm-change={c.id} className={`flex flex-col gap-2.5 rounded-xl border bg-white px-[18px] py-4 ${mark?.kind === "confirm" ? "border-ok-dot/50" : mark ? "border-missing" : "border-line-strong"}`}>
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <Pill tone={what.tone} icon={what.icon}>{what.pill}</Pill>
        <h3 className="min-w-0 text-[17px] font-semibold text-ink">
          {c.label}
        </h3>
      </div>
      {/* New: there is nothing of theirs to put beside it. */}
      {c.kind === "new" ? (
        <p data-not-agreed className="text-[15px] text-muted">
          Not in the brief you agreed to
        </p>
      ) : (
        c.was && (
          <blockquote data-was className="border-l-[3px] border-line-strong pl-3 text-[15px] text-muted">
            {what.was}: “{c.was}”
          </blockquote>
        )
      )}
      <blockquote className="border-l-[3px] border-ink pl-3 text-[16px] text-ink">Now you ask: “{c.words}”</blockquote>
      <dl data-change-terms className="flex flex-wrap gap-x-8 gap-y-1 text-[15px]">
        {/* A new budget says its own amount. */}
        {(c.fee !== undefined || c.label !== "Budget" || c.kind !== "change") && (
          <div className="flex gap-1.5">
            <dt className="text-muted">Extra fee</dt>
            <dd className="font-semibold text-ink">{c.fee === undefined ? "Not stated" : c.fee === 0 ? "None" : rupees(c.fee)}</dd>
          </div>
        )}
        <div className="flex gap-1.5">
          <dt className="text-muted">Extra time</dt>
          <dd className="font-semibold text-ink">{c.days === undefined ? "Not stated" : c.days === 0 ? "None" : extraDays(c.days)}</dd>
        </div>
      </dl>
      {c.note && <p className="text-[15px] text-body">{c.note}</p>}
      <div className="flex flex-wrap gap-2 pt-1" role="group" aria-label={`Your answer: ${c.label}`}>
        {choice("confirm", Check, "Approve", "border-ok-dot bg-ok-dot text-white")}
        {choice("unsure", Clock, "Not now", "border-missing-fg bg-missing-fg text-white")}
      </div>
    </li>
  );
}

export function ChangesToApprove({ payload, marks, disabled, onMark }: { payload: ConfirmPayload; marks: Marks; disabled: boolean; onMark: (id: string, m: Mark | undefined) => void }) {
  return (
    <section data-changes-to-approve aria-labelledby="changes-to-approve" className="flex flex-col gap-3">
      <h2 id="changes-to-approve" className="text-[20px] font-semibold text-ink">
        Changes to approve
      </h2>
      <fieldset disabled={disabled} className="min-w-0">
        <legend className="sr-only">Your answers</legend>
        <ul className="flex flex-col gap-4">
          {payload.changes!.map((c) => (
            <ChangeCard key={c.id} c={c} mark={marks[c.id]} onMark={(m) => onMark(c.id, m)} />
          ))}
        </ul>
      </fieldset>
    </section>
  );
}

/** The brief itself, to read: it was agreed already, so there is nothing to mark. */
export function AgreedBrief({ payload }: { payload: ConfirmPayload }) {
  const items = payload.items.filter((i) => i.status !== "Missing");
  return (
    <section data-agreed-brief aria-labelledby="agreed-brief" className="flex flex-col gap-2 rounded-xl border border-line bg-white px-[18px] py-4">
      <h2 id="agreed-brief" className="text-[17px] font-semibold text-ink">
        The brief you agreed to on {dayOf(payload.agreed!.at)}
      </h2>
      <ul className="flex flex-col divide-y divide-line-soft">
        {items.map((i) => (
          <li key={i.id} className="flex flex-col gap-0.5 py-2.5 text-[15px]">
            <span className="font-medium text-ink">
              {i.status === "OutOfScope" ? "Not included: " : ""}
              {i.label}
            </span>
            {i.value && i.value !== i.label && i.value !== i.quote && <span className="text-body">{i.status === "Added" ? i.value : shownValue(i.label, i.value)}</span>}
            {i.quote && <span className="text-sm text-muted">You said: “{i.quote}”</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}
