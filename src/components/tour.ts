"use client";

import { driver, type Config, type Driver, type DriveStep } from "driver.js";
import "driver.js/dist/driver.css";
import { tourScrollTop, tourSelector, type TourStep } from "@/lib/tour";

/** driver.js adapter: browser only. Content and rules live in lib/tour.ts. */

let active: Driver | null = null;

const media = (query: string) => typeof window !== "undefined" && window.matchMedia(query).matches;
/** Phones: the popover goes above or below the element, never beside it (it would leave the screen). */
const narrow = () => media("(max-width: 639px)");

/**
 * Scrolls the step's element into view: a tall element, or one cut off at the
 * top, gets its top just below the screen's edge. driver.js then follows the
 * scroll and places the popover.
 */
function scrollForStep(element: Element | undefined, smooth: boolean): void {
  // Floating steps get driver.js's centred placeholder: nothing to scroll to.
  if (!element || element.id === "driver-dummy-element") return;
  const r = element.getBoundingClientRect();
  // What stays at the top while the page scrolls: the header on a wide screen, the stage bar on a narrow one.
  const stuck = [...document.querySelectorAll<HTMLElement>("header, [data-stage-bar]")].find((e) => getComputedStyle(e).position === "sticky");
  const bar = stuck && !element.closest("[data-stage-rail], [data-stage-bar]") ? stuck.offsetHeight : 0;
  const top = tourScrollTop({
    top: r.top,
    height: r.height,
    viewportHeight: window.innerHeight,
    scrollY: window.scrollY,
    bar,
  });
  if (top !== null) window.scrollTo({ top, behavior: smooth ? "smooth" : "auto" });
}

function baseConfig(): Config {
  const still = media("(prefers-reduced-motion: reduce)");
  return {
    animate: !still,
    smoothScroll: !still,
    // Our own scroll replaces driver.js's (which leaves a tall element's top off screen).
    scrollIntoView: false,
    onHighlightStarted: (element) => scrollForStep(element, !still),
    // driver.js marks the element as a button that opens a dialog; a card or a heading isn't one.
    onHighlighted: (element) => {
      if (element?.matches("button, a")) return;
      for (const name of ["aria-haspopup", "aria-expanded", "aria-controls"]) element?.removeAttribute(name);
    },
    allowClose: true, // Esc and a click outside close it
    allowKeyboardControl: true, // ← → move between steps
    focus: "popover", // keyboard focus moves into the popover
    overlayOpacity: 0.55,
    stagePadding: 6,
    stageRadius: 10,
    popoverClass: "br-tour",
  };
}

function toDriveStep(step: TourStep): DriveStep {
  return {
    // A floating step (anchor "") is a centred popover with no highlight.
    ...(step.anchor && { element: tourSelector(step.anchor) }),
    popover: {
      title: step.title,
      description: step.description,
      ...(step.anchor ? step.placement : undefined),
      ...(narrow() && { side: "bottom", align: "center" }),
    },
  };
}

/** The buttons of one guided-tour step. */
export interface StepButtons {
  /** The main button ("Next", "Fill it for me", "Next: the final brief →", "Done. Try your own request →"). */
  primary: string;
  onPrimary: () => void;
  /** The last step's "Close" beside the main button. */
  secondary?: string;
  /** ×, "Skip tour", Esc or a click outside: the visitor ended the tour here. */
  onClose: () => void;
}

/** Closes the step on screen without reporting it as the visitor's choice (the tour moved on). */
export function hideTourStep(): void {
  const current = active;
  if (!current) return;
  quiet = true;
  current.destroy();
  quiet = false;
}

/** True while the visitor ended it; false while code is moving to the next step. */
let quiet = false;

/**
 * Shows one guided-tour step: its element highlighted (it stays clickable, so
 * "Try a sample reply" can be pressed for real), or centred when it floats.
 * Every step has a close (×) and "Skip tour"; returns false when its element
 * isn't on the page.
 */
export function showTourStep(step: TourStep, buttons: StepButtons): boolean {
  // On the page but not drawn (the keys bar on a touch screen) is the same as not there.
  const element = step.anchor ? document.querySelector(tourSelector(step.anchor)) : null;
  const floating = !element || element.getClientRects().length === 0;
  if (floating && !step.floating) return false;
  hideTourStep();
  const shown = floating ? { ...step, anchor: "" } : step;
  // Taller than the room beside a popover: driver.js would lay it over the element's foot.
  const corner = !!step.corner && !floating && !narrow() && element!.getBoundingClientRect().height > window.innerHeight - 320;
  const tour = driver({
    ...baseConfig(),
    ...(corner && { popoverClass: "br-tour br-tour-corner" }),
    steps: [toDriveStep(shown)],
    showProgress: false,
    showButtons: ["close"],
    onPopoverRender: (popover) => {
      const add = (label: string, className: string, onClick: () => void) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = className;
        b.textContent = label;
        b.addEventListener("click", onClick);
        popover.footerButtons.append(b);
      };
      popover.footerButtons.replaceChildren();
      if (!buttons.secondary) add("Skip tour", "br-tour-skip", () => tour.destroy());
      if (buttons.secondary) add(buttons.secondary, "br-tour-skip", () => tour.destroy());
      add(buttons.primary, "br-tour-primary", buttons.onPrimary);
      popover.footer.style.display = "flex";
    },
    onDestroyed: () => {
      if (active === tour) active = null;
      if (!quiet) buttons.onClose();
    },
  });
  active = tour;
  tour.drive();
  return true;
}

/** One popover on one element, with a title and "Got it". False if the element is missing or the tour is running. */
export function showHint(anchor: string, title: string, text: string): boolean {
  if (active?.isActive()) return false;
  if (!document.querySelector(tourSelector(anchor))) return false;
  const hint = driver({
    ...baseConfig(),
    popoverClass: "br-tour br-hint",
    steps: [toDriveStep({ anchor, title, description: text })],
    showProgress: false,
    showButtons: ["next"],
    doneBtnText: "Got it",
    onDestroyed: () => {
      active = null;
    },
  });
  active = hint;
  hint.drive();
  return true;
}

export const isTourAvailable = (anchor: string) =>
  typeof document !== "undefined" && document.querySelector(tourSelector(anchor)) !== null;
