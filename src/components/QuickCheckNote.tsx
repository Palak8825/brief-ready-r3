import { btnPrimary } from "@/components/ui";
import { QUICK_CHECK_NOTICE } from "@/lib/quick-notice";

/** Over a brief made by rules alone: what it is, and the way to the full one. */
export function QuickCheckNote({ busy, error, onRetry }: { busy: boolean; error: string | null; onRetry: () => void }) {
  return (
    <div data-quick-check role="status" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-unclear-line bg-unclear-bg px-4 py-3 text-unclear-fg print:hidden">
      <div className="flex min-w-0 flex-[1_1_18rem] flex-col gap-0.5">
        <p className="text-[15px] font-semibold">{QUICK_CHECK_NOTICE}</p>
        <p className="text-sm">Found with keyword and date rules only, so nothing is Confirmed and some points may be missed. The quotes are your client’s exact words.</p>
        {error && (
          <p role="alert" className="text-sm font-medium">
            Still not available: {error}
          </p>
        )}
      </div>
      <button type="button" className={btnPrimary} disabled={busy} onClick={onRetry}>
        {busy ? "Running…" : "Run the full analysis"}
      </button>
    </div>
  );
}
