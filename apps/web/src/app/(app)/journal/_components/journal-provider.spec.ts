import { expect, test, vi } from "vitest";
import { journalDay } from "./journal-provider";

vi.mock("~/env", () => ({ env: {} }));

test.each([
  ["/w/home/journal", "2026-12-31"],
  ["/w/home/journal/2020-02-29", "2020-02-29"],
  ["/w/home/journal/2020-02-31", undefined],
  ["/w/home/journal/yesterday", undefined],
  ["/w/home/pages", undefined],
])("the address %s stands for the day %s", (path, day) => {
  expect(journalDay(path, "2026-12-31")).toBe(day);
});
