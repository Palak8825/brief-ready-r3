import { CalendarDays, CheckCheck, CircleUser, ClipboardCheck, CreditCard, FileText, Globe, Image, Inbox, IndianRupee, LayoutGrid, Truck, type Icon } from "@/components/icons";
import type { DecisionKey } from "@/lib/brief-document";

/** One icon for each decision, wherever it is shown. Decoration only: the name is always beside it. */
const ICONS: Partial<Record<DecisionKey, Icon>> = {
  pages: LayoutGrid,
  core_screens: LayoutGrid,
  launch_date: CalendarDays,
  budget: IndianRupee,
  payment: CreditCard,
  delivery_area: Truck,
  fulfilment: Truck,
  domain_hosting: Globe,
  content_owner: CircleUser,
  visual_style: Image,
  order_handling: Inbox,
  done_criteria: ClipboardCheck,
  approval: CheckCheck,
};

export function DecisionIcon({ decision, className = "size-4" }: { decision: DecisionKey; className?: string }) {
  const Glyph = ICONS[decision] ?? FileText;
  return <Glyph aria-hidden className={`shrink-0 text-muted ${className}`} />;
}
