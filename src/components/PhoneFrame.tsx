import type { ReactNode } from "react";

/** The client's page, as it is on a phone. Decoration around a real page: nothing in it is acted out. */
export function PhoneFrame({ children }: { children: ReactNode }) {
  return (
    <div data-phone-frame className="relative flex h-full flex-col rounded-[40px] bg-ink p-[9px] shadow-lg">
      <span aria-hidden className="absolute top-28 -right-[3px] h-14 w-[3px] rounded-r bg-ink" />
      <span aria-hidden className="absolute top-24 -left-[3px] h-9 w-[3px] rounded-l bg-ink" />
      <span aria-hidden className="absolute top-36 -left-[3px] h-9 w-[3px] rounded-l bg-ink" />
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[31px] bg-white">
        <div aria-hidden className="flex h-7 shrink-0 items-center justify-center bg-white">
          <span className="h-[18px] w-[86px] rounded-full bg-ink" />
        </div>
        <div className="min-h-0 flex-1">{children}</div>
        <div aria-hidden className="flex h-4 shrink-0 items-center justify-center bg-white">
          <span className="h-1 w-28 rounded-full bg-ink" />
        </div>
      </div>
    </div>
  );
}
