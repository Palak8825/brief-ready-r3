"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
import { Check, CircleDashed, CircleHelp, Clock, Info, MessageCircle, PencilLine, Plus, Send, X, type LucideIcon } from "lucide-react";
import type { AgreementStage } from "@/lib/confirmation";
import { PRECOMPUTED_LABEL, PRECOMPUTED_NOTE } from "@/lib/precomputed-label";

export { btnMuted, btnPrimary, btnQuiet, btnSecondary, card, monoLabel, pageTitle } from "@/components/ui-classes";
import { btnQuiet, btnSecondary } from "@/components/ui-classes";

/** The mark beside the wordmark: the same drawing as the browser tab's icon (app/icon.svg). */
const LOGO_B = "M42 39h42c20 0 30 10 30 25 0 11-6 18-15 21 12 2 19 11 19 23 0 19-13 29-34 29H42zM62 54v25h17c9 0 15-4 15-13 0-8-5-12-14-12zM62 94v27h20c10 0 15-5 15-14 0-8-5-13-15-13z";
function LogoMark({ dark }: { dark: boolean }) {
  return (
    <svg aria-hidden data-logo viewBox="0 0 180 180" className="size-[1.35em] shrink-0">
      <rect width="180" height="180" rx="40" className={dark ? "fill-paper" : "fill-ink"} />
      <path fillRule="evenodd" d={LOGO_B} className={dark ? "fill-ink" : "fill-white"} />
      <circle cx="146" cy="124" r="15" fill={dark ? "#b91c1c" : "#f04438"} />
    </svg>
  );
}

export function Wordmark({ size = "lg", dark = false }: { size?: "lg" | "md"; dark?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-2 font-semibold tracking-[-0.02em] whitespace-nowrap ${size === "lg" ? "text-[19px]" : "text-[17px]"} ${
        dark ? "text-paper" : "text-ink"
      }`}
    >
      <LogoMark dark={dark} />
      <span>
        BriefReady<span className="text-brand">.</span>
      </span>
    </span>
  );
}

export type Tone = "confirmed" | "unclear" | "missing" | "out" | "dormant" | "added";

const TONES: Record<Tone, string> = {
  confirmed: "bg-ok-bg text-ok-fg border-transparent",
  unclear: "bg-unclear-bg text-unclear-fg border-transparent",
  missing: "bg-missing-bg text-missing-fg border-transparent",
  out: "bg-out-bg text-out-fg border-transparent",
  dormant: "bg-missing-bg text-muted border-transparent",
  added: "bg-added-bg text-added-fg border-dashed border-added-line",
};

/** Where a brief stands with the client: the header's chip and the Brief tab. */
/** Where the sign-off stands, as a picture. */
export const STAGE_ICONS: Record<AgreementStage, LucideIcon> = { Draft: PencilLine, "Sent to client": Send, "Client replied": MessageCircle, "Partially agreed": CircleDashed, Agreed: Check };
export const STAGE_TONE: Record<AgreementStage, Tone> = {
  Draft: "missing",
  "Sent to client": "unclear",
  "Client replied": "unclear",
  "Partially agreed": "unclear",
  Agreed: "confirmed",
};

const DOTS: Record<Tone, string> = {
  confirmed: "bg-ok-dot",
  unclear: "bg-unclear-dot",
  missing: "bg-missing",
  out: "bg-out-dot",
  dormant: "bg-line-strong",
  added: "bg-added-fg",
};

/** The small status dot that starts a row. Decorative: the row says its status in words too. */
export function Dot({ tone }: { tone: Tone }) {
  return <span aria-hidden className={`size-2 shrink-0 rounded-full ${DOTS[tone]}`} />;
}

/** The status in a shape as well as a colour. */
const TONE_ICONS: Record<Tone, LucideIcon> = { confirmed: Check, unclear: CircleHelp, missing: CircleDashed, out: X, dormant: Clock, added: Plus };

/** `icon`: another picture where the colour's own would mislead, or false for a label that isn't a status. `wrap`: a long text (the agreement state) may break on a phone instead of running off the screen. */
export function Pill({ tone, wrap = false, icon, children }: { tone: Tone; wrap?: boolean; icon?: false | LucideIcon; children: ReactNode }) {
  const Icon = icon ?? TONE_ICONS[tone];
  return (
    <span className={`inline-flex items-center gap-1 border px-2.5 py-px text-[13px] font-medium ${wrap ? "rounded-xl" : "rounded-full whitespace-nowrap"} ${TONES[tone]}`}>
      {Icon && <Icon aria-hidden className="size-3.5 shrink-0" strokeWidth={2.25} />}
      {wrap ? <span>{children}</span> : children}
    </span>
  );
}

/** "YOUR EDIT": marks text the user changed. */
export function EditTag() {
  return (
    <span className="rounded-full border border-dashed border-added-line bg-added-bg px-2 py-px text-[11px] font-semibold tracking-wide text-added-fg">
      YOUR EDIT
    </span>
  );
}

/** A small (i) button; its text shows on click, hover or focus. */
export function InfoTip({
  label,
  align = "right",
  children,
}: {
  label: string;
  /** Which edge the tooltip lines up with: "left" for a button near the left of the screen. */
  align?: "left" | "right";
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <span className="relative inline-flex" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        className="inline-flex size-11 items-center justify-center rounded-full text-muted hover:text-ink pointer-fine:size-7"
        onClick={() => setOpen((o) => !o)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
        }}
      >
        <Info aria-hidden className="size-4" />
      </button>
      {open && (
        <span
          role="tooltip"
          id={id}
          className={`absolute top-full ${align === "left" ? "left-0" : "right-0"} z-20 mt-1 w-64 max-w-[calc(100vw-2rem)] rounded-lg bg-ink px-3 py-2 text-sm font-normal text-paper shadow-lg`}
        >
          {children}
        </span>
      )}
    </span>
  );
}

/** Nothing here yet: an icon, one line, and the one thing to do. */
export function EmptyState({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: ReactNode }) {
  return (
    <div data-empty className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-line-strong px-5 py-10 text-center">
      <span aria-hidden className="inline-flex size-11 items-center justify-center rounded-full bg-selected text-muted">
        <Icon className="size-5" />
      </span>
      <p className="max-w-md text-[15px] text-body">{title}</p>
      {children}
    </div>
  );
}

/** Text with an Edit button; Enter saves, Escape cancels. */
/** "Example (precomputed)": on every built-in demo, so a saved result is never taken for a live one. */
export function PrecomputedNote({ className = "" }: { className?: string }) {
  return (
    <p data-precomputed className={`flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-muted print:hidden ${className}`}>
      <Pill tone="missing" icon={false}>{PRECOMPUTED_LABEL}</Pill>
      {PRECOMPUTED_NOTE}
    </p>
  );
}

export function EditableText({
  value,
  label,
  onSave,
  className = "",
  as: Tag = "span",
  actions,
  editValue,
}: {
  value: string;
  label: string;
  onSave: (text: string) => void;
  className?: string;
  /** The element the value is shown in, e.g. h1 for the brief's title. */
  as?: "span" | "h1";
  /** More row actions shown inline after Edit, as "Edit · Remove". */
  actions?: ReactNode;
  /** What the edit box starts with, when it differs from what is shown (empty for "—"). */
  editValue?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  if (draft === null) {
    return (
      <span className="inline-flex flex-wrap items-baseline gap-x-1">
        <Tag className={className}>{value}</Tag>
        <span className="inline-flex flex-wrap items-center" data-row-actions>
          <button type="button" className={btnQuiet} aria-label={`Edit: ${value}`} onClick={() => setDraft(editValue ?? value)}>
            Edit
          </button>
          {actions && (
            <>
              <span aria-hidden className="text-sm text-muted">
                ·
              </span>
              {actions}
            </>
          )}
        </span>
      </span>
    );
  }

  function save(e: FormEvent) {
    e.preventDefault();
    const text = draft?.trim();
    if (text) onSave(text);
    setDraft(null);
  }

  return (
    <form className="flex w-full flex-wrap items-center gap-2" onSubmit={save}>
      <input
        aria-label={label}
        autoFocus
        className="min-h-11 min-w-0 flex-1 basis-56 rounded-lg border border-line-strong bg-field px-3 text-base"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setDraft(null);
        }}
      />
      <button type="submit" className={`${btnSecondary} min-h-11 px-3 text-sm`}>
        Save
      </button>
      <button type="button" className={`${btnQuiet}`} onClick={() => setDraft(null)}>
        Cancel
      </button>
    </form>
  );
}

/** A one-line input with a submit button. */
export function AddForm({
  label,
  button,
  placeholder,
  onAdd,
  autoFocus = false,
}: {
  label: string;
  button: string;
  placeholder?: string;
  onAdd: (text: string) => void;
  autoFocus?: boolean;
}) {
  const [text, setText] = useState("");
  return (
    <form
      className="flex flex-wrap gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim()) return;
        onAdd(text.trim());
        setText("");
      }}
    >
      <input
        aria-label={label}
        autoFocus={autoFocus}
        className="min-h-11 min-w-0 flex-1 basis-48 rounded-lg border border-line-strong bg-field px-3 text-base placeholder:text-missing"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder ?? label}
      />
      <button type="submit" className={`${btnSecondary} min-h-11 px-4`} disabled={!text.trim()}>
        {button}
      </button>
    </form>
  );
}
