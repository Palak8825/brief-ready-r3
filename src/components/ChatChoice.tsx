"use client";

import { btnMuted, btnSecondary } from "@/components/ui";

/** A WhatsApp export was added: asked once, because only the client's lines can be evidence. */
export function ChatChoice({ names, onPick, onCancel }: { names: readonly string[]; onPick: (name: string) => void; onCancel: () => void }) {
  return (
    <div data-chat-choice role="group" aria-labelledby="chat-choice" className="flex flex-col gap-2.5 rounded-xl border border-line-strong bg-white px-4 py-3.5 text-left">
      <p id="chat-choice" className="text-[15px] font-semibold text-ink">
        Which one is your client?
      </p>
      <p className="text-sm leading-relaxed text-body">Only their messages count as evidence. Everyone else’s are context. The names stay in this browser.</p>
      <div className="flex flex-wrap items-center gap-2">
        {names.slice(0, 12).map((name) => (
          <button key={name} type="button" className={`${btnSecondary} max-w-full truncate`} onClick={() => onPick(name)}>
            {name}
          </button>
        ))}
        <button type="button" className={btnMuted} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
