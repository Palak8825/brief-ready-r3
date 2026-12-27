import { useEffect } from "react";

/**
 * The browser tab's title for a screen that has no address of its own (a
 * brief's tabs, Check the conversation). Null leaves the page's title. On
 * leaving, the title goes back unless the next page has already set its own.
 */
export function useScreenTitle(screen: string | null) {
  useEffect(() => {
    if (!screen) return;
    const before = document.title;
    const title = `${screen} · BriefReady`;
    document.title = title;
    return () => {
      if (document.title === title) document.title = before;
    };
  }, [screen]);
}
