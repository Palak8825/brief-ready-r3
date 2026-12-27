"use client";

import { useEffect, useRef, useState } from "react";
import { Backup, useBackup } from "@/components/Backup";
import { STORAGE_NOTE } from "@/components/BriefsShell";
import { btnQuiet, btnSecondary } from "@/components/ui";
import { readStore, SAVE_ERROR, updateStore, type BriefStore } from "@/lib/briefs";
import { MAX_FROM } from "@/lib/confirm-link";
import { browserStorage } from "@/lib/draft";
import { readName, writeName } from "@/lib/my-name";

/** "Settings & backup": your name, and the same backup, import and delete as on My briefs. */
export function SettingsPanel({ onClose, onName }: { /** `changed`: briefs were imported or deleted. */ onClose: (changed: boolean) => void; onName?: (name: string) => void }) {
  const box = useRef<HTMLDialogElement | null>(null);
  const [name, setName] = useState(() => readName() ?? "");
  const [count, setCount] = useState(() => readStore(browserStorage()).briefs.length);
  const [changed, setChanged] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  // The browser's own dialog: it keeps the focus inside, and Escape closes it.
  useEffect(() => {
    const dialog = box.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const backup = useBackup((fn: (s: BriefStore) => BriefStore) => {
    const { store, result } = updateStore(browserStorage(), fn);
    setCount(store.briefs.length);
    setSaveError(result.ok ? null : SAVE_ERROR[result.reason]);
    if (result.ok) setChanged(true);
  });

  return (
    <dialog
      ref={box}
      data-settings
      aria-labelledby="settings-heading"
      onClose={() => onClose(changed)}
      // The dark area around it closes it too.
      onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      className="m-auto w-[min(560px,calc(100vw-2rem))] rounded-xl border border-line bg-white p-0 text-ink shadow-lg backdrop:bg-ink/40 print:hidden"
    >
      <div className="flex flex-col gap-5 px-6 py-5">
        <div className="flex items-center justify-between gap-3">
          <h2 id="settings-heading" className="text-lg font-semibold">
            Settings & backup
          </h2>
          <button type="button" className={btnQuiet} onClick={() => box.current?.close()}>
            {changed ? "See your briefs" : "Close"}
          </button>
        </div>
        <form
          className="flex flex-col gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            const typed = String(new FormData(e.currentTarget).get("name") ?? "").trim();
            writeName(typed);
            setName(typed);
            onName?.(typed);
          }}
        >
          <label htmlFor="settings-name" className="text-[15px] font-semibold">
            Your name
          </label>
          <NameRow name={name} />
        </form>
        {saveError && (
          <p role="alert" className="text-sm text-out-fg">
            {saveError}
          </p>
        )}
        <Backup count={count} {...backup} />
        <p className="border-t border-line pt-4 text-sm text-muted">{STORAGE_NOTE}</p>
      </div>
    </dialog>
  );
}

function NameRow({ name }: { name: string }) {
  const [typed, setTyped] = useState(name);
  const same = typed.trim() === name;
  return (
    <>
      <span className="flex flex-wrap items-center gap-2">
        <input
          id="settings-name"
          name="name"
          value={typed}
          maxLength={MAX_FROM}
          autoComplete="name"
          placeholder="e.g. Palak · freelance designer"
          onChange={(e) => setTyped(e.target.value)}
          className="min-h-11 min-w-0 flex-1 rounded-[10px] border border-line-strong bg-white px-3 text-base text-ink pointer-fine:min-h-9 pointer-fine:text-[15px]"
        />
        <button type="submit" className={btnSecondary} disabled={same}>
          {same && name ? "Saved" : "Save"}
        </button>
      </span>
      <span className="text-sm text-muted">Your client sees it on your next sign-off link, and it goes on the PDF.</span>
    </>
  );
}
