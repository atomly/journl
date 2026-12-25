// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AppProgressBar } from "./app-progress-bar";

let pathname = "";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

let root: Root;
let container: HTMLDivElement;

async function open(path: string) {
  pathname = path;
  await act(() => root.render(<AppProgressBar />));
}
const bar = () => container.querySelector('[role="progressbar"]');
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  container = document.createElement("div");
  root = createRoot(container);
});
afterEach(async () => {
  await act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test.each([
  ["/w/a/journal", "/w/a/pages/one"],
  ["/w/a/pages/one", "/w/a/pages/two"],
  ["/w/a/pages", "/w/a/folders/one"],
  ["/w/a/pages", "/w/a/journal/2026-12-24"],
  ["/account/settings", "/w/a/pages/one"],
  ["/w/a/journal", "/account/settings"],
  ["/account/settings", "/subscription"],
])("shows progress from %s to %s", async (from, to) => {
  await open(from);
  await open(to);
  await wait(300);
  expect(bar()).not.toBeNull();
  await wait(2000);
  expect(bar()).toBeNull();
});

test.each([
  ["/w/a/journal", "/w/b/journal"],
  ["/w/a/journal/2026-12-24", "/w/b/journal/2026-12-24"],
  ["/w/a/pages/one", "/w/b/pages"],
  ["/w/a/journal", "/w/a/journal/2026-12-24"],
  ["/w/a/journal", "/w/a/pages"],
  ["/w/a/pages/one", "/w/a/explore"],
  ["/w/a/explore", "/w/a/explore/notes/one"],
])("shows none from %s to %s", async (from, to) => {
  await open(from);
  await open(to);
  await wait(300);
  expect(bar()).toBeNull();
});

test("stops when a workspace is chosen while a page opens", async () => {
  await open("/w/a/journal");
  await open("/w/a/pages/one");
  await wait(300);
  expect(bar()).not.toBeNull();
  await open("/w/b/pages");
  expect(bar()).toBeNull();
  await wait(2000);
  expect(bar()).toBeNull();
});
