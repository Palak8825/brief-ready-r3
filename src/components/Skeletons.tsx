import { Wordmark } from "@/components/Wordmark";
import { card } from "@/components/ui-classes";

/** Grey blocks in the shape of what is coming, instead of the word "Loading". The words are for screen readers. */
const bar = "rounded-full bg-line-strong/60";
const pulse = "motion-safe:animate-pulse";

function Bars({ widths }: { widths: string[] }) {
  return widths.map((w, i) => <span key={i} className={`h-3 ${bar} ${w}`} />);
}

function Block({ widths, className = "" }: { widths: string[]; className?: string }) {
  return (
    <div className={`${card} flex flex-col gap-4 p-5 ${className}`}>
      <Bars widths={widths} />
    </div>
  );
}

/** A brief about to open: the top bar, the stages, and Review's cards. */
export function BriefSkeleton() {
  return (
    <div role="status" data-skeleton="brief" className="flex w-full flex-1 flex-col">
      <span className="sr-only">Opening the brief</span>
      <div aria-hidden>
        <div className="flex h-14 items-center gap-4 border-b border-line bg-white px-6">
          <Wordmark size="md" />
          <Bars widths={["w-40"]} />
        </div>
        <div className={`mx-auto flex w-full max-w-[1440px] items-start gap-5 px-6 pt-3 ${pulse}`}>
          <Block widths={["w-28", "w-20", "w-32", "w-24"]} className="hidden w-64 shrink-0 lg:flex" />
          <div className="flex min-w-0 flex-1 flex-col gap-4">
            <Block widths={["w-2/5", "w-3/5"]} />
            <Block widths={["w-1/5", "w-full", "w-11/12", "w-2/3"]} />
            <Block widths={["w-1/4", "w-3/4", "w-2/3", "w-3/4", "w-1/2"]} />
          </div>
          <Block widths={["w-1/3", "w-2/3", "w-full"]} className="hidden w-[340px] shrink-0 xl:flex" />
        </div>
      </div>
    </div>
  );
}

/** The client's page: a title and the points to check. */
export function ConfirmSkeleton() {
  return (
    <div role="status" data-skeleton="confirm" className="mx-auto flex w-full max-w-[1120px] flex-col px-5 pt-20">
      <span className="sr-only">Opening the brief</span>
      <div aria-hidden className={`flex flex-col gap-4 ${pulse}`}>
        <span className={`h-8 w-64 ${bar}`} />
        <span className={`h-3 w-80 max-w-full ${bar}`} />
        {[0, 1, 2].map((i) => (
          <Block key={i} widths={["w-1/3", "w-3/4", "w-1/2"]} />
        ))}
      </div>
    </div>
  );
}

/** My briefs: a few cards. */
export function ListSkeleton() {
  return (
    <div role="status" data-skeleton="list" className="mt-8 min-h-[320px]">
      <span className="sr-only">Opening your briefs</span>
      <div aria-hidden className={`flex flex-col gap-4 ${pulse}`}>
        {[0, 1].map((i) => (
          <Block key={i} widths={["w-1/3", "w-1/2", "w-1/4"]} />
        ))}
      </div>
    </div>
  );
}
