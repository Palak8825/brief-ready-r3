"use client";

import { FileText, Search } from "@/components/icons";
import Link from "next/link";
import { use, useEffect, useState, type FormEvent } from "react";
import { browser } from "react-dom";
import { BriefsTop, StorageNote } from "@/components/BriefsShell";
import { downloadText } from "@/components/export";
import { btnMuted, btnPrimary, btnQuiet, btnSecondary, EmptyState, Pill, type Tone } from "@/components/ui";
import {
  briefSettled,
  briefStatus,
  byUpdated,
  deleteAllBriefs,
  deleteBrief,
  duplicateBrief,
  exportBriefs,
  formatDay,
  formatDayTime,
  importBriefs,
  importLine,
  MAX_BACKUP_BYTES,
  MAX_BRIEFS,
  parseBackup,
  readStore,
  renameBrief,
  SAVE_ERROR,
  updateStore,
  type BriefStatus,
  type BriefStore,
  type SavedBrief,
} from "@/lib/briefs";
import { browserStorage } from "@/lib/draft";

/** Search appears once there are more than this many briefs. */
export const SEARCH_FROM = 6;

export const BACKUP_NOTE = "The file holds your clients’ words and your sign-off links. Keep it private.";
export const BACKUP_WRONG = "That isn’t a BriefReady backup. Choose the .json file you got from Export all.";
export const DELETE_CONFIRM = "Delete this brief? This can't be undone.";

const STATUS_TONE: Record<BriefStatus["kind"], Tone> = {
  send: "added",
  waiting: "dormant",
  review: "unclear",
  ready: "confirmed",
};

/** /briefs: renders only in the browser, because the briefs live in localStorage. */
export default function MyBriefs() {
  use(browser("Saved briefs live in this browser's localStorage."));
  const [store, setStore] = useState<BriefStore>(() => readStore(browserStorage()));
  const [saveError, setSaveError] = useState<string | null>(null);

  // Next keeps this page alive (React Activity) while you work on a brief; Effects re-run when it is shown
  // again, so the list is re-read from localStorage (the external system) every time, never stale.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStore(readStore(browserStorage()));
  }, []);

  const [imported, setImported] = useState<string | null>(null);

  async function restore(file: File) {
    const backup = file.size > MAX_BACKUP_BYTES ? null : parseBackup(await file.text());
    if (!backup) {
      setImported(BACKUP_WRONG);
      return;
    }
    let line = "";
    change((s) => {
      const next = importBriefs(s, backup.briefs);
      line = importLine(next.count, backup.unreadable);
      return next.store;
    });
    setImported(line);
  }

  function change(fn: (s: BriefStore) => BriefStore) {
    const { store: next, result } = updateStore(browserStorage(), fn);
    setStore(next);
    setSaveError(result.ok ? null : SAVE_ERROR[result.reason]);
  }

  return (
    <BriefsDashboard
      briefs={store.briefs}
      saveError={saveError}
      onRename={(id, title) => change((s) => renameBrief(s, id, title))}
      onDuplicate={(id) => change((s) => duplicateBrief(s, id) ?? s)}
      onDelete={(id) => change((s) => deleteBrief(s, id))}
      onExport={() => downloadText(`briefready-briefs-${new Date().toISOString().slice(0, 10)}.json`, exportBriefs(readStore(browserStorage()).briefs), "application/json")}
      onImport={(file) => void restore(file)}
      importNote={imported}
      onDeleteAll={() => {
        setImported(null);
        change(deleteAllBriefs);
      }}
    />
  );
}

/** The dashboard itself, from props (rendered by the tests). */
export function BriefsDashboard({
  briefs,
  saveError = null,
  onRename,
  onDuplicate,
  onDelete,
  onExport,
  onImport,
  onDeleteAll,
  importNote = null,
}: {
  briefs: readonly SavedBrief[];
  saveError?: string | null;
  onRename: (id: string, title: string) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onExport?: () => void;
  onImport?: (file: File) => void;
  onDeleteAll?: () => void;
  /** What the last import did, or why it couldn't. */
  importNote?: string | null;
}) {
  const [query, setQuery] = useState("");
  const searchable = briefs.length >= SEARCH_FROM;
  const q = searchable ? query.trim().toLowerCase() : "";
  const shown = byUpdated(briefs).filter((b) => !q || b.title.toLowerCase().includes(q));
  const full = briefs.length >= MAX_BRIEFS;

  return (
    <div className="mx-auto flex w-full max-w-[1180px] flex-col px-[5%] pb-16 break-words">
      <BriefsTop count={briefs.length > 0 && <span className="text-muted"> ({briefs.length})</span>}>
        {searchable && (
          <label className="flex w-full flex-col gap-1 sm:w-72">
            <span className="text-sm font-medium text-ink">Search by title</span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="min-h-11 rounded-lg border border-line-strong bg-field px-3 text-ink"
            />
          </label>
        )}
      </BriefsTop>

      {saveError && (
        <p role="alert" className="mt-6 rounded-xl border border-out-line bg-out-card px-4 py-3 text-out-fg">
          {saveError}
        </p>
      )}

      {briefs.length === 0 ? (
        <section data-empty-state className="mt-8">
          <EmptyState icon={FileText} title="No briefs yet. Paste a client message or try the example.">
            <Link href="/?new" className={btnPrimary}>
              Paste a client message
            </Link>
            <Link href="/?example" className={btnQuiet}>
              Try the example
            </Link>
          </EmptyState>
        </section>
      ) : (
        <>
          {full && (
            <p role="status" className="mt-6 rounded-xl border border-unclear-line bg-unclear-bg px-4 py-3 text-sm text-unclear-fg">
              {MAX_BRIEFS} briefs is the most this browser keeps. A new analysis replaces the one untouched longest; delete briefs you no longer need to keep it.
            </p>
          )}
          {shown.length === 0 ? (
            <div className="mt-8">
              <EmptyState icon={Search} title={`No briefs match “${query.trim()}”.`}>
                <button type="button" className={btnSecondary} onClick={() => setQuery("")}>
                  Clear the search
                </button>
              </EmptyState>
            </div>
          ) : (
            <ul className="mt-8 grid gap-4 md:grid-cols-2">
              {shown.map((b) => (
                <BriefCard key={b.id} brief={b} canDuplicate={!full} onRename={onRename} onDuplicate={onDuplicate} onDelete={onDelete} />
              ))}
            </ul>
          )}
        </>
      )}

      {onExport && onImport && onDeleteAll && <Backup count={briefs.length} note={importNote} onExport={onExport} onImport={onImport} onDeleteAll={onDeleteAll} />}

      <StorageNote />
    </div>
  );
}

/** Your data in your hands: a backup file, bringing it back, and clearing everything. */
function Backup({ count, note, onExport, onImport, onDeleteAll }: { count: number; note: string | null; onExport: () => void; onImport: (file: File) => void; onDeleteAll: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const all = count === 1 ? "your 1 brief" : `all ${count} briefs`;
  return (
    <section data-backup aria-labelledby="backup-heading" className="mt-12 flex flex-col gap-2">
      <h2 id="backup-heading" className="text-[17px] font-semibold text-ink">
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

function BriefCard({
  brief,
  canDuplicate,
  onRename,
  onDuplicate,
  onDelete,
}: {
  brief: SavedBrief;
  canDuplicate: boolean;
  onRename: (id: string, title: string) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const status = briefStatus(brief);
  const settled = briefSettled(brief);

  function submitRename(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const title = new FormData(e.currentTarget).get("title");
    if (typeof title === "string") onRename(brief.id, title);
    setRenaming(false);
  }

  return (
    <li data-brief={brief.id} className="flex min-w-0 flex-col gap-3 rounded-xl border border-line bg-white px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        {renaming ? (
          <form onSubmit={submitRename} className="flex min-w-0 flex-[1_1_14rem] flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor={`title-${brief.id}`}>
              Brief title
            </label>
            <input
              id={`title-${brief.id}`}
              name="title"
              defaultValue={brief.title}
              autoFocus
              maxLength={120}
              onKeyDown={(e) => e.key === "Escape" && setRenaming(false)}
              className="min-h-11 min-w-0 flex-1 rounded-lg border border-line-strong bg-field px-3 text-ink"
            />
            <button type="submit" className={btnQuiet}>
              Save
            </button>
            <button type="button" className={btnMuted} onClick={() => setRenaming(false)}>
              Cancel
            </button>
          </form>
        ) : (
          <h2 className="min-w-0 flex-[1_1_12rem] text-lg leading-snug font-semibold text-ink">{brief.title}</h2>
        )}
        <Pill tone={STATUS_TONE[status.kind]}>{status.label}</Pill>
      </div>
      <p className="text-sm text-muted">
        Created {formatDay(brief.createdAt)} · Updated {formatDayTime(brief.updatedAt)}
        {brief.lastReplyAt && <> · Last reply {formatDay(brief.lastReplyAt)}</>}
      </p>
      <p className="font-mono text-[13px] text-body">
        {settled.num} of {settled.den} decisions settled
      </p>
      {confirming ? (
        <div role="group" aria-label="Confirm delete" className="flex flex-wrap items-center gap-2 rounded-lg border border-out-line bg-out-card px-3 py-2 text-sm text-out-fg">
          <span className="mr-1">{DELETE_CONFIRM}</span>
          <button type="button" className="min-h-11 rounded-lg bg-out-fg px-3 font-semibold text-white" onClick={() => onDelete(brief.id)}>
            Delete
          </button>
          <button type="button" className="min-h-11 rounded-lg border border-line-strong bg-white px-3 text-ink" onClick={() => setConfirming(false)}>
            Cancel
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-1 gap-y-1">
          <Link href={`/?brief=${encodeURIComponent(brief.id)}`} className={`${btnSecondary} mr-2 min-h-11`}>
            Open <span className="sr-only">{brief.title}</span>
          </Link>
          <button
            type="button"
            className={btnQuiet}
            disabled={!canDuplicate}
            title={canDuplicate ? undefined : `${MAX_BRIEFS} briefs is the maximum: delete one to duplicate.`}
            onClick={() => onDuplicate(brief.id)}
          >
            Duplicate
          </button>
          <button type="button" className={btnQuiet} onClick={() => setRenaming(true)}>
            Rename
          </button>
          <button type="button" className={btnMuted} onClick={() => setConfirming(true)}>
            Delete
          </button>
        </div>
      )}
    </li>
  );
}
