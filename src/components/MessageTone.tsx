"use client";

import { useSyncExternalStore } from "react";
import { keptAsWritten, MESSAGE_TONES, messageIn, type MessageTone } from "@/lib/hinglish";
import type { BriefDoc } from "@/lib/brief-doc";

const KEY = "briefready:message-tone";
const listeners = new Set<() => void>();
/** Storage blocked: the choice still holds until the page closes. */
let chosen: MessageTone | null = null;

function read(): MessageTone {
  if (chosen) return chosen;
  try {
    chosen = window.localStorage.getItem(KEY) === "Hinglish" ? "Hinglish" : "English";
  } catch {
    chosen = "English";
  }
  return chosen;
}

function choose(tone: MessageTone) {
  chosen = tone;
  try {
    window.localStorage.setItem(KEY, tone);
  } catch {
    // Kept for this visit only.
  }
  listeners.forEach((f) => f());
}

function subscribe(f: () => void) {
  listeners.add(f);
  return () => void listeners.delete(f);
}

/** The tone of the message to the client: one choice for Review and the Brief, remembered in this browser. */
export const useMessageTone = () => useSyncExternalStore(subscribe, read, () => "English" as const);

export function MessageToneToggle({ doc }: { doc: BriefDoc }) {
  const tone = useMessageTone();
  const kept = keptAsWritten(doc);
  return (
    <div data-message-tone={tone} className="flex flex-col gap-2 print:hidden">
      <div role="group" aria-label="Language of the message" className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-sm text-muted">Message in</span>
        {MESSAGE_TONES.map((t) => (
          <button key={t} type="button" aria-pressed={tone === t} className={`min-h-11 rounded-full border px-3.5 text-sm font-medium pointer-fine:min-h-8 ${tone === t ? "border-ink bg-selected text-ink" : "border-line-strong text-muted hover:bg-field"}`} onClick={() => choose(t)}>
            {t}
          </button>
        ))}
      </div>
      {tone === "Hinglish" && (
        <details className="text-sm">
          <summary className="inline-flex min-h-11 cursor-pointer items-center text-muted underline-offset-4 hover:underline pointer-fine:min-h-7">See the message</summary>
          <p data-tone-preview className="rounded-[10px] bg-field px-3 py-2 text-[15px] leading-relaxed whitespace-pre-line text-ink">
            {messageIn(tone, doc)}
          </p>
          {kept > 0 && <p className="mt-1 text-muted">{kept === 1 ? "1 question stays" : `${kept} questions stay`} as you wrote {kept === 1 ? "it" : "them"}.</p>}
        </details>
      )}
    </div>
  );
}
