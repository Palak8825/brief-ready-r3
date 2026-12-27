import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { Wordmark } from "@/components/ui";

it("the mark beside the name is the browser tab's icon", () => {
  const drawing = readFileSync("src/app/icon.svg", "utf8").match(/ d="([^"]+)"/)![1];
  expect(renderToStaticMarkup(createElement(Wordmark))).toContain(drawing);
});
