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
