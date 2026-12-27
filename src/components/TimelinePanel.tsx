import { monoLabel } from "@/components/ui";
import type { DecisionTimeline } from "@/lib/decision-timeline";

/** "Decision timeline · Launch date": every quote about it, what happened to it, and the client's confirmation. */
export function TimelinePanel({ timeline }: { timeline: DecisionTimeline }) {
  return (
    <section data-timeline={timeline.key} aria-label={`Decision timeline: ${timeline.name}`} className="rounded-[10px] border border-line bg-field px-4 py-3">
      <h3 className={`${monoLabel} text-muted`}>Decision timeline · {timeline.name}</h3>
      <ol className="mt-1.5 flex flex-col divide-y divide-line-soft">
        {timeline.steps.map((s, i) => (
          <li key={i} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-1.5 text-[15px]">
            <span className="shrink-0 text-xs text-muted sm:min-w-32">{[s.date, s.source].filter(Boolean).join(" · ")}</span>
            <span className="min-w-0 flex-1 basis-56">
              {s.quote && (s.replaced ? <s className="text-muted">“{s.quote}”</s> : <span className="text-ink">“{s.quote}”</span>)}
              {s.value && <strong className="font-semibold text-ink">{s.value}</strong>}{" "}
              <span className={s.confirmed ? "text-ok-fg" : "text-muted"}>
                {s.confirmed && <span aria-hidden>✓ </span>}
                {s.note}
              </span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
