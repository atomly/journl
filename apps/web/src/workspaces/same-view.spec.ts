import { expect, test } from "vitest";
import { lastUsedWorkspace } from "./last-used-workspace";
import { sameView } from "./same-view";

const show = (address: string) => {
  const { pathname, searchParams } = new URL(address, "https://journl.example");
  return sameView({ pathname, search: searchParams }, "work");
};

test.each([
  ["/w/home/journal", "/w/work/journal"],
  ["/w/home/journal/2026-12-24", "/w/work/journal/2026-12-24"],
  ["/w/home/pages", "/w/work/pages"],
  ["/w/home/pages?tab=folders", "/w/work/pages?tab=folders"],
  ["/w/home/pages/1?tab=folders", "/w/work/pages"],
  ["/w/home/folders/1", "/w/work/pages"],
  ["/w/home/explore/notes/1?blockId=2", "/w/work/explore"],
  ["/account/settings", "/w/work/journal"],
])("%s becomes %s", (from, to) => {
  expect(show(from)).toBe(to);
});

test("the workspace that was opened last is the one to return to", () => {
  const at = (day: number) => ({ day, lastUsedAt: new Date(2026, 0, day) });
  expect(lastUsedWorkspace([at(2), at(9), at(4)]).day).toBe(9);
});
