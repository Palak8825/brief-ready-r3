"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";

const SLOT = "main-action";
const never = () => () => {};

/**
 * Where the stage's one main button goes: the header's right end from 1024 px, a bar along the bottom below that.
 * One place in the page that only CSS moves, so there is never a second copy of the button.
 */
export function MainActionSlot({ children }: { children?: ReactNode }) {
  return (
    <div
      id={SLOT}
      data-main-action
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white px-4 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] empty:hidden max-lg:[&>button]:w-full lg:static lg:z-auto lg:ml-1 lg:border-0 lg:p-0 print:hidden"
    >
      {children}
    </div>
  );
}

/** A screen's own main button, shown in the slot: the button keeps its state and stays in the screen's code. */
export function MainAction({ children }: { children: ReactNode }) {
  const slot = useSyncExternalStore<HTMLElement | null | undefined>(never, () => document.getElementById(SLOT), () => undefined);
  if (slot === undefined) return children;
  return slot && createPortal(children, slot);
}
