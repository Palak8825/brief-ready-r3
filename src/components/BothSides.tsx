"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useWide } from "@/components/StageRail";
import { btnPrimary, btnSecondary, monoLabel, Wordmark } from "@/components/ui";
import { newLinkId } from "@/lib/confirmation";
import { EXAMPLE_REQUEST } from "@/lib/example";
import { precomputedAnalysis } from "@/lib/example-precomputed";
import { confirmationDemoLink, demoHref, keepSampleLinkId } from "@/lib/judge-demo";

const STEPS = ["On the client’s page, change Payment and mark the rest correct.", "Type a name and press Send.", "In the brief, press “Use the reply”, then open Brief."];

/**
 * The sign-off, both sides at once: the client's real page beside the real
 * brief. Two ordinary pages of this site in frames, nothing acted out: the
 * reply travels through the server as it does between two people.
 */
export function BothSides() {
  const wide = useWide();
  const [demo, setDemo] = useState<{ id: string; url: string } | null>(null);
  const [round, setRound] = useState(0);

  // A new link each time, so it never opens on an earlier reply. Kept before the frames load: the brief looks for this one.
  useEffect(() => {
    const analysis = precomputedAnalysis(EXAMPLE_REQUEST);
    if (!analysis) return;
    let live = true;
    const id = newLinkId();
    void confirmationDemoLink(analysis, window.location.origin, id).then((url) => {
      if (!live) return;
      keepSampleLinkId(id);
      setDemo({ id, url });
    });
    return () => {
      live = false;
    };
  }, [round]);

  return (
    <div data-both-sides className="flex min-h-dvh flex-col bg-paper lg:h-dvh">
      <header className="border-b border-line bg-white">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2.5 sm:px-6">
          <Wordmark size="md" />
          <h1 className="text-[15px] font-semibold text-ink">Both sides at once</h1>
          {wide && (
            <ol className="flex min-w-0 flex-1 flex-wrap gap-x-5 gap-y-1 text-sm text-body">
              {STEPS.map((s, i) => (
                <li key={s}>
                  <span className="font-semibold text-ink">{i + 1}.</span> {s}
                </li>
              ))}
            </ol>
          )}
          <span className="ml-auto flex items-center gap-2">
            {wide && (
              <button type="button" className={btnSecondary} disabled={!demo} onClick={() => (setDemo(null), setRound((n) => n + 1))}>
                Start again
              </button>
            )}
            <Link href="/judges" className={btnSecondary}>
              Back to the demos
            </Link>
          </span>
        </div>
      </header>

      {!wide ? (
        <div className="flex max-w-xl flex-col gap-4 px-4 py-8 sm:px-6">
          <p className="text-[16px] leading-relaxed text-body">This view needs a wider screen. Here, open each side by itself: send the client’s reply first, then open the brief.</p>
          <div className="flex flex-wrap gap-3">
            {demo && (
              <a href={demo.url} target="_blank" rel="noopener noreferrer" className={btnPrimary}>
                Open as the client <span aria-hidden>↗</span>
              </a>
            )}
            <a href={demoHref("confirmation")} className={btnSecondary}>
              Open the freelancer’s side
            </a>
          </div>
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-[390px_minmax(0,1fr)] gap-4 p-4">
          <Side label="Your client’s phone" title="The client’s page" src={demo?.url} frame={demo?.id} />
          <Side label="Your screen" title="The freelancer’s brief" src={demo ? `${demoHref("confirmation")}&notour` : undefined} frame={demo?.id} />
        </div>
      )}
    </div>
  );
}

function Side({ label, title, src, frame }: { label: string; title: string; src?: string; /** Another link: the frame starts over. */ frame?: string }) {
  return (
    <section aria-label={title} className="flex min-h-0 min-w-0 flex-col gap-2">
      <p className={`${monoLabel} text-muted`}>{label}</p>
      <div className="min-h-0 flex-1 overflow-hidden rounded-xl border border-line-strong bg-white shadow-lg">
        {src ? <iframe key={frame} title={title} src={src} className="block h-full w-full" /> : <p className="p-5 text-sm text-muted">Making the sample link…</p>}
      </div>
    </section>
  );
}
