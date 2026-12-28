"use client";

import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { btnSecondary, monoLabel } from "@/components/ui";
import { newLinkId } from "@/lib/confirmation";
import { meeraBrief } from "@/lib/demo-precomputed";
import { confirmationDemoLink, demoHref, keepSampleLinkId } from "@/lib/judge-demo";
import { STORY_CHANGE_KEY } from "@/lib/sample-link";

const SPLIT = "(min-width: 1100px)";
const subscribeSplit = (changed: () => void) => {
  const media = window.matchMedia(SPLIT);
  media.addEventListener("change", changed);
  return () => media.removeEventListener("change", changed);
};
/** Room for the brief and a phone beside each other. */
export const useSplit = () => useSyncExternalStore(subscribeSplit, () => window.matchMedia(SPLIT).matches, () => false);

/** Meera's confirmation link, a new one on every visit: it never opens on an earlier reply. */
export function useStoryLink(): { link: { id: string; url: string } | null; renew: () => void } {
  const [link, setLink] = useState<{ id: string; url: string } | null>(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    void meeraBrief().then(async (meera) => {
      if (!meera) return;
      const id = newLinkId();
      const url = await confirmationDemoLink(meera.analysis, window.location.origin, id, meera.title);
      if (live) setLink({ id, url });
    });
    return () => {
      live = false;
    };
  }, [round]);
  return { link, renew: useCallback(() => setRound((n) => n + 1), []) };
}

const STEPS = ["On Meera’s phone, change Launch date and mark the rest correct.", "Type a name and press Send reply.", "In the brief, accept the change, then open Brief."];

const CHANGE_STEPS = ["In the brief, press “Try a sample reply”, then Match.", "Type a fee or days on each card and press Send for approval.", "On Meera’s phone, approve and send. Then open Brief."];

/**
 * Chapter 4, both sides at once. Her phone waits until you send her a change:
 * the brief leaves the link's address in this browser, and the phone opens it.
 */
export function ChangeSides() {
  const [round, setRound] = useState(0);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    try {
      localStorage.removeItem(STORY_CHANGE_KEY);
    } catch {
      // Storage blocked: "Open as client" in the brief opens her page.
    }
    const onSent = (e: StorageEvent) => {
      if (e.key === STORY_CHANGE_KEY && e.newValue) setUrl(e.newValue);
    };
    window.addEventListener("storage", onSent);
    return () => window.removeEventListener("storage", onSent);
  }, [round]);
  return (
    <SidesLayout steps={CHANGE_STEPS} ready onAgain={() => (setUrl(null), setRound((n) => n + 1))}>
      <Side label="Your screen" title="The freelancer’s brief" src={`${demoHref("changes")}&notour`} frame={`brief-${round}`} className="rounded-xl border border-line-strong shadow-lg" />
      <Side label="Meera’s phone" title="The client’s page" src={url ?? undefined} frame={url ?? "waiting"} waiting="Nothing to approve yet. Her page opens here when you send her a change." className="rounded-[34px] border-[9px] border-ink shadow-lg" />
    </SidesLayout>
  );
}

function SidesLayout({ steps, ready, onAgain, children }: { steps: readonly string[]; ready: boolean; onAgain: () => void; children: ReactNode }) {
  return (
    <div data-both-sides className="flex flex-col gap-2">
      <div className="flex items-center gap-x-6 gap-y-2">
        <ol className="flex min-w-0 flex-1 flex-wrap gap-x-5 gap-y-1 text-sm text-body">
          {steps.map((s, i) => (
            <li key={s}>
              <span className="font-semibold text-ink">{i + 1}.</span> {s}
            </li>
          ))}
        </ol>
        <button type="button" className={btnSecondary} disabled={!ready} onClick={onAgain}>
          Start again
        </button>
      </div>
      <div className="grid h-[max(520px,calc(100dvh-168px))] grid-cols-[minmax(0,1fr)_394px] gap-4">{children}</div>
    </div>
  );
}

/**
 * Chapter 3, both sides at once: the brief beside the client's real page on a
 * phone. Two ordinary pages of this site in frames, nothing acted out: the
 * reply travels through the server as it does between two people.
 */
export function BothSides() {
  const { link, renew } = useStoryLink();
  // Kept before the frames load: the brief looks for this link.
  const [shown, setShown] = useState<typeof link>(null);
  useEffect(() => {
    if (!link) return;
    keepSampleLinkId(link.id, "story");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setShown(link);
  }, [link]);

  return (
    <SidesLayout steps={STEPS} ready={!!shown} onAgain={() => (setShown(null), renew())}>
        <Side label="Your screen" title="The freelancer’s brief" src={shown ? `${demoHref("signoff")}&notour` : undefined} frame={shown?.id} className="rounded-xl border border-line-strong shadow-lg" />
        <Side label="Meera’s phone" title="The client’s page" src={shown?.url} frame={shown?.id} className="rounded-[34px] border-[9px] border-ink shadow-lg" />
    </SidesLayout>
  );
}

function Side({ label, title, src, frame, waiting = "Making the link…", className }: { waiting?: string; label: string; title: string; src?: string; /** Another link: the frame starts over. */ frame?: string; className: string }) {
  return (
    <section aria-label={title} className="flex min-h-0 min-w-0 flex-col gap-1.5">
      <p className={`${monoLabel} text-muted`}>{label}</p>
      <div className={`min-h-0 flex-1 overflow-hidden bg-white ${className}`}>
        {src ? <iframe key={frame} title={title} src={src} className="block h-full w-full" /> : <p className="p-5 text-sm text-muted">{waiting}</p>}
      </div>
    </section>
  );
}
