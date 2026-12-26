import { createDocumentClient } from "@acme/better-editor/collaboration";
import { expect, test } from "vitest";
import { journlDocument } from "./definition";

test("nobody changes what a note can hold without noticing", () => {
  const { version } = createDocumentClient({
    definition: journlDocument,
    url: "/",
  });
  expect(
    version,
    "The definition of Journl changed, so open tabs will have to reload. Raise the number if stored notes can look different: WIRE_FORMAT in packages/better-editor/src/collaboration/wire.ts. A changed `refine` needs that too, because this version doesn't show it. Then write the new version here.",
  ).toBe("8.xsmh0q");
});
