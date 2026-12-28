import { AlignLeft, CalendarDays, CreditCard, FileText, Image, IndianRupee, LayoutGrid, MessageCircle, Mic, ShieldCheck, type Icon } from "@/components/icons";
import { InfoTip } from "@/components/ui";
import type { FactTile, Glance, SourceChip, TileState } from "@/lib/at-a-glance";
import type { DecisionKey } from "@/lib/brief-document";
import { CONTACTS_NOT_IN_MEDIA } from "@/lib/contact-mask";

const SOURCE: Record<SourceChip["kind"], { icon: Icon; name: string }> = {
  voice: { icon: Mic, name: "Voice note" },
  screenshot: { icon: Image, name: "Screenshot" },
  whatsapp: { icon: MessageCircle, name: "WhatsApp chat" },
  text: { icon: AlignLeft, name: "Typed or pasted text" },
};

const TILE_ICON: Partial<Record<DecisionKey, Icon>> = { launch_date: CalendarDays, budget: IndianRupee, payment: CreditCard, pages: LayoutGrid, core_screens: LayoutGrid };
const TILE: Record<TileState, { box: string; dot: string; name: string }> = {
  settled: { box: "border-line bg-white", dot: "bg-ok-dot", name: "Settled" },
  unclear: { box: "border-line bg-white", dot: "bg-unclear-dot", name: "Unclear" },
  later: { box: "border-line bg-white", dot: "bg-later-dot", name: "Later" },
  missing: { box: "border-dashed border-line-strong", dot: "", name: "Missing" },
};
const chip = "inline-flex min-h-6 items-center gap-1 rounded-full border border-line bg-white px-2 text-[13px] font-medium text-body";

function Tile({ tile }: { tile: FactTile }) {
  const Glyph = TILE_ICON[tile.key] ?? FileText;
  const { box, dot, name } = TILE[tile.state];
  return (
    <li data-tile={tile.key} data-tile-state={tile.state} className={`flex min-w-0 flex-col rounded-[10px] border px-2.5 py-0.5 sm:py-1 ${box}`}>
      <span className="flex items-center gap-1.5 text-xs leading-4 text-muted">
        <Glyph aria-hidden className="size-3.5 shrink-0" />
        <span className="truncate">{tile.name}</span>
        {dot && <span aria-hidden className={`ml-auto size-2 shrink-0 rounded-full ${dot}`} />}
        <span className="sr-only">{name}</span>
      </span>
      <span className={`truncate text-sm leading-5 font-semibold ${tile.value ? "text-ink" : "text-muted"}`} title={tile.value ?? undefined}>
        {tile.value ?? <span aria-hidden>?</span>}
      </span>
      {tile.words && (
        <span className="truncate text-xs leading-4 text-muted" title={tile.words}>
          {tile.quoted ? `“${tile.words}”` : tile.words}
        </span>
      )}
    </li>
  );
}

/** At a glance: where the words came from, the facts a price needs, and how much is settled. */
export function AtAGlance({ sources, hidden, tiles, bar }: Glance) {
  const part = (n: number) => ({ width: `${(100 * n) / Math.max(1, bar.total)}%` });
  return (
    <section data-glance aria-label="At a glance" className="flex flex-col gap-1.5">
      <ul aria-label="Where the words came from" className="flex flex-wrap items-center gap-1.5">
        {sources.map(({ kind, label }) => {
          const { icon: Glyph, name } = SOURCE[kind];
          return (
            <li key={label} title={kind === "text" ? name : `${name} ${label}`} className={chip}>
              <Glyph aria-hidden className="size-3.5" />
              {kind !== "text" && <span className="sr-only">{name} </span>}
              {label}
            </li>
          );
        })}
        {hidden && (
          <li data-hidden-contacts className="inline-flex items-center">
            <span className={chip} title={`Hidden before analysis: ${hidden.what}`}>
              <ShieldCheck aria-hidden className="size-3.5" />
              {hidden.count} {hidden.count === 1 ? "contact" : "contacts"} hidden
            </span>
            <span className="-my-2.5 pointer-fine:-my-0.5">
              <InfoTip label="What is hidden">
                Hidden before analysis: {hidden.what}. {CONTACTS_NOT_IN_MEDIA}
              </InfoTip>
            </span>
          </li>
        )}
      </ul>
      <ul aria-label="The facts a price needs" className={`grid grid-cols-2 gap-1.5 ${tiles.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-4"}`}>
        {tiles.map((t) => (
          <Tile key={t.key} tile={t} />
        ))}
      </ul>
      <div className="flex items-center gap-3">
        <span aria-hidden className="flex h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-line">
          <span className="bg-ok-dot" style={part(bar.settled)} />
          <span className="bg-later-dot" style={part(bar.later)} />
          <span className="bg-unclear-dot" style={part(bar.unclear)} />
        </span>
        <p data-glance-line className="text-[13px] leading-4 whitespace-nowrap text-body">
          {bar.line}
        </p>
      </div>
    </section>
  );
}
