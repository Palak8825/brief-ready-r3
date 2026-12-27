/**
 * The guided tour's drawing code (driver.js and its styles) arrives apart from
 * the page's first load: a phone can read the brief before it has it.
 */
type Tour = typeof import("@/components/tour");

let here: Tour | null = null;

export const loadTour = (): Promise<Tour> => import("@/components/tour").then((tour) => (here = tour));

/** Nothing is on screen before the code is here, so there is nothing to close. */
export const hideTourStep = () => here?.hideTourStep();
