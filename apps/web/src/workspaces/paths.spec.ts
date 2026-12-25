import { expect, test } from "vitest";
import {
  linkPrefetch,
  switchWorkspacePath,
  withinWorkspace,
  workspaceIdFromPath,
  workspacePath,
} from "./paths";

test("adds the current workspace only to content links", () => {
  for (const path of [
    "/journal",
    "/journal/2026-01-15",
    "/pages/id#block=anchor",
    "/folders/id",
    "/pages?tab=folders",
    "/explore/notes/id?thread=topic",
  ]) {
    const url = workspacePath(path, "work_42");
    expect(url).toBe(`/w/work_42${path}`);
    expect(workspaceIdFromPath(url)).toBe("work_42");
    expect(withinWorkspace(url)).toBe(path);
    expect(workspacePath(url, "different")).toBe(url);
  }
  for (const path of [
    "/account/settings",
    "/subscription",
    "/journal-bad",
    "https://example.org/pages/other",
    "//external.example.org/journal",
    "#self",
  ]) {
    expect(workspacePath(path, "work")).toBe(path);
    expect(workspaceIdFromPath(path)).toBe("");
  }
});

test.each([
  ["/journal", "/journal"],
  ["/journal/2026-01-15#block=abc", "/journal/2026-01-15"],
  ["/pages?tab=folders&search=old", "/pages?tab=folders"],
  ["/pages/original", "/pages"],
  ["/folders/original", "/pages"],
  ["/explore", "/explore"],
  ["/explore/notes/id?thread=topic", "/explore"],
  ["/explore/clusters/id/sources?key=abc", "/explore"],
])("switching from %s forgets source-specific identities", (path, expected) => {
  expect(switchWorkspacePath(`/w/one${path}`, "two")).toBe(`/w/two${expected}`);
});

test("preloads whole pages only when they carry no content of their own", () => {
  for (const path of ["/pages", "/pages?tab=folders", "/explore"])
    expect(linkPrefetch(`/w/a${path}`)).toBe(true);
  for (const path of [
    "/journal",
    "/journal/2026-12-24",
    "/pages/one",
    "/explore?documentId=one",
    "/explore/notes/one",
  ])
    expect(linkPrefetch(`/w/a${path}`)).toBeUndefined();
});
