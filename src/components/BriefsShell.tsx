import type { ReactNode } from "react";
import Link from "next/link";
import { ListSkeleton } from "@/components/Skeletons";
import { Wordmark } from "@/components/ui";
import { WorkspaceNav } from "@/components/WorkspaceNav";
import { btnPrimary, monoLabel, railGroup, railLink, railTint } from "@/components/ui-classes";

export const STORAGE_NOTE = "Your briefs are saved only in this browser. Our server keeps only a client’s reply to a sign-off link, or a note that you turned the link off, for up to 7 days.";

/**
 * The frame of My briefs: the same header, rail and widths as inside a brief, so moving between them moves only the page.
 * Plain CSS decides whether the rail shows: it is in the page before any script runs.
 */
export function BriefsFrame({ count = 0, open, onSettingsClosed, children }: { count?: number; onSettingsClosed?: () => void; /** The brief left open on the main page. */ open?: { id: string; title: string }; children: ReactNode }) {
  return (
    <>
      <header className="border-b border-line bg-white lg:sticky lg:top-0 lg:z-30">
        <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 sm:px-6 lg:min-h-16">
          <Link href="/" className="inline-flex min-h-11 items-center rounded-md" aria-label="BriefReady: back to the open brief">
            <Wordmark size="md" />
          </Link>
          <div className="ml-auto flex items-center gap-x-1">
            <Link href="/?new" className={`${btnPrimary} lg:ml-1`}>
              New brief
            </Link>
          </div>
        </div>
      </header>
      <div className="mx-auto flex w-full max-w-[1440px] items-start gap-4 px-4 pt-3 sm:px-6">
        <aside data-briefs-rail className="sticky top-[76px] hidden w-[180px] shrink-0 self-start pt-2 lg:block">
          <WorkspaceNav here briefCount={count} onSettingsClosed={onSettingsClosed} />
          {open && (
            <div className="mt-4 flex flex-col px-2">
              <p className={railGroup}>Open now</p>
              <Link href={`/?brief=${encodeURIComponent(open.id)}`} title={open.title} className={`${railLink} ${railTint(false)}`}>
                <span className="min-w-0 flex-1 truncate">{open.title}</span>
              </Link>
            </div>
          )}
        </aside>
        <div className="flex max-w-[1120px] min-w-0 flex-1 flex-col pb-16 break-words">{children}</div>
      </div>
    </>
  );
}

/** The heading of My briefs: the same in the page itself and once the briefs are read. */
export function BriefsTop({ count = null, children }: { count?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 pt-3 lg:pt-1">
      <div className="flex flex-col gap-1">
        <p className={`${monoLabel} text-ink`}>Saved in this browser</p>
        <h1 className="font-serif font-normal tracking-[-0.02em] text-[34px] leading-tight text-ink sm:text-[42px]">
          My briefs{count}
        </h1>
      </div>
      {children}
    </div>
  );
}

export const StorageNote = () => <p className="mt-12 border-t border-line pt-6 text-sm text-muted">{STORAGE_NOTE}</p>;

/** What the page shows before its scripts have read this browser's briefs: everything that doesn't depend on them. */
export function BriefsShell() {
  return (
    <BriefsFrame>
      <BriefsTop />
      <ListSkeleton />
      <StorageNote />
    </BriefsFrame>
  );
}
