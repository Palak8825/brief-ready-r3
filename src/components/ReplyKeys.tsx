"use client";

import { useEffect, useState } from "react";

const KEYS: [string, string][] = [
  ["J / K", "next or previous update"],
  ["A", "accept it, or use the reply"],
  ["R", "reject it, or keep the original"],
  ["U", "undo the last step"],
  ["?", "show or hide this list"],
];

/** The cards still waiting for you, in the order on screen. */
const cards = () => [...document.querySelectorAll<HTMLElement>("#client-reply [data-update]")];
const focus = (card: HTMLElement | undefined) => {
  card?.scrollIntoView({ block: "center" });
  card?.focus({ preventScroll: true });
};

/** Typing, a dialog, the guided tour or the Ask panel: the keys belong to them. A one-time hint doesn't count. */
const busy = (el: Element | null) => !!el?.closest("input, textarea, select, [contenteditable], [data-ask-panel]") || !!document.querySelector("dialog[open], .driver-popover:not(.br-hint)");

/**
 * Keys for the updates on Client reply. Each presses the card's own button, so
 * it does exactly what a click does. A and R only act on the card you are on:
 * with none picked, they go to the first one and change nothing.
 */
export function ReplyKeys({ pending }: { pending: number }) {
  const [help, setHelp] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey || busy(document.activeElement)) return;
      const key = e.key.toLowerCase();
      if (key === "?") return setHelp((h) => !h);
      if (key === "u") return document.querySelector<HTMLElement>("[data-undo] button")?.click();
      if (!["j", "k", "a", "r"].includes(key)) return;
      const all = cards();
      const at = all.findIndex((c) => c.contains(document.activeElement));
      if (all.length === 0) return;
      e.preventDefault();
      // Whoever is using the keys has read the one-time hint: close it, so it doesn't cover the card.
      document.querySelector<HTMLElement>(".br-hint .driver-popover-next-btn")?.click();
      if (key === "j") return focus(all[Math.min(at + 1, all.length - 1)]);
      if (key === "k") return focus(all[Math.max(at - 1, 0)]);
      if (at < 0) return focus(all[0]);
      const button = all[at].querySelector<HTMLButtonElement>(`[data-key="${key}"]`);
      // A card with its own choices ("Decide for the client", "Ask again") has no plain accept: its buttons say what they do.
      if (!button) return all[at].querySelector<HTMLElement>("button")?.focus();
      const next = all[at + 1] ?? all[at - 1];
      button.click();
      requestAnimationFrame(() => requestAnimationFrame(() => next && focus(document.getElementById(next.id) ?? undefined)));
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  if (pending === 0 && !help) return null;
  const kbd = "rounded border border-line-strong bg-field px-1.5 text-xs font-semibold text-ink";
  return (
    <div data-reply-keys className="sticky bottom-4 z-20 hidden self-start rounded-xl border border-line bg-white px-3.5 py-2 text-[13px] text-body shadow-lg lg:pointer-fine:block print:hidden">
      {help ? (
        <dl className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5 py-1">
          {KEYS.map(([k, what]) => (
            <div key={k} className="contents">
              <dt>
                <kbd className={kbd}>{k}</kbd>
              </dt>
              <dd>{what}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
          <kbd className={kbd}>J</kbd>/<kbd className={kbd}>K</kbd> move · <kbd className={kbd}>A</kbd> accept · <kbd className={kbd}>R</kbd> reject · <kbd className={kbd}>U</kbd> undo · <kbd className={kbd}>?</kbd> all keys
        </p>
      )}
    </div>
  );
}
