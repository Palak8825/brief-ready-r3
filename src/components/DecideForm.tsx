"use client";

import { useState } from "react";
import { btnPrimary, btnQuiet } from "@/components/ui";
import { MAX_DECIDED_CHARS } from "@/lib/decide";

/**
 * "Decide for the client": one line to fill in, started with the project
 * checklist's suggestion when it has one. What is saved is yours, never the
 * client's answer.
 */
export function DecideForm({ topic, suggested, onSave, onCancel }: { topic: string; suggested: string | null; onSave: (value: string) => void; onCancel: () => void }) {
  const [text, setText] = useState(suggested ?? "");
  return (
    <form
      data-decide-form
      className="flex w-full flex-col gap-2 rounded-[10px] border border-dashed border-added-line bg-added-card p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) onSave(text.trim());
      }}
    >
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium text-added-fg">
          Your choice for {topic}
          {suggested && <span className="font-normal"> · suggested by the project checklist, edit as you like</span>}
        </span>
        <textarea
          autoFocus
          rows={2}
          maxLength={MAX_DECIDED_CHARS}
          placeholder="What you’ll do, in a few words"
          className="w-full resize-y rounded-[10px] border border-line-strong bg-white px-3 py-2 text-base leading-normal text-ink placeholder:text-missing sm:text-[15px]"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") onCancel();
          }}
        />
      </label>
      <span className="flex flex-wrap items-center gap-2">
        <button type="submit" className={btnPrimary} disabled={!text.trim()}>
          Save as my decision
        </button>
        <button type="button" className={btnQuiet} onClick={onCancel}>
          Cancel
        </button>
      </span>
      <p className="text-sm text-muted">Saved as decided by you, not by the client. The sign-off link lets them approve it.</p>
    </form>
  );
}
