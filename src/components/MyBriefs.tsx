"use client";

import { FileText, Search } from "@/components/icons";
import Link from "next/link";
import { use, useEffect, useState, type FormEvent } from "react";
import { browser } from "react-dom";
import { BriefsFrame, BriefsTop, StorageNote } from "@/components/BriefsShell";
import { Backup, useBackup, type BackupActions } from "@/components/Backup";
import { btnMuted, btnPrimary, btnQuiet, btnSecondary, EmptyState, Pill, type Tone } from "@/components/ui";
import {
  briefSettled,
  byUpdated,
  deleteBrief,
  duplicateBrief,
  formatDay,
  formatDayTime,
  MAX_BRIEFS,
  readStore,
  renameBrief,
  SAVE_ERROR,
  updateStore,
  type BriefStore,
  type SavedBrief,
} from "@/lib/briefs";
import { FILTERS, inFilter, lastActivity, standingOf, timeAgo, type FilterId, type Standing } from "@/lib/brief-home";
import { browserStorage } from "@/lib/draft";

/** Search appears once there are more than this many briefs. */
export const SEARCH_FROM = 6;

export const DELETE_CONFIRM = "Delete this brief? This can't be undone.";

const STATUS_TONE: Record<Standing["kind"], Tone> = {
  send: "added",
  waiting: "dormant",
  review: "unclear",
  ready: "confirmed",
  agreed: "confirmed",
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

  function change(fn: (s: BriefStore) => BriefStore) {
    const { store: next, result } = updateStore(browserStorage(), fn);
    setStore(next);
    setSaveError(result.ok ? null : SAVE_ERROR[result.reason]);
  }

  const backup = useBackup(change);
  // "Settings & backup" in the rail works on the same saved briefs.
  const reread = () => setStore(readStore(browserStorage()));

  return (
    <BriefsDashboard
      briefs={store.briefs}
      currentId={store.currentId}
      saveError={saveError}
      onRename={(id, title) => change((s) => renameBrief(s, id, title))}
      onDuplicate={(id) => change((s) => duplicateBrief(s, id) ?? s)}
      onDelete={(id) => change((s) => deleteBrief(s, id))}
      backup={backup}
      onSettingsClosed={reread}
    />
  );
}

/** The dashboard itself, from props (rendered by the tests). */
export function BriefsDashboard({
  briefs,
  currentId = null,
  saveError = null,
  onRename,
  onDuplicate,
  onDelete,
  backup,
  onSettingsClosed,
}: {
  briefs: readonly SavedBrief[];
  /** The brief open on the main page: one click away in the rail. */
  currentId?: string | null;
  saveError?: string | null;
  onRename: (id: string, title: string) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  backup?: BackupActions;
  /** Settings was closed: briefs may have been imported or deleted there. */
  onSettingsClosed?: () => void;
}) {
  const [query, setQuery] = useState("");
  const searchable = briefs.length >= SEARCH_FROM;
  const q = searchable ? query.trim().toLowerCase() : "";
  const [filter, setFilter] = useState<FilterId>("all");
  const listed = byUpdated(briefs).map((brief) => ({ brief, standing: standingOf(brief) }));
  const shown = listed.filter((b) => inFilter(filter, b.standing) && (!q || b.brief.title.toLowerCase().includes(q)));
  const open = briefs.find((b) => b.id === currentId);
  const full = briefs.length >= MAX_BRIEFS;

  return (
    <BriefsFrame count={briefs.length} open={open} onSettingsClosed={onSettingsClosed}>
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
          <div role="group" aria-label="Show" data-brief-filters className="mt-5 flex flex-wrap gap-2">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                data-filter={f.id}
                aria-pressed={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium pointer-fine:min-h-9 ${filter === f.id ? "border-ink bg-ink text-white" : "border-line-strong bg-white text-body hover:bg-field hover:text-ink"}`}
              >
                {f.label} <span className={filter === f.id ? "" : "text-muted"}>{listed.filter((b) => inFilter(f.id, b.standing)).length}</span>
              </button>
            ))}
          </div>
          {shown.length === 0 ? (
            <div className="mt-5">
              <EmptyState icon={q ? Search : FileText} title={q ? `No briefs match “${query.trim()}”.` : FILTERS.find((f) => f.id === filter)!.none}>
                <button
                  type="button"
                  className={btnSecondary}
                  onClick={() => {
                    setQuery("");
                    setFilter("all");
                  }}
                >
                  Show all briefs
                </button>
              </EmptyState>
            </div>
          ) : (
            <ul className="mt-5 grid gap-4 md:grid-cols-2">
              {shown.map(({ brief, standing }) => (
                <BriefCard key={brief.id} brief={brief} standing={standing} canDuplicate={!full} onRename={onRename} onDuplicate={onDuplicate} onDelete={onDelete} />
              ))}
            </ul>
          )}
        </>
      )}

      {backup && (
        <div className="mt-12">
          <Backup count={briefs.length} {...backup} />
        </div>
      )}

      <StorageNote />
    </BriefsFrame>
  );
}

function BriefCard({
  brief,
  standing,
  canDuplicate,
  onRename,
  onDuplicate,
  onDelete,
}: {
  brief: SavedBrief;
  standing: Standing;
  canDuplicate: boolean;
  onRename: (id: string, title: string) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const activity = lastActivity(brief);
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
        <Pill tone={STATUS_TONE[standing.kind]}>{standing.label}</Pill>
      </div>
      <p data-activity className="text-[15px] text-body">
        {activity.text} <span className="text-muted">· {timeAgo(activity.at)}</span>
      </p>
      <p className="text-sm text-muted">
        Created {formatDay(brief.createdAt)} · Updated {formatDayTime(brief.updatedAt)}
      </p>
      <p className="text-sm text-body">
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
