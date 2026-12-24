import { expect, test } from "vitest";
import { exploreUpdatedLabel } from "./explore-note-list";

test("a note without a valid date has no label", () => {
  expect(exploreUpdatedLabel("invalid")).toBeUndefined();
  expect(exploreUpdatedLabel(undefined)).toBeUndefined();
});
