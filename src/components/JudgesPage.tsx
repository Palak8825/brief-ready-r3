"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { ProofTab } from "@/components/ProofTab";
import { Wordmark } from "@/components/ui";
import { btnPrimary, btnSecondary } from "@/components/ui-classes";
import { browserStorage } from "@/lib/draft";
import { EXAMPLE_REQUEST } from "@/lib/example";
import { precomputedAnalysis } from "@/lib/example-precomputed";
import { confirmationDemoLink, demoHref, HONEST_POINTS, JUDGE_ACTS, keepSampleLinkId, nextSampleLinkId, type JudgeAct, type ProofPoint } from "@/lib/judge-demo";
import { POSITIONING } from "@/lib/positioning";

/** Remembered in this browser, so coming back from a demo opens the demos again. */
const ENTERED_KEY = "briefready:judges-entered";
let entered: boolean | null = null; // null: not read yet
const listeners = new Set<() => void>();

function readEntered(): boolean {
  if (entered === null) {
    try {
      entered = browserStorage()?.getItem(ENTERED_KEY) === "1";
    } catch {
      entered = false;
    }
  }
  return entered;
}

function setEntered(value: boolean) {
  entered = value;
  try {
    if (value) browserStorage()?.setItem(ENTERED_KEY, "1");
    else browserStorage()?.removeItem(ENTERED_KEY);
  } catch {
    // Storage is blocked: it still works until the page is closed.
  }
  listeners.forEach((changed) => changed());
}

const subscribe = (changed: () => void) => {
  listeners.add(changed);
  return () => void listeners.delete(changed);
};

/**
 * The judges' page: a welcome screen with one button (no code, no account),
 * then the three Round 3 acts with one-click demos and what to look for.
 */
export default function JudgesPage({ proof }: { proof: ProofPoint[] }) {
  const inside = useSyncExternalStore(subscribe, readEntered, () => false);
  return inside ? <Dashboard proof={proof} onOut={() => setEntered(false)} /> : <Welcome onIn={() => setEntered(true)} />;
}

function Welcome({ onIn }: { onIn: () => void }) {
  return (
    <div data-judges-login className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <aside className="on-dark relative hidden flex-col justify-between overflow-hidden bg-header p-12 text-paper lg:flex">
        <Wordmark dark />
        <div className="flex max-w-md flex-col gap-5">
          <p className="text-sm font-medium tracking-wide text-header-text">Round 3 · for the judging panel</p>
          <h1 className="font-serif font-normal tracking-[-0.02em] text-[48px] leading-[1.05]">Three improvements, each one a click away.</h1>
          <ol className="flex flex-col gap-3 text-[17px] text-header-text">
            {JUDGE_ACTS.map((a, i) => (
              <li key={a.id} className="flex gap-3">
                <span className="font-display font-bold text-paper">{i + 1}</span>
                {a.title}
              </li>
            ))}
          </ol>
        </div>
        <p className="text-sm text-header-text">No account, no password.</p>
      </aside>

      <main className="flex items-center justify-center bg-paper px-6 py-16">
        <div className="flex w-full max-w-sm flex-col gap-6">
          <div className="lg:hidden">
            <Wordmark />
          </div>
          <div className="flex flex-col gap-2">
            <h2 className="font-serif font-normal tracking-[-0.02em] text-[34px] text-ink">Welcome, judges</h2>
            <p className="text-body">One-click demos of what’s new, with what to look for in each. No code or password needed.</p>
          </div>
          <button type="button" data-judges-enter onClick={onIn} className={primary}>
            Enter as a judge <span aria-hidden>→</span>
          </button>
          <Link href="/" className="inline-flex min-h-11 items-center text-sm font-medium text-muted underline-offset-4 hover:text-ink hover:underline">
            ← Back to BriefReady
          </Link>
        </div>
      </main>
    </div>
  );
}

interface SampleLink {
  id: string;
  url: string;
}

function Dashboard({ proof, onOut }: { proof: ProofPoint[]; onOut: () => void }) {
  const [tab, setTab] = useState<"demos" | "proof">("demos");
  const [link, setLink] = useState<SampleLink | null>(null);
  const [ticked, setTicked] = useState<Set<string>>(new Set());

  // The sample confirmation link: made in the browser from the committed bakery example (no AI call).
  useEffect(() => {
    const analysis = precomputedAnalysis(EXAMPLE_REQUEST);
    if (!analysis) return;
    let live = true;
    const make = () => {
      const id = nextSampleLinkId();
      void confirmationDemoLink(analysis, window.location.origin, id).then((url) => live && setLink((l) => (l?.id === id ? l : { id, url })));
    };
    make();
    // Answered in the other tab: back here, the button opens an unanswered link.
    window.addEventListener("focus", make);
    return () => {
      live = false;
      window.removeEventListener("focus", make);
    };
  }, []);

  const toggle = (key: string) =>
    setTicked((t) => {
      const next = new Set(t);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <div data-judges-dashboard className="flex min-h-dvh flex-col bg-paper">
      <header className="on-dark bg-header text-paper">
        <div className="mx-auto flex w-full max-w-[1200px] items-center gap-4 px-[4%] py-3">
          <Wordmark size="md" dark />
          <span className="text-header-text">Judges</span>
          <span className="ml-auto flex items-center gap-2">
            <Link href="/" className="inline-flex min-h-11 items-center rounded-lg px-3 font-medium text-header-text hover:bg-header-2 hover:text-paper">
              Open the app
            </Link>
            <button type="button" onClick={onOut} className="min-h-11 rounded-lg border border-header-line px-4 font-medium hover:bg-header-2">
              Exit
            </button>
          </span>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1200px] flex-col gap-14 px-[4%] py-12">
        <section className="flex max-w-3xl flex-col gap-3">
          <p className="text-sm font-semibold tracking-wide text-muted">Round 3</p>
          <h1 className="font-serif font-normal tracking-[-0.02em] text-[44px] leading-[1.05] text-ink">What changed, and how to check it in five minutes</h1>
          <p data-positioning className="font-serif text-[24px] leading-snug text-ink">
            {POSITIONING}
          </p>
          <p className="text-[18px] leading-relaxed text-body">
            Each act opens the real app on a saved result of the real pipeline, so it works even if the AI provider is down. Your own text always uses live AI. Tick the checks as you go; they stay on this page only.
          </p>
          <div role="group" aria-label="Show" className="mt-2 inline-flex w-fit gap-1 rounded-full bg-field p-1 shadow-[0_0_0_1px_var(--color-line)]">
            {(["demos", "proof"] as const).map((t) => (
              <button
                key={t}
                type="button"
                data-judges-tab={t}
                aria-pressed={tab === t}
                onClick={() => setTab(t)}
                className={`min-h-11 rounded-full px-5 text-[15px] font-medium pointer-fine:min-h-9 ${tab === t ? "bg-white text-ink shadow-[0_0_0_1px_var(--color-line)]" : "text-body hover:text-ink"}`}
              >
                {t === "demos" ? "Demos" : "Proof"}
              </button>
            ))}
          </div>
        </section>

        {tab === "proof" ? (
          <ProofTab />
        ) : (
          <>
            <ol className="flex flex-col gap-6">
              {JUDGE_ACTS.map((act, i) => (
                <ActCard key={act.id} act={act} n={i + 1} link={link} ticked={ticked} onTick={toggle} />
              ))}
            </ol>

            <section aria-labelledby="honest-heading" className="flex flex-col gap-5">
              <h2 id="honest-heading" className="text-xl font-semibold text-ink">
                How BriefReady stays honest
              </h2>
              <ul className="grid gap-x-10 gap-y-6 md:grid-cols-2">
                {HONEST_POINTS.map(([title, body]) => (
                  <li key={title} className="flex flex-col gap-1 border-t-2 border-ink pt-3">
                    <span className="text-lg font-semibold text-ink">{title}</span>
                    <span className="text-[15px] leading-relaxed text-body">{body}</span>
                  </li>
                ))}
              </ul>
            </section>

            <ProofStrip proof={proof} />
          </>
        )}
      </main>
    </div>
  );
}

/** Four results; those from the saved run link to the trust report. */
export function ProofStrip({ proof }: { proof: ProofPoint[] }) {
  return (
    <ul aria-label="Proof" data-proof className="grid gap-x-10 gap-y-6 border-t border-line pt-8 sm:grid-cols-2 lg:grid-cols-4">
      {proof.map(({ stat, body, href }) => (
        <li key={stat} className="flex min-w-0 flex-col gap-1">
          <h2 className="text-lg leading-snug font-semibold text-ink">
            {href ? (
              <a href={href} className="underline decoration-line-strong underline-offset-4 hover:decoration-ink">
                {stat}
              </a>
            ) : (
              stat
            )}
          </h2>
          <p className="text-[15px] leading-relaxed text-body">{body}</p>
        </li>
      ))}
    </ul>
  );
}

const primary = `${btnPrimary} min-h-12 px-5 pointer-fine:min-h-11`;
const secondary = `${btnSecondary} min-h-12 px-5 pointer-fine:min-h-11`;

const NOTES: Record<JudgeAct["id"], string> = {
  mixed: "Example (precomputed): it opens on “Check the conversation”, then press Analyze. Change any word there and the live AI reads it instead. To test a real upload, download the sample files under the request box on the landing page.",
  checklists: "Example (precomputed), both of them. Open the Suggestions tab on each.",
  confirmation: "Example (precomputed). On a wide screen, both sides at once puts the client’s page beside the brief. Or open each in its own tab: send your reply as the client, then open the freelancer’s side, and it arrives by itself. In a hurry? On that tab press “Try a sample reply”, then Match.",
};

function ActCard({ act, n, link, ticked, onTick }: { act: JudgeAct; n: number; link: SampleLink | null; ticked: Set<string>; onTick: (key: string) => void }) {
  const done = act.lookFor.filter((_, i) => ticked.has(`${act.id}:${i}`)).length;
  return (
    <li data-act={act.id} className="grid overflow-hidden rounded-xl border border-line bg-white lg:grid-cols-[1fr_1.1fr]">
      <div className="flex flex-col gap-5 p-7">
        <div className="flex items-baseline gap-4">
          <span className="font-serif font-normal tracking-[-0.02em] text-[48px] leading-none text-ink">{n}</span>
          <h2 className="text-xl font-semibold text-ink">{act.title}</h2>
        </div>
        <p className="text-[16px] leading-relaxed text-body">“{act.promise}”</p>
        <div className="mt-auto flex flex-col gap-2">
          <div className="flex flex-wrap gap-3">
            {act.id === "mixed" && (
              <a href={demoHref("mixed")} className={primary}>
                Run the mixed example
              </a>
            )}
            {act.id === "checklists" && (
              <>
                <a href={demoHref("bakery")} className={primary}>
                  Bakery website
                </a>
                <a href={demoHref("cafe")} className={secondary}>
                  Café logo
                </a>
              </>
            )}
            {act.id === "confirmation" && (
              <>
                <Link href="/judges/both" prefetch={false} data-both-link className={`${primary} max-lg:hidden`}>
                  See both sides at once
                </Link>
                {link ? (
                  <a href={link.url} target="_blank" rel="noopener noreferrer" className={secondary} onClick={() => keepSampleLinkId(link.id)} onAuxClick={() => keepSampleLinkId(link.id)}>
                    Open as the client <span aria-hidden>↗</span>
                  </a>
                ) : (
                  <span className="text-sm text-muted">Making the sample link…</span>
                )}
                <a href={demoHref("confirmation")} className={secondary}>
                  Open the freelancer’s side
                </a>
              </>
            )}
          </div>
          <p className="text-sm text-muted">{NOTES[act.id]}</p>
        </div>
      </div>
      <div className="flex flex-col gap-3 bg-field/60 p-7">
        <div className="flex items-baseline justify-between">
          <h3 className="text-sm font-semibold text-ink">What to look for</h3>
          <span className="text-sm text-muted">
            {done}/{act.lookFor.length} checked
          </span>
        </div>
        <ul className="flex flex-col gap-2">
          {act.lookFor.map((l, i) => {
            const key = `${act.id}:${i}`;
            return (
              <li key={key}>
                <label className="flex cursor-pointer gap-3 rounded-lg p-2 text-[15px] leading-relaxed text-body hover:bg-white">
                  <input type="checkbox" checked={ticked.has(key)} onChange={() => onTick(key)} className="mt-1 size-4 shrink-0 accent-[var(--color-ink)]" />
                  <span className={ticked.has(key) ? "text-muted line-through" : ""}>{l}</span>
                </label>
              </li>
            );
          })}
        </ul>
      </div>
    </li>
  );
}
