"use client";

import Link from "next/link";
import { btnPrimary, btnSecondary, Wordmark } from "@/components/ui";

/** Any address the app doesn't have. */
export function NotFoundPage() {
  return (
    <main data-not-found className="mx-auto flex w-full max-w-[640px] flex-1 flex-col px-5 pt-6 pb-16">
      <Link href="/" aria-label="BriefReady home" className="self-start">
        <Wordmark />
      </Link>
      <div className="flex flex-col items-start gap-5 pt-14">
        <h1 className="font-serif text-[40px] leading-[1.08] font-normal tracking-[-0.02em] text-ink sm:text-[52px]">This page doesn’t exist</h1>
        <p className="text-[17px] leading-relaxed text-body">The address may be mistyped or cut short. Your saved briefs are safe in this browser.</p>
        <div className="flex flex-wrap gap-3">
          <Link href="/" className={btnPrimary}>
            Open BriefReady
          </Link>
          <Link href="/briefs" className={btnSecondary}>
            My briefs
          </Link>
        </div>
      </div>
    </main>
  );
}
