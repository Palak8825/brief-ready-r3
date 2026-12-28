"use client";

import { useState } from "react";
import { btnMuted, btnQuiet, btnSecondary, card, pageTitle, Pill } from "@/components/ui";
import type { BriefEdits, EditAction } from "@/lib/brief-doc";
import type { DesignDirection } from "@/lib/design-directions";
import { BUSINESS_NAMES, typeOf, type ProjectType, type Suggestion } from "@/lib/project-type";
import { allSuggestions, openSuggestions, SUGGESTION_DETAIL, usedSuggestions } from "@/lib/suggestions";
import type { AnalyzeResponse } from "@/lib/types";

/** "Commonly missed for a bakery website" / "… in logo jobs" / "… in app projects". */
export function commonHeading(result: Pick<AnalyzeResponse, "projectType" | "business">): string {
  const type = typeOf(result);
  if (type === "logo") return "Commonly missed in logo jobs";
  if (type === "mobile_app") return "Commonly missed in app projects";
  return result.business ? `Commonly missed for a ${BUSINESS_NAMES[result.business.type].toLowerCase()} website` : "Commonly missed decisions";
}

/**
 * The Suggestions tab: BriefReady's ideas to propose to the client, kept off
 * the Review tab. A design direction (palette, fonts, layout, templates) and
 * the decisions commonly missed for this kind of project. Never the client's
 * words: nothing enters the brief until you press Use, and then it reads
 * "Added by you".
 */
export function SuggestionsScreen({
  result,
  edits,
  dispatch,
}: {
  result: AnalyzeResponse;
  edits: Pick<BriefEdits, "suggestions">;
  dispatch: (a: EditAction) => void;
}) {
  const all = allSuggestions(result);
  const open = new Set(openSuggestions(result, edits).map((s) => s.id));
  const used = usedSuggestions(result, edits);
  const pagesSettled = result.checklist.some((r) => r.decision === "pages" && r.state === "Settled");
  const directions = all.filter((s): s is Suggestion & { design: DesignDirection } => s.kind === "style" && !!s.design);
  // Pages the client settled are never proposed again; one you used or dismissed stays, so it can be undone.
  const common = all.filter((s) => s.kind !== "style" && (edits.suggestions?.[s.id] ? s.kind !== "pages" || edits.suggestions[s.id] === "used" || !pagesSettled : open.has(s.id)));
  const styleRow = result.checklist.find((r) => r.decision === "visual_style");
  const clientStyle = styleRow?.state === "Settled" ? result.items.find((i) => styleRow.itemIds.includes(i.id))?.quote : undefined;
  const type = typeOf(result);

  return (
    <div data-suggestions-screen className="mx-auto flex w-full max-w-[760px] lg:mx-0 flex-col gap-8">
      <header className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
        <div className="flex max-w-2xl flex-col gap-2">
          <h1 className={`${pageTitle} text-[36px] leading-tight sm:text-[42px]`}>Suggestions</h1>
          <p className="text-[15px] leading-relaxed text-body">
            Ideas from BriefReady to propose to your client, not from the client. Nothing here enters the brief until you press <strong>Use</strong>; then it reads
            “Added by you”.
          </p>
        </div>
        <p className="text-sm whitespace-nowrap text-muted">
          <span className="font-semibold text-ink">{used.length}</span> used · <span className="font-semibold text-ink">{open.size}</span> open
        </p>
      </header>

      <section aria-labelledby="directions-heading" className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="directions-heading" className="text-lg font-semibold text-ink">
            Design direction
          </h2>
          <p className="text-[15px] text-muted">
            {clientStyle ? (
              <>The client already described the look (“{clientStyle}”). These are for reference only.</>
            ) : (
              <>A starting look to show the client: pick one, or use it to ask what they like.</>
            )}
          </p>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          {directions.map((s) => (
            <DirectionCard
              key={s.id}
              suggestion={s}
              type={type}
              state={edits.suggestions?.[s.id] ?? (open.has(s.id) ? "open" : "closed")}
              dispatch={dispatch}
            />
          ))}
        </div>
      </section>

      {common.length > 0 && (
        <section aria-labelledby="common-heading" className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 id="common-heading" className="text-lg font-semibold text-ink">
              {commonHeading(result)}
            </h2>
            <p className="text-[15px] text-muted">Decisions clients often forget. Use one as your own default, or send its question.</p>
          </div>
          <ul className={`${card} flex flex-col divide-y divide-line-soft overflow-hidden`}>
            {common.map((s) => (
              <CommonRow key={s.id} suggestion={s} state={edits.suggestions?.[s.id] ?? (open.has(s.id) ? "open" : "closed")} dispatch={dispatch} />
            ))}
          </ul>
        </section>
      )}

      <p className="text-sm text-muted">{SUGGESTION_DETAIL}</p>
    </div>
  );
}

type State = "used" | "dismissed" | "open" | "closed";

function Actions({ id, state, dispatch, useLabel }: { id: string; state: State; dispatch: (a: EditAction) => void; useLabel: string }) {
  if (state === "used")
    return (
      <span className="flex items-center gap-2">
        <Pill tone="added">In the brief · Added by you</Pill>
        <button type="button" className={btnQuiet} onClick={() => dispatch({ type: "resetSuggestion", id })}>
          Undo
        </button>
      </span>
    );
  if (state === "dismissed")
    return (
      <span className="flex items-center gap-2 text-sm text-muted">
        Dismissed
        <button type="button" className={btnQuiet} onClick={() => dispatch({ type: "resetSuggestion", id })}>
          Undo
        </button>
      </span>
    );
  if (state === "closed") return null;
  return (
    <span className="flex items-center gap-1">
      <button type="button" className={btnSecondary} onClick={() => dispatch({ type: "useSuggestion", id })}>
        {useLabel}
      </button>
      <button type="button" className={btnMuted} onClick={() => dispatch({ type: "dismissSuggestion", id })}>
        Dismiss
      </button>
    </span>
  );
}

function CommonRow({ suggestion: s, state, dispatch }: { suggestion: Suggestion; state: State; dispatch: (a: EditAction) => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <li data-suggestion={s.id} className={`flex flex-wrap items-start gap-x-6 gap-y-3 px-5 py-4 ${state === "dismissed" ? "opacity-60" : ""}`}>
      <div className="flex min-w-0 flex-1 basis-72 flex-col gap-1">
        <span className="font-semibold text-ink">{s.label}</span>
        <span className="text-[15px] text-body">{s.value}</span>
        <span className="flex flex-wrap items-center gap-x-2 text-sm text-muted">
          Or ask: “{s.question}”
          <button
            type="button"
            className={btnQuiet}
            onClick={() => {
              void navigator.clipboard?.writeText(s.question).then(() => setCopied(true), () => {});
            }}
          >
            {copied ? "Copied" : "Copy question"}
          </button>
        </span>
      </div>
      <Actions id={s.id} state={state} dispatch={dispatch} useLabel="Use" />
    </li>
  );
}

function DirectionCard({ suggestion: s, type, state, dispatch }: { suggestion: Suggestion & { design: DesignDirection }; type: ProjectType; state: State; dispatch: (a: EditAction) => void }) {
  const d = s.design;
  return (
    <article
      data-direction={d.id}
      className={`${card} flex flex-col overflow-hidden ${state === "dismissed" ? "opacity-60" : ""}`}
    >
      <Preview d={d} type={type} />
      <div className="flex flex-1 flex-col gap-4 p-5">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-[17px] font-semibold text-ink">{d.name}</h3>
            <span className="text-sm text-muted">{d.reason}</span>
          </div>
          <p className="text-[15px] text-body">{d.mood}</p>
        </div>
        <ul aria-label="Palette" className="grid grid-cols-4 gap-2">
          {d.palette.map((c) => (
            <li key={c.hex} className="flex flex-col gap-1">
              <span aria-hidden className="h-10 rounded-lg shadow-[inset_0_0_0_1px_rgba(0,0,0,0.08)]" style={{ background: c.hex }} />
              <span className="text-xs font-medium text-ink">{c.name}</span>
              <span className="text-[11px] text-muted">{c.hex}</span>
            </li>
          ))}
        </ul>
        <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-muted">Fonts</dt>
          <dd className="text-ink">
            {d.fonts.heading === d.fonts.body ? d.fonts.heading : `${d.fonts.heading} for headings, ${d.fonts.body} for text`}
          </dd>
          <dt className="text-muted">Layout ideas</dt>
          <dd>
            <ul className="flex flex-col gap-0.5 text-ink">
              {d.layout.map((l) => (
                <li key={l}>· {l}</li>
              ))}
            </ul>
          </dd>
          <dt className="text-muted">Templates</dt>
          <dd className="flex flex-wrap gap-x-3">
            {d.templates.map((t) => (
              <a key={t.url} href={t.url} target="_blank" rel="noopener noreferrer" className="font-medium text-ink underline-offset-4 hover:underline">
                {t.label} ↗
              </a>
            ))}
          </dd>
        </dl>
        <div className="mt-auto pt-1">
          <Actions id={s.id} state={state} dispatch={dispatch} useLabel="Use this direction" />
        </div>
      </div>
    </article>
  );
}

/** A small mock in the direction's colours: a web page, a phone screen or a logo lock-up. */
function Preview({ d, type }: { d: DesignDirection; type: ProjectType }) {
  const [bg, accent, text, extra] = d.palette.map((c) => c.hex);
  if (type === "logo")
    return (
      <div aria-hidden className="flex h-40 items-center justify-center gap-6" style={{ background: bg }}>
        <span className="flex size-16 items-center justify-center rounded-full text-2xl font-bold" style={{ background: accent, color: bg }}>
          A
        </span>
        <span className="flex flex-col gap-2">
          <span className="block h-4 w-36 rounded-full" style={{ background: text }} />
          <span className="block h-2 w-24 rounded-full" style={{ background: extra }} />
        </span>
      </div>
    );
  if (type === "mobile_app")
    return (
      <div aria-hidden className="flex h-40 items-end justify-center gap-4 pt-5" style={{ background: extra }}>
        {[0, 1].map((n) => (
          <span key={n} className="flex h-full w-28 flex-col gap-2 rounded-t-2xl p-3" style={{ background: bg }}>
            <span className="block h-2 w-12 rounded-full" style={{ background: text, opacity: 0.6 }} />
            <span className="block h-10 rounded-lg" style={{ background: n ? extra : accent }} />
            <span className="block h-6 rounded-lg" style={{ background: text, opacity: 0.12 }} />
            <span className="block h-6 rounded-lg" style={{ background: text, opacity: 0.12 }} />
          </span>
        ))}
      </div>
    );
  return (
    <div aria-hidden className="h-40 p-4" style={{ background: extra }}>
      <div className="flex h-full flex-col gap-3 rounded-lg p-4" style={{ background: bg }}>
        <span className="flex items-center justify-between">
          <span className="block h-2.5 w-14 rounded-full" style={{ background: text }} />
          <span className="flex gap-2">
            {[0, 1, 2].map((n) => (
              <span key={n} className="block h-1.5 w-6 rounded-full" style={{ background: text, opacity: 0.4 }} />
            ))}
          </span>
        </span>
        <span className="block h-4 w-3/5 rounded-full" style={{ background: text }} />
        <span className="block h-2 w-2/5 rounded-full" style={{ background: text, opacity: 0.4 }} />
        <span className="mt-auto block h-6 w-24 rounded-md" style={{ background: accent }} />
      </div>
    </div>
  );
}
