import { createElement, use, type ComponentType } from "react";

/**
 * A screen whose code arrives apart from the page's first load. Unlike
 * React.lazy it draws at once when its code is already here, so opening a tab
 * works exactly as if it had been part of the page: `load()` first, then show.
 */
export interface LaterPart<P> {
  /** Suspends when drawn before its code is here (a refresh on that tab). */
  Part: ComponentType<P>;
  ready: () => boolean;
  /** Fetches the code once. A failed try (no connection) is forgotten, so the next one asks again. */
  load: () => Promise<unknown>;
}

export function laterPart<P extends object>(fetchPart: () => Promise<ComponentType<P>>): LaterPart<P> {
  let here: ComponentType<P> | null = null;
  let coming: Promise<ComponentType<P>> | null = null;
  const load = () =>
    (coming ??= fetchPart().then(
      (part) => (here = part),
      (e: unknown) => {
        coming = null;
        throw e;
      },
    ));
  const Part = (props: P) => createElement(here ?? use(load()), props);
  return { Part, ready: () => here !== null, load };
}

/** Long enough for the first screen to finish on a slow phone. */
export const SETTLE_MS = 3000;
const TOUCHED = ["pointerdown", "keydown"] as const;

/**
 * Runs the jobs one at a time, while the browser has nothing better to do.
 * They start once the screen has settled, or at the first touch or key: a tap
 * on a tab may be next. `settleMs` null: only at the first touch or key, so someone
 * who just reads the page downloads nothing more. Returns how to stop.
 */
export function whenIdle(jobs: readonly (() => Promise<unknown>)[], settleMs: number | null = SETTLE_MS): () => void {
  let stopped = false;
  let started = false;
  const idle = (run: () => void) => (typeof window.requestIdleCallback === "function" ? window.requestIdleCallback(run, { timeout: 3000 }) : window.setTimeout(run, 800));
  const next = (i: number) => {
    if (stopped || i >= jobs.length) return;
    // A job that fails is tried again when its screen is opened.
    idle(() => !stopped && void jobs[i]().catch(() => {}).then(() => next(i + 1)));
  };
  const start = () => {
    if (started) return;
    started = true;
    clean();
    next(0);
  };
  const timer = settleMs === null ? undefined : setTimeout(start, settleMs);
  for (const e of TOUCHED) window.addEventListener(e, start, { passive: true });
  const clean = () => {
    clearTimeout(timer);
    for (const e of TOUCHED) window.removeEventListener(e, start);
  };
  return () => {
    stopped = true;
    clean();
  };
}
