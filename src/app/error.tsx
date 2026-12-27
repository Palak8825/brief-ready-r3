"use client";

import { useEffect } from "react";
import { btnPrimary, btnSecondary, Wordmark } from "@/components/ui";

/** An unexpected error while drawing a page: one plain message instead of a blank screen. The details stay in the console. */
export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main data-page-error className="mx-auto flex w-full max-w-[640px] flex-1 flex-col px-5 pt-6 pb-16">
      <Wordmark />
      <div role="alert" className="flex flex-col items-start gap-5 pt-14">
        <h1 className="font-serif text-[40px] leading-[1.08] font-normal tracking-[-0.02em] text-ink sm:text-[52px]">Something went wrong</h1>
        <p className="text-[17px] leading-relaxed text-body">This page couldn’t be shown. Your saved briefs are still in this browser.</p>
        <div className="flex flex-wrap gap-3">
          <button type="button" className={btnPrimary} onClick={() => retry()}>
            Try again
          </button>
          {/* A full page load, so nothing of the failed page is kept. */}
          <a href="/briefs" className={btnSecondary}>
            My briefs
          </a>
        </div>
      </div>
    </main>
  );
}
