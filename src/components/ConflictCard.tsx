"use client";

import { useSourceLabel } from "@/components/SourceLabels";
import { btnMuted, card, Pill } from "@/components/ui";

export interface ConflictOption {
  key: string;
  quote: string;
  sentenceId: string;
  /** "in the message", "in the reply". */
  where: string;
  onPick: () => void;
}

/** "The client said two different things": both statements side by side, each a button. Nobody else picks. */
export function ConflictCard({ topic, options, onLater }: { topic: string; options: ConflictOption[]; /** Keep it open instead. */ onLater?: () => void }) {
  const source = useSourceLabel();
  return (
    <section data-conflict aria-label={`Conflict: ${topic}`} className={`${card} flex flex-col gap-3 border-out-dot p-[18px]`}>
      <span>
        <Pill tone="out">Conflict resolution · {topic}</Pill>
      </span>
      <p className="text-[15px] leading-normal text-body">The client said two different things. Pick the one that stands; your choice is recorded.</p>
      <div className="flex flex-col gap-2">
        {options.map((o) => (
          <button
            key={o.key}
            type="button"
            aria-label={`Keep ${source(o.sentenceId)}: ${o.quote}`}
            className="flex min-h-11 flex-col items-start gap-0.5 rounded-[10px] border border-line-strong bg-white px-3.5 py-2.5 text-left hover:border-ink hover:bg-field"
            onClick={o.onPick}
          >
            <span className="text-xs text-muted">
              {source(o.sentenceId)} · {o.where}
            </span>
            <span className="text-[15px] text-ink">“{o.quote}”</span>
          </button>
        ))}
      </div>
      {onLater && (
        <button type="button" className={`${btnMuted} self-start`} onClick={onLater}>
          Keep it open and ask
        </button>
      )}
    </section>
  );
}
