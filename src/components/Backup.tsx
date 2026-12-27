"use client";

import { useId, useState } from "react";
import { downloadText } from "@/components/export";
import { btnMuted, btnSecondary } from "@/components/ui";
import { deleteAllBriefs, exportBriefs, importBriefs, importLine, MAX_BACKUP_BYTES, parseBackup, readStore, type BriefStore } from "@/lib/briefs";
import { browserStorage } from "@/lib/draft";

export const BACKUP_NOTE = "The file holds your clients’ words and your sign-off links. Keep it private.";
export const BACKUP_WRONG = "That isn’t a BriefReady backup. Choose the .json file you got from Export all.";
export interface BackupActions {
  /** What the last import did, or why it couldn't. */
  note: string | null;
  onExport: () => void;
  onImport: (file: File) => void;
  onDeleteAll: () => void;
}

/** Export, import and delete all, on the saved briefs. `change` writes them back and shows the result where it is used. */
export function useBackup(change: (fn: (s: BriefStore) => BriefStore) => void): BackupActions {
  const [note, setNote] = useState<string | null>(null);
  async function restore(file: File) {
    const backup = file.size > MAX_BACKUP_BYTES ? null : parseBackup(await file.text());
    if (!backup) {
      setNote(BACKUP_WRONG);
      return;
    }
    let line = "";
    change((s) => {
      const next = importBriefs(s, backup.briefs);
      line = importLine(next.count, backup.unreadable);
      return next.store;
    });
    setNote(line);
  }
  return {
    note,
    onExport: () => downloadText(`briefready-briefs-${new Date().toISOString().slice(0, 10)}.json`, exportBriefs(readStore(browserStorage()).briefs), "application/json"),
    onImport: (file) => void restore(file),
    onDeleteAll: () => {
      setNote(null);
      change(deleteAllBriefs);
    },
  };
}

/** Your data in your hands: a backup file, bringing it back, and clearing everything. */
export function Backup({ count, note, onExport, onImport, onDeleteAll }: BackupActions & { count: number }) {
  const heading = useId();
  const [confirming, setConfirming] = useState(false);
  const all = count === 1 ? "your 1 brief" : `all ${count} briefs`;
  return (
    <section data-backup aria-labelledby={heading} className="flex flex-col gap-2">
      <h2 id={heading} className="text-[17px] font-semibold text-ink">
        Back up or clear
      </h2>
      <p className="text-sm text-body">{BACKUP_NOTE}</p>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <button type="button" className={btnSecondary} disabled={count === 0} onClick={onExport}>
          Export all (.json)
        </button>
        <label className={`${btnSecondary} cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink`}>
          Import a backup
          <input
            type="file"
            accept=".json,application/json"
            className="sr-only"
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              e.currentTarget.value = "";
              if (file) onImport(file);
            }}
          />
        </label>
        {count > 0 && !confirming && (
          <button type="button" className={btnMuted} onClick={() => setConfirming(true)}>
            Delete all
          </button>
        )}
      </div>
      {confirming && count > 0 && (
        <div role="group" aria-label="Confirm delete all" className="flex flex-wrap items-center gap-2 self-start rounded-lg border border-out-line bg-out-card px-3 py-2 text-sm text-out-fg">
          <span className="mr-1">Delete {all} from this browser? This can’t be undone. Links you shared keep working until they expire.</span>
          <button
            type="button"
            className="min-h-11 rounded-lg bg-out-fg px-3 font-semibold text-white"
            onClick={() => {
              setConfirming(false);
              onDeleteAll();
            }}
          >
            Delete {all}
          </button>
          <button type="button" className="min-h-11 rounded-lg border border-line-strong bg-white px-3 text-ink" onClick={() => setConfirming(false)}>
            Cancel
          </button>
        </div>
      )}
      {note && (
        <p role="status" data-import-note className="text-sm font-medium text-ink">
          {note}
        </p>
      )}
    </section>
  );
}
