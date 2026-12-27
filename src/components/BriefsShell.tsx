import type { ReactNode } from "react";
import Link from "next/link";
import { Wordmark } from "@/components/ui";
import { btnPrimary, monoLabel } from "@/components/ui-classes";

export const STORAGE_NOTE = "Your briefs are saved only in this browser. Our server keeps only a client’s reply to a confirmation link, or a note that you turned the link off, for up to 7 days.";

/** The top of My briefs: the same in the page itself and once the briefs are read. */
export function BriefsTop({ count = null, children }: { count?: ReactNode; children?: ReactNode }) {
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 border-b border-line py-6">
        <Link href="/" className="inline-flex min-h-11 items-center rounded-md" aria-label="BriefReady: back to the open brief">
          <Wordmark />
        </Link>
        <Link href="/?new" className={btnPrimary}>
          New request
        </Link>
      </header>

      <div className="flex flex-wrap items-end justify-between gap-4 pt-10">
        <div className="flex flex-col gap-1">
          <p className={`${monoLabel} text-ink`}>Saved in this browser</p>
          <h1 className="font-serif font-normal tracking-[-0.02em] text-[36px] leading-tight text-ink sm:text-[42px]">
            My briefs{count}
          </h1>
        </div>
        {children}
      </div>
    </>
  );
}

export const StorageNote = () => <p className="mt-12 border-t border-line pt-6 text-sm text-muted">{STORAGE_NOTE}</p>;

/** What the page shows before its scripts have read this browser's briefs: everything that doesn't depend on them. */
export function BriefsShell() {
  return (
    <div className="mx-auto flex w-full max-w-[1180px] flex-col px-[5%] pb-16 break-words">
      <BriefsTop />
      <p role="status" className="mt-8 min-h-[320px] text-muted">
        Loading your briefs…
      </p>
      <StorageNote />
    </div>
  );
}
