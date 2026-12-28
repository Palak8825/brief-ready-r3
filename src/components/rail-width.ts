import { useSyncExternalStore } from "react";

/** The left rail inside a brief: open, or a 56 px strip of icons. Your choice is remembered; until you make one, narrow screens start with the strip. */
const KEY = "briefready:rail";
const ROOM = "(min-width: 1440px)";
type Width = "open" | "strip";

const listeners = new Set<() => void>();
/** Storage blocked: the choice still holds until the page closes. */
let chosen: Width | null = null;

function saved(): Width | null {
  if (chosen) return chosen;
  try {
    const kept = window.localStorage.getItem(KEY);
    return kept === "open" || kept === "strip" ? kept : null;
  } catch {
    return null;
  }
}
const now = (): Width => saved() ?? (window.matchMedia(ROOM).matches ? "open" : "strip");

function subscribe(changed: () => void) {
  const media = window.matchMedia(ROOM);
  media.addEventListener("change", changed);
  listeners.add(changed);
  return () => {
    media.removeEventListener("change", changed);
    listeners.delete(changed);
  };
}

export const useRailWidth = () => useSyncExternalStore(subscribe, now, (): Width => "open");

export function toggleRail() {
  chosen = now() === "open" ? "strip" : "open";
  try {
    window.localStorage.setItem(KEY, chosen);
  } catch {
    // Kept for this visit only.
  }
  listeners.forEach((f) => f());
}
