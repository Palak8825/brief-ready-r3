"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { MainActionSlot } from "@/components/MainAction";
import { EditableText, Wordmark } from "@/components/ui";
import { projectName } from "@/lib/brief-doc";

export { projectName };
/** The screens of a brief. Suggestions holds BriefReady's own ideas, beside Review. */
export type View = "review" | "suggestions" | "reply" | "brief";
const TITLES: Record<View, string> = { review: "Review", suggestions: "Suggestions", reply: "Client reply", brief: "Brief" };
/** The screen's name in the browser tab's title: "Client reply · Website for our bakery". */
export const viewTitle = (view: View, project: string) => `${TITLES[view]} · ${project}`;

const quiet = "inline-flex min-h-11 items-center rounded-full px-2.5 text-sm font-medium whitespace-nowrap text-muted hover:bg-field hover:text-ink pointer-fine:min-h-9";
const outlined =
  "inline-flex min-h-11 items-center rounded-full border border-line-strong bg-white px-3.5 text-sm font-medium whitespace-nowrap text-ink hover:bg-field pointer-fine:min-h-9";

/** White top bar: wordmark, the brief's name and status, the checklist, How it works, and the stage's main action. The stages are in StageRail.tsx. */
export function AppHeader({
  project,
  onRename,
  onNewRequest,
  onHowItWorks,
  briefCount = 0,
  checklist,
  wide = false,
  agreement,
  action,
}: {
  project: string;
  /** Renames the saved brief, as the title on the Brief does. */
  onRename?: (title: string) => void;
  onNewRequest: () => void;
  /** Replays the guided tour. */
  onHowItWorks?: () => void;
  /** Saved briefs in this browser: the "My briefs" link's count. */
  briefCount?: number;
  /** The Review tab's "Checklist: Website · change". */
  checklist?: ReactNode;
  /** The stage rail is shown: it holds the briefs and New brief. */
  wide?: boolean;
  /** "Draft", "Sent to client", "Agreed": where the brief stands with the client. */
  agreement?: ReactNode;
  /** The main action, where the screen doesn't bring its own (MainAction.tsx). */
  action?: ReactNode;
}) {
  return (
    <header className="border-b border-line bg-white print:hidden lg:sticky lg:top-0 lg:z-30">
      <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 sm:px-6 lg:min-h-16">
        <Wordmark size="md" />
        {/* The project title keeps at least ~14 characters (then an ellipsis; the full name on hover); hidden below 768px. */}
        {wide && onRename ? (
          <span data-project-title title={project} className="flex min-w-[14ch] items-center text-sm">
            <EditableText key={project} value={project} label="Rename the brief" onSave={onRename} className="block max-w-[18ch] truncate font-medium text-ink xl:max-w-[32ch]" />
          </span>
        ) : (
          <span data-project-title title={project} className="hidden max-w-[34ch] min-w-[14ch] flex-1 truncate text-sm text-muted md:block">
            {project}
          </span>
        )}
        {agreement && <span data-header-agreement>{agreement}</span>}
        <div className="ml-auto flex flex-wrap items-center gap-x-1 gap-y-1">
          {checklist}
          {!wide && (
            <Link href="/briefs" className={quiet}>
              My briefs{briefCount > 0 && ` (${briefCount})`}
            </Link>
          )}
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
          {!wide && (
            <button type="button" className={outlined} onClick={onNewRequest}>
              New request
            </button>
          )}
          <Link href="/judges" className={`${quiet} max-xl:hidden`}>
            For judges
          </Link>
          <MainActionSlot>{action}</MainActionSlot>
        </div>
      </div>
    </header>
  );
}
