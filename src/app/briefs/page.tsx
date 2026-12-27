import type { Metadata } from "next";
import { Suspense } from "react";
import { BriefsShell } from "@/components/BriefsShell";
import MyBriefs from "@/components/MyBriefs";

export const metadata: Metadata = {
  title: "My briefs · BriefReady",
  description: "Your saved briefs, kept only in this browser.",
};

export default function BriefsPage() {
  return (
    <main className="flex w-full flex-1 flex-col">
      <Suspense fallback={<BriefsShell />}>
        <MyBriefs />
      </Suspense>
    </main>
  );
}
