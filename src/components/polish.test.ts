import { readFileSync } from "node:fs";
import { FileText } from "@/components/icons";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LandingShell } from "@/components/LandingTop";
import { BriefSkeleton, ConfirmSkeleton, ListSkeleton } from "@/components/Skeletons";
import { EmptyState, Pill } from "@/components/ui";

describe("loading, empty and status", () => {
  it.each([["brief", BriefSkeleton], ["client page", ConfirmSkeleton], ["list", ListSkeleton]])("%s: a shape on screen, the words for screen readers only", (_, Part) => {
    const html = renderToStaticMarkup(createElement(Part));
    expect(html).toMatch(/role="status"/);
    expect(html).toMatch(/<span class="sr-only">Opening/);
    // Still for people who asked for less motion.
    expect(html).toContain("motion-safe:animate-pulse");
  });

  it("the landing page is in the HTML from the server, with no “Loading”", () => {
    const html = renderToStaticMarkup(createElement(LandingShell));
    expect(html).toContain("The brief your client agreed to,");
    expect(html).not.toMatch(/Loading/);
    expect(html).toMatch(/id="brief-shell"[^>]*display:none/);
  });

  it("a status shows an icon as well as a colour, hidden from screen readers; a plain label has none", () => {
    const pill = (icon?: false) => renderToStaticMarkup(createElement(Pill, { tone: "confirmed", icon } as Parameters<typeof Pill>[0], "Settled"));
    expect(pill()).toMatch(/<svg[^>]*aria-hidden/);
    expect(pill(false)).not.toContain("<svg");
  });

  it("an empty state has an icon, a line and its action", () => {
    expect(renderToStaticMarkup(createElement(EmptyState, { icon: FileText, title: "Nothing here" }, "Go"))).toMatch(/<svg.*Nothing here.*Go/);
  });

  it("the fade is off for people who asked for less motion", () => {
    expect(readFileSync("src/app/globals.css", "utf8")).toMatch(/prefers-reduced-motion: no-preference\) \{\s*\.fade-in \{\s*animation: fade-in 150ms/);
  });
});
