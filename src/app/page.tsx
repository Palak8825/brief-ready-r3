import { Suspense } from "react";
import FreshBriefApp from "@/components/FreshBriefApp";
import { LandingShell } from "@/components/LandingTop";

export default function Home() {
  return (
    <main className="flex w-full flex-1 flex-col">
      <Suspense fallback={<LandingShell />}>
        <FreshBriefApp />
      </Suspense>
    </main>
  );
}
