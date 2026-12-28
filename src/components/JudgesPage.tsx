"use client";

import Link from "next/link";
import { Fragment, useEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { BothSides, ChangeSides, useSplit, useStoryLink } from "@/components/BothSides";
import { ProofTab } from "@/components/ProofTab";
import { Wordmark } from "@/components/ui";
import { btnPrimary, btnQuiet, btnSecondary } from "@/components/ui-classes";
import { browserStorage } from "@/lib/draft";
import { demoHref, HONEST_POINTS, JUDGE_CHAPTERS, keepSampleLinkId, sampleAnswered, STORY_TITLE, type JudgeChapter, type ProofPoint } from "@/lib/judge-demo";
import { chapterOf, keepChapter, keepTicks, keptChapter, keptTicks, type Chapter } from "@/lib/judge-story";
import { POSITIONING } from "@/lib/positioning";
import { TYPE_EXAMPLES } from "@/lib/type-examples";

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

/** The chapter in the address: "#chapter-2". */
const readHash = () => chapterOf(window.location.hash);
const subscribeHash = (changed: () => void) => {
  window.addEventListener("hashchange", changed);
  window.addEventListener("popstate", changed);
  const off = subscribe(changed);
  return () => {
    window.removeEventListener("hashchange", changed);
    window.removeEventListener("popstate", changed);
    off();
  };
};

/**
 * The judges' page: a welcome screen with one button (no code, no account),
 * then one story in four chapters, one per Round 3 improvement and one for what comes
 * after the agreement, each on the real app with what to look for. A chapter's own address (#chapter-2) opens it straight away.
 */
export default function JudgesPage({ proof }: { proof: ProofPoint[] }) {
  const chapter = useSyncExternalStore(subscribeHash, readHash, () => null);
  const inside = useSyncExternalStore(subscribe, readEntered, () => false) || chapter !== null;
  return inside ? (
    <Dashboard
      proof={proof}
      linked={chapter}
      onOut={() => {
        window.history.replaceState(null, "", "/judges");
        listeners.forEach((changed) => changed());
        setEntered(false);
      }}
    />
  ) : (
    <Welcome onIn={() => setEntered(true)} />
  );
}

function Welcome({ onIn }: { onIn: () => void }) {
  return (
    <div data-judges-login className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <aside className="on-dark relative hidden flex-col justify-between overflow-hidden bg-header p-12 text-paper lg:flex">
        <Wordmark dark />
        <div className="flex max-w-md flex-col gap-5">
          <p className="text-sm font-medium tracking-wide text-header-text">Round 3 · for the judging panel</p>
          <h1 className="font-serif font-normal tracking-[-0.02em] text-[48px] leading-[1.05]">{STORY_TITLE}.</h1>
          <ol className="flex flex-col gap-3 text-[17px] text-header-text">
            {JUDGE_CHAPTERS.map((a, i) => (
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
            <p className="text-body">One story in four short chapters: the three things we promised for Round 3, then what happens after the client agrees, with what to look for in each. No code or password needed.</p>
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

const CHAPTERS = [1, 2, 3, 4] as const;

function Dashboard({ proof, linked, onOut }: { proof: ProofPoint[]; /** The chapter in the address. */ linked: Chapter | null; onOut: () => void }) {
  const [tab, setTab] = useState<"demos" | "proof">("demos");
  const [ticked, setTicked] = useState<ReadonlySet<string>>(() => new Set(keptTicks()));
  // No chapter in the address: the one you were in, in this tab.
  const [kept] = useState(() => keptChapter() ?? 1);
  const chapter = linked ?? kept;
  useEffect(() => keepChapter(chapter), [chapter]);
  useEffect(() => keepTicks(ticked), [ticked]);

  // A chapter's link: its top comes under the bar, and a screen reader hears its name.
  const heading = useRef<HTMLHeadingElement | null>(null);
  useEffect(() => {
    if (!linked) return;
    document.getElementById(`chapter-${linked}`)?.scrollIntoView({ block: "start", behavior: "instant" });
    heading.current?.focus({ preventScroll: true });
  }, [linked]);

  const toggle = (key: string) =>
    setTicked((t) => {
      const next = new Set(t);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const act = JUDGE_CHAPTERS[chapter - 1];
  const next = CHAPTERS.find((n) => n === chapter + 1);

  return (
    <div data-judges-dashboard className="flex min-h-dvh flex-col bg-paper">
      <header className="on-dark bg-header text-paper">
        <div className="mx-auto flex w-full max-w-[1200px] items-center gap-4 px-[4%] py-3">
          <Wordmark size="md" dark />
          <span className="text-header-text max-sm:sr-only">Judges</span>
          <span className="ml-auto flex items-center gap-2">
            <Link href="/" className="inline-flex min-h-11 items-center rounded-lg px-3 font-medium whitespace-nowrap max-sm:px-1 text-header-text hover:bg-header-2 hover:text-paper">
              Open the app
            </Link>
            <button type="button" onClick={onOut} className="min-h-11 rounded-lg border border-header-line px-4 font-medium hover:bg-header-2">
              Exit
            </button>
          </span>
        </div>
      </header>

      <div className="sticky top-0 z-20 border-b border-line bg-paper">
        <div className="mx-auto flex w-full max-w-[1200px] items-center gap-3 px-[4%] py-1.5">
          <nav aria-label="Chapters" className="min-w-0">
            <ol className="flex items-center gap-1">
              {CHAPTERS.map((n) => {
                const here = tab === "demos" && n === chapter;
                return (
                  <li key={n} className="flex items-center gap-1">
                    {n > 1 && (
                      <span aria-hidden className="text-muted">
                        ·
                      </span>
                    )}
                    <a
                      href={`#chapter-${n}`}
                      data-chapter-link={n}
                      aria-current={here ? "step" : undefined}
                      onClick={() => setTab("demos")}
                      className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full px-3 text-[15px] font-medium pointer-fine:min-h-9 ${here ? "bg-selected text-ink" : "text-muted hover:bg-field hover:text-ink"}`}
                    >
                      <span className="font-semibold">{n}</span>
                      <span className="max-md:sr-only">{JUDGE_CHAPTERS[n - 1].title}</span>
                    </a>
                  </li>
                );
              })}
            </ol>
          </nav>
          <div role="group" aria-label="Show" className="ml-auto inline-flex shrink-0 gap-1 rounded-full bg-field p-1 shadow-[0_0_0_1px_var(--color-line)]">
            {(["demos", "proof"] as const).map((t) => (
              <button
                key={t}
                type="button"
                data-judges-tab={t}
                aria-pressed={tab === t}
                onClick={() => setTab(t)}
                className={`min-h-11 rounded-full px-4 text-[15px] font-medium pointer-fine:min-h-8 ${tab === t ? "bg-white text-ink shadow-[0_0_0_1px_var(--color-line)]" : "text-body hover:text-ink"}`}
              >
                {t === "demos" ? "Story" : "Proof"}
              </button>
            ))}
          </div>
        </div>
      </div>

      <main className="flex w-full flex-1 flex-col gap-10 pt-8 pb-12">
        <section className={`${column} flex flex-col gap-3`}>
          <p className="text-sm font-semibold tracking-wide text-muted">Round 3 · four chapters, about four minutes</p>
          <h1 className="max-w-3xl font-serif font-normal tracking-[-0.02em] text-[34px] leading-[1.05] text-ink sm:text-[44px]">{STORY_TITLE}</h1>
          <p data-positioning className="max-w-3xl font-serif text-[21px] leading-snug text-ink">
            {POSITIONING}
          </p>
          <p className="max-w-3xl text-[16px] leading-relaxed text-body">
            One client, one brief, all the way through. It runs in the real app on a saved result of the real pipeline, so it works even if the AI provider is down. Your own text always uses live AI.
          </p>
        </section>

        {tab === "proof" ? (
          <div className={column}>
            <ProofTab />
          </div>
        ) : (
          <>
            <ChapterSection key={act.id} n={chapter} act={act} heading={heading} ticked={ticked} onTick={toggle}>
              {next ? (
                <a href={`#chapter-${next}`} data-next-chapter className={primary}>
                  Next chapter: {JUDGE_CHAPTERS[next - 1].title} <span aria-hidden>→</span>
                </a>
              ) : (
                <button
                  type="button"
                  className={primary}
                  onClick={() => {
                    setTab("proof");
                    window.scrollTo({ top: 0, behavior: "instant" });
                  }}
                >
                  That’s the story. See the proof <span aria-hidden>→</span>
                </button>
              )}
            </ChapterSection>

            <section aria-labelledby="honest-heading" className={`${column} flex flex-col gap-5 pt-4`}>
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

            <div className={column}>
              <ProofStrip proof={proof} />
            </div>
          </>
        )}
      </main>
    </div>
  );
}

/** The page's own width; the split screens of chapters 3 and 4 go wider. */
const column = "mx-auto w-full max-w-[1200px] px-[4%]";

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

interface ChapterProps {
  n: Chapter;
  act: JudgeChapter;
  heading: RefObject<HTMLHeadingElement | null>;
  ticked: ReadonlySet<string>;
  onTick: (key: string) => void;
  /** The way on, at the chapter's end. */
  children: ReactNode;
}

function ChapterSection({ n, act, heading, ticked, onTick, children }: ChapterProps) {
  const split = useSplit();
  const both = (act.id === "confirmation" || act.id === "changes") && split;
  return (
    <section id={`chapter-${n}`} data-chapter={n} aria-labelledby="chapter-heading" className="flex scroll-mt-[74px] lg:scroll-mt-[62px] flex-col gap-3">
      <div className={`${both ? `${wideColumn} flex-wrap items-baseline gap-x-4` : `${column} flex-col gap-1`} flex`}>
        <h2 id="chapter-heading" ref={heading} tabIndex={-1} className="flex items-baseline gap-3 text-[22px] font-semibold text-ink outline-none!">
          <span className="font-serif text-[34px] leading-none font-normal">{n}</span>
          {act.title}
        </h2>
        <p className="text-[16px] leading-relaxed text-body">{act.story}</p>
      </div>

      {both && (
        <div className={wideColumn}>
          {act.id === "changes" ? <ChangeSides /> : <BothSides />}
        </div>
      )}

      <div className={`${column} flex flex-col gap-4`}>
        <div className="grid overflow-hidden rounded-xl border border-line bg-white lg:grid-cols-[1fr_1.1fr]">
          <div className="flex flex-col gap-5 p-5 sm:p-7">
            {act.promise ? (
              <figure className="flex flex-col gap-2">
                <figcaption className="text-sm font-semibold text-ink">What we promised in Round 2</figcaption>
                <blockquote className="text-[16px] leading-relaxed text-body">“{act.promise}”</blockquote>
              </figure>
            ) : (
              <div className="flex flex-col gap-2">
                <h3 className="text-sm font-semibold text-ink">Beyond the three promises</h3>
                <p className="text-[16px] leading-relaxed text-body">{act.about}</p>
              </div>
            )}
            {!both && <Actions act={act} />}
          </div>
          <LookFor act={act} ticked={ticked} onTick={onTick} />
        </div>
        <div className="flex justify-end max-sm:[&>*]:w-full">{children}</div>
      </div>
    </section>
  );
}

const wideColumn = "mx-auto w-full max-w-[1760px] px-4 xl:px-6";

function Actions({ act }: { act: JudgeChapter }) {
  if (act.id === "confirmation") return <SignoffActions />;
  if (act.id === "changes")
    return (
      <div className="mt-auto flex flex-col gap-2">
        <a href={demoHref("changes")} className={`${primary} self-start`}>
          Open the agreed brief
        </a>
        <p className="text-sm text-muted">There, press “Try a sample reply”, then Match. After Send for approval, “Open as client” shows Meera’s page; what she approves arrives by itself.</p>
      </div>
    );
  return (
    <div className="mt-auto flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        {act.id === "mixed" ? (
          <a href={demoHref("mixed")} className={primary}>
            Open Meera’s conversation
          </a>
        ) : (
          <>
            <a href={demoHref("meera")} className={primary}>
              Open Meera’s brief
            </a>
            <a href={demoHref("cafe")} className={`${btnQuiet} px-1`}>
              Compare with a café logo&nbsp;<span aria-hidden>→</span>
            </a>
          </>
        )}
      </div>
      <p className="text-sm text-muted">
        {act.id === "mixed"
          ? "It opens on “Check the conversation”; then press Analyze. Change a word there and the live AI reads it instead."
          : "The same brief as in chapter 1. A logo gets a different checklist: file formats, rights and revision rounds, no pages and no payment."}
      </p>
      {act.id !== "mixed" && (
        <p data-type-examples className="text-sm text-muted">
          One example per checklist:{" "}
          {(["bakery", "app", "logo"] as const).map((d, i) => (
            <Fragment key={d}>
              {i > 0 && " · "}
              <a href={demoHref(d)} className="inline-block py-3 font-medium text-ink underline underline-offset-4 pointer-fine:py-0">
                {d === "bakery" ? "Website" : TYPE_EXAMPLES[d].name}
              </a>
            </Fragment>
          ))}
        </p>
      )}
    </div>
  );
}

/** Under 1100 px there is no room for both sides: each one by itself, the client first. */
function SignoffActions() {
  const { link, renew } = useStoryLink();
  // Answered in the other tab: back here, the button opens an unanswered link.
  useEffect(() => {
    const onFocus = () => link && sampleAnswered(link.id) && renew();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [link, renew]);
  const keep = () => link && keepSampleLinkId(link.id, "story");
  return (
    <div className="mt-auto flex flex-col gap-2">
      <div className="flex flex-wrap gap-3">
        {link ? (
          <a href={link.url} target="_blank" rel="noopener noreferrer" className={primary} onClick={keep} onAuxClick={keep}>
            Open as the client <span aria-hidden>↗</span>
          </a>
        ) : (
          <span className="text-sm text-muted">Making the link…</span>
        )}
        <a href={demoHref("signoff")} className={secondary}>
          Open the freelancer’s side
        </a>
      </div>
      <p className="text-sm text-muted">Send the reply as the client, come back here, then open the freelancer’s side: it arrives by itself. In a hurry? There, press “Try a sample reply”, then Match.</p>
    </div>
  );
}

function LookFor({ act, ticked, onTick }: { act: JudgeChapter; ticked: ReadonlySet<string>; onTick: (key: string) => void }) {
  const done = act.lookFor.filter((_, i) => ticked.has(`${act.id}:${i}`)).length;
  return (
    <div className="flex flex-col gap-3 bg-field/60 p-5 sm:p-7">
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
  );
}
