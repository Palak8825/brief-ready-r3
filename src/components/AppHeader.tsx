"use client";

import { Link2 } from "@/components/icons";
import Link from "next/link";
import type { ReactNode } from "react";
import { Wordmark } from "@/components/ui";
import { btnSecondary } from "@/components/ui-classes";
import { projectName } from "@/lib/brief-doc";

export { projectName };
/** The tabs. Suggestions holds BriefReady's own ideas, beside Review. */
export type View = "review" | "suggestions" | "reply" | "brief";
/** The tab's name in the browser tab's title: "Client reply · Website for our bakery". */
export const viewTitle = (view: View, project: string) => `${TABS.find(([id]) => id === view)![1]} · ${project}`;

const TABS: [View, string][] = [
  ["review", "Review"],
  ["suggestions", "Suggestions"],
  ["reply", "Client reply"],
  ["brief", "Brief"],
];

const quiet = "inline-flex min-h-11 items-center rounded-full px-2.5 text-sm font-medium whitespace-nowrap text-muted hover:bg-field hover:text-ink pointer-fine:min-h-9";
const outlined =
  "inline-flex min-h-11 items-center rounded-full border border-line-strong bg-white px-3.5 text-sm font-medium whitespace-nowrap text-ink hover:bg-field pointer-fine:min-h-9";

/** White top bar: wordmark, project, the tabs as one segmented control, then the checklist, My briefs, How it works, New request and For judges. */
export function AppHeader({
  project,
  view,
  onView,
  onNewRequest,
  onHowItWorks,
  pendingReplies = 0,
  briefCount = 0,
  openSuggestions = 0,
  checklist,
  tabs = true,
  agreement,
  onShare,
}: {
  project: string;
  view: View;
  onView: (view: View) => void;
  onNewRequest: () => void;
  /** Replays the guided tour. */
  onHowItWorks?: () => void;
  /** Proposed updates waiting for a decision: the Client reply tab's badge. */
  pendingReplies?: number;
  /** Saved briefs in this browser: the "My briefs" link's count. */
  briefCount?: number;
  /** Suggestions not yet used or dismissed: the Suggestions tab's badge. */
  openSuggestions?: number;
  /** The Review tab's "Checklist: Website · change". */
  checklist?: ReactNode;
  /** False on a wide screen: the stage rail holds them (StageRail.tsx). */
  tabs?: boolean;
  /** "Draft", "Sent to client", "Agreed": where the brief stands with the client. */
  agreement?: ReactNode;
  /** Opens the Brief tab at "Share for confirmation". */
  onShare?: () => void;
}) {
  const badge = (id: View) => (id === "reply" ? pendingReplies : id === "suggestions" ? openSuggestions : 0);
  return (
    <header className="border-b border-line bg-white print:hidden lg:sticky lg:top-0 lg:z-30">
      <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 sm:px-6">
        <Wordmark size="md" />
        {/* The project title keeps at least ~14 characters (then an ellipsis; the full name on hover); hidden below 768px. */}
        <span data-project-title title={project} className={`hidden max-w-[34ch] min-w-[14ch] flex-1 truncate text-sm text-muted md:block ${tabs ? "" : "lg:flex-none"}`}>
          {project}
        </span>
        {agreement && (
          <span data-header-agreement className="hidden lg:inline-flex">
            {agreement}
          </span>
        )}
        {tabs && <nav aria-label="View" className="order-last flex w-full gap-0.5 rounded-full bg-selected p-[3px] lg:order-none lg:w-auto">
          {TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={view === id}
              data-tour={id === "reply" ? "tab-reply" : id === "brief" ? "tab-brief" : undefined}
              className={`inline-flex min-h-10 flex-auto items-center justify-center gap-1.5 rounded-full px-1.5 text-[13px] font-medium whitespace-nowrap sm:px-3 sm:text-sm lg:flex-none pointer-fine:min-h-8 ${
                view === id ? "bg-white text-ink shadow-[0_1px_2px_rgb(13_13_13/0.1)]" : "text-muted hover:text-ink"
              }`}
              onClick={() => onView(id)}
            >
              {label}
              {badge(id) > 0 && (
                <span
                  data-badge
                  title={id === "reply" ? "Updates waiting for you" : "Suggestions you haven’t used or dismissed"}
                  className={`rounded-full px-1.5 text-[11px] leading-[18px] font-semibold ${id === "reply" ? "bg-ink text-white" : "bg-line-strong text-ink max-sm:hidden"}`}
                >
                  {badge(id)}
                </span>
              )}
            </button>
          ))}
        </nav>}
        <div className="ml-auto flex flex-wrap items-center gap-x-1 gap-y-1">
          {checklist}
          <Link href="/briefs" className={quiet}>
            My briefs{briefCount > 0 && ` (${briefCount})`}
          </Link>
          {onHowItWorks && (
            <button type="button" aria-label="How it works" className={`${quiet} min-w-11 justify-center gap-1.5 pointer-fine:min-w-9`} onClick={onHowItWorks}>
              <span aria-hidden className="inline-flex size-5 items-center justify-center rounded-full border border-current text-xs">
                ?
              </span>
              {/* Icon only: the button keeps its name. */}
              <span className="hidden 2xl:inline">How it works</span>
            </button>
          )}
          {/* Nothing is lost: the brief stays on My briefs, so no confirmation. Delete there is the only destructive action. */}
          <button type="button" className={tabs ? outlined : quiet} onClick={onNewRequest}>
            New request
          </button>
          <Link href="/judges" className={`${tabs ? outlined : quiet} ml-1 hidden xl:inline-flex`}>
            For judges
          </Link>
          {onShare && (
            <button type="button" data-header-share className={`${btnSecondary} ml-1 border-ink`} onClick={onShare}>
              <Link2 aria-hidden className="size-4 shrink-0" />
              Share with client
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
