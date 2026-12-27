"use client";

import { useState } from "react";
import { btnMuted, btnPrimary } from "@/components/ui";

/** After the first reply, a brief that still has no name: a name from what the client settled, for you to keep or change. */
export function TitleOffer({ suggested, onSave, onDismiss }: { suggested: string; onSave: (title: string) => void; onDismiss: () => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  const title = typed ?? suggested;
  return (
    <form
      data-title-offer
      className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-line bg-white px-[18px] py-3 print:hidden"
      onSubmit={(e) => {
        e.preventDefault();
        if (title.trim()) onSave(title);
      }}
    >
      <label htmlFor="brief-title-offer" className="text-[15px] font-medium text-ink">
        This brief has no name yet.
      </label>
      <input
        id="brief-title-offer"
        value={title}
        maxLength={120}
        placeholder="Name it, e.g. Website for our bakery"
        onChange={(e) => setTyped(e.target.value)}
        className="min-h-11 min-w-0 flex-[1_1_16rem] rounded-lg border border-line-strong bg-field px-3 text-ink pointer-fine:min-h-9"
      />
      <button type="submit" className={btnPrimary} disabled={!title.trim()}>
        Use this name
      </button>
      <button type="button" className={btnMuted} onClick={onDismiss}>
        Not now
      </button>
    </form>
  );
}
