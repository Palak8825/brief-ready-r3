"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { ClipboardCheck, FileText, Plus, ShieldCheck, SlidersHorizontal } from "@/components/icons";
import { laterPart } from "@/components/later-part";
import { railGroup, railLink, railTint } from "@/components/ui-classes";

const settingsPart = laterPart(() => import("@/components/SettingsPanel").then((m) => m.SettingsPanel));
const icon = "mx-1 size-4 shrink-0";

/** The lower half of the left rail, the same inside a brief and on My briefs: only links to what already exists. */
export function WorkspaceNav({
  briefCount = 0,
  here = false,
  onNewBrief,
  onName,
  onSettingsClosed,
}: {
  briefCount?: number;
  /** This is My briefs. */
  here?: boolean;
  /** Inside a brief: closes it and starts a new one. Elsewhere it is a link. */
  onNewBrief?: () => void;
  onName?: (name: string) => void;
  /** Where the page shows the saved briefs itself. Without it, a change opens My briefs. */
  onSettingsClosed?: () => void;
}) {
  const [settings, setSettings] = useState<"closed" | "open" | "failed">("closed");
  const button = useRef<HTMLButtonElement | null>(null);
  const row = `${railLink} ${railTint(false)}`;
  const Panel = settingsPart.Part;
  return (
    <nav aria-label="Workspace" className="flex flex-col gap-0.5 px-2">
      <p className={railGroup}>Workspace</p>
      <Link href="/briefs" aria-current={here ? "page" : undefined} className={`${railLink} ${railTint(here)}`}>
        <FileText aria-hidden className={icon} />
        <span className="flex-1">All briefs</span>
        {briefCount > 0 && <span className="text-sm">{briefCount}</span>}
      </Link>
      {/* Nothing is lost: the open brief stays under All briefs, so no confirmation. */}
      {onNewBrief ? (
        <button type="button" className={row} onClick={onNewBrief}>
          <Plus aria-hidden className={icon} />
          New brief
        </button>
      ) : (
        <Link href="/?new" className={row}>
          <Plus aria-hidden className={icon} />
          New brief
        </Link>
      )}
      <Link href="/trust" prefetch={false} className={row}>
        <ShieldCheck aria-hidden className={icon} />
        Trust report
      </Link>
      <Link href="/judges" prefetch={false} className={row}>
        <ClipboardCheck aria-hidden className={icon} />
        For judges
      </Link>
      <button
        ref={button}
        type="button"
        aria-haspopup="dialog"
        className={row}
        onClick={() => {
          const show = () => setSettings("open");
          if (settingsPart.ready()) show();
          else settingsPart.load().then(show, () => setSettings("failed"));
        }}
      >
        <SlidersHorizontal aria-hidden className={icon} />
        {settings === "failed" ? "Couldn’t load. Try again" : "Settings & backup"}
      </button>
      {settings === "open" && (
        <Panel
          onName={onName}
          onClose={(changed) => {
            setSettings("closed");
            if (onSettingsClosed) onSettingsClosed();
            // A full load on purpose: the open brief may be gone or older than its imported copy, and Back must not bring it up again.
            // eslint-disable-next-line @next/next/no-location-assign-relative-destination
            else if (changed) return window.location.assign("/briefs");
            requestAnimationFrame(() => button.current?.focus());
          }}
        />
      )}
    </nav>
  );
}
