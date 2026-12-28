"use client";

import Link from "next/link";
import { Fragment, useEffect, useRef, useState } from "react";
import { CircleAlert, X } from "@/components/icons";
import { useOptionalHighlight, type Highlight } from "@/components/SourceHighlight";
import { InfoTip, Pill, TONE_ICONS, type Tone } from "@/components/ui";
import { chapterHref, type Chapter } from "@/lib/judge-story";
import { PRECOMPUTED_NOTE } from "@/lib/precomputed-label";
import { BUSINESS_NAMES, detectionReason, PROJECT_TYPE_NAMES, typeOf } from "@/lib/project-type";
import type { Readiness } from "@/lib/readiness";
import type { AnalyzeResponse } from "@/lib/types";

const COUNT: Partial<Record<Tone, string>> = {
  confirmed: "bg-ok-bg text-ok-fg",
  unclear: "bg-unclear-bg text-unclear-fg",
  later: "bg-later-bg text-later-fg",
  missing: "bg-missing-bg text-missing-fg",
  out: "bg-out-bg text-out-fg",
};

/** "Not ready to quote · 4 blockers ▾": the list opens under it, and a blocker opens its own entry. */
function Verdict({ verdict, highlightFor }: { verdict: Readiness; highlightFor: (key: string) => Highlight | null }) {
  const api = useOptionalHighlight();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement | null>(null);
  const button = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (e.target instanceof Node && !box.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  if (verdict.ready) return <Pill tone="confirmed">{verdict.label}</Pill>;
  const { blockers } = verdict;
  return (
    <div
      ref={box}
      className="relative"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return;
        // This Escape closes the list, not the panel beside it.
        e.preventDefault();
        setOpen(false);
        button.current?.focus();
      }}
    >
      <button
        ref={button}
        type="button"
        data-blockers
        aria-expanded={open}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-out-bg px-3 text-[13px] font-semibold whitespace-nowrap text-out-fg hover:brightness-95 pointer-fine:min-h-7"
        onClick={() => setOpen(!open)}
      >
        <CircleAlert aria-hidden className="size-3.5 shrink-0" strokeWidth={2.25} />
        {verdict.label} · {blockers.length} {blockers.length === 1 ? "blocker" : "blockers"}
        <span aria-hidden className="text-[10px]">
          ▾
        </span>
      </button>
      {open && (
        <div data-blocker-list className="absolute top-full left-0 z-20 mt-1.5 w-64 rounded-xl border border-line-strong bg-white p-1.5 shadow-lg">
          <p className="px-2.5 pt-1 pb-1 text-[13px] text-muted">Settle these before you quote</p>
          <ul>
            {blockers.map((b) => {
              const highlight = highlightFor(b.key);
              const Icon = TONE_ICONS[b.state === "Missing" ? "missing" : "unclear"];
              const row = (
                <>
                  <Icon aria-hidden className={`size-3.5 shrink-0 ${b.state === "Missing" ? "text-muted" : "text-unclear-fg"}`} />
                  <span className="flex-1 font-medium text-ink">{b.name}</span>
                  <span className="text-[13px] text-muted">{b.state}</span>
                </>
              );
              const cls = "flex min-h-11 w-full items-center gap-2 rounded-lg px-2.5 text-left text-sm pointer-fine:min-h-8";
              return (
                <li key={b.key}>
                  {highlight && api ? (
                    <button
                      type="button"
                      className={`${cls} hover:bg-field`}
                      onClick={() => {
                        api.toggle(highlight);
                        setOpen(false);
                      }}
                    >
                      {row}
                    </button>
                  ) : (
                    <span className={cls}>{row}</span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Wide screens: where the brief stands, in one bar. The names of the counts give way to their icons when there is no room. */
export function SummaryBar({
  verdict,
  settled,
  counts,
  about,
  tips,
  note,
  highlightFor,
}: {
  verdict: Readiness;
  settled: { num: number; den: number };
  counts: readonly { tone: Tone; name: string; count: number; tip?: string }[];
  /** What the count of settled decisions means, then each status. */
  about: string;
  tips: readonly [name: string, meaning: string][];
  note: string;
  highlightFor: (key: string) => Highlight | null;
}) {
  return (
    <section
      aria-label="Summary"
      data-readiness={verdict.ready ? "ready" : "blocked"}
      className={`@container flex min-h-12 items-center gap-x-4 rounded-xl border border-l-4 border-line bg-white px-3 py-1 pointer-coarse:py-0 ${verdict.ready ? "border-l-ok-dot" : "border-l-out-dot"}`}
    >
      <Verdict verdict={verdict} highlightFor={highlightFor} />
      <p data-tour="scores" className="text-sm whitespace-nowrap text-body">
        <strong className="font-semibold text-ink">
          {settled.num} of {settled.den}
        </strong>{" "}
        <span className="sr-only">decisions </span>settled
      </p>
      <ul data-tour="legend" aria-label="Item counts" className="ml-auto flex items-center gap-1">
        {counts.map(({ tone, name, count, tip }) => {
          const Icon = TONE_ICONS[tone];
          return (
            <li key={name} title={tip} className={`inline-flex items-center gap-1 rounded-full px-2 text-[13px] leading-[22px] font-medium whitespace-nowrap ${COUNT[tone]}`}>
              <Icon aria-hidden className="size-3.5 shrink-0" strokeWidth={2.25} />
              {count} <span className="@max-[60rem]:sr-only">{name}</span>
            </li>
          );
        })}
      </ul>
      <InfoTip label="About these numbers" wide>
        {about}
        <br />
        {tips.map(([name, meaning]) => (
          <Fragment key={name}>
            <strong className="font-semibold">{name}</strong>: {meaning}.<br />
          </Fragment>
        ))}
        {note}
      </InfoTip>
    </section>
  );
}

/** Whether it is an example with a saved result, then which checklist it uses (why, on hover) and the business. */
export function noteParts(result: AnalyzeResponse): { text: string; tip?: string }[] {
  const type = typeOf(result);
  return [
    ...(result.meta.precomputed ? [{ text: "Example" }, { text: "saved AI result", tip: PRECOMPUTED_NOTE }] : []),
    { text: PROJECT_TYPE_NAMES[type], tip: detectionReason(result.projectType) },
    ...(result.business && type === "website" ? [{ text: `Business: ${BUSINESS_NAMES[result.business.type]}`, tip: "The business, from the client’s words. It only decides which suggestions you see." }] : []),
  ];
}

/** "Example · saved AI result · Website · Business: Bakery · Try your own →": what this brief is, in one quiet line. */
export function BriefNote({ parts, own, chapter = null, onDismiss }: { parts: readonly { text: string; tip?: string }[]; /** An example: leads to your own. */ own: boolean; /** Opened from this chapter of the judges' story: leads back there. */ chapter?: Chapter | null; onDismiss: () => void }) {
  return (
    <aside data-brief-note aria-label="About this brief" className="-mb-1 flex min-h-7 items-center gap-x-1.5 px-1 text-[13px] text-muted print:hidden">
      <p className="min-w-0 truncate">
        {parts.map((p, i) => (
          <Fragment key={p.text}>
            {i > 0 && " · "}
            <span title={p.tip}>{p.text}</span>
          </Fragment>
        ))}
      </p>
      {own && (
        <>
          <span aria-hidden>·</span>
          {chapter ? (
            <a href={chapterHref(chapter)} data-story-back className="font-medium whitespace-nowrap text-ink underline-offset-4 hover:underline">
              <span aria-hidden>←</span> Back to chapter {chapter}
            </a>
          ) : (
            <Link href="/?new" className="font-medium whitespace-nowrap text-ink underline-offset-4 hover:underline">
              Try your own <span aria-hidden>→</span>
            </Link>
          )}
        </>
      )}
      <button type="button" aria-label="Hide this line for this brief" title="Hide for this brief" className="inline-flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-selected hover:text-ink pointer-fine:size-6" onClick={onDismiss}>
        <X aria-hidden className="size-3.5" />
      </button>
    </aside>
  );
}
