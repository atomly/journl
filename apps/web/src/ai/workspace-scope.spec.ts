import { expect, test } from "vitest";
import { editorContext, resolveWorkspaceScope } from "./workspace-scope";

const personal = { id: "p", name: "Personal" };
const work = { id: "w", name: "Work" };
const owned = [personal, work];

test("all, selected, and empty source sets remain independent of the open workspace", () => {
  expect(
    resolveWorkspaceScope(owned, { activeId: "w", readFrom: "all" })?.sources,
  ).toEqual(owned);
  expect(
    resolveWorkspaceScope(owned, { activeId: "p", readFrom: ["w"] })?.sources,
  ).toEqual([work]);
  expect(
    resolveWorkspaceScope(owned, { activeId: "p", readFrom: [] })?.sources,
  ).toEqual([]);
});

test("a deleted or foreign source fails closed, including when mixed with valid IDs", () => {
  expect(
    resolveWorkspaceScope(owned, { activeId: "foreign", readFrom: "all" }),
  ).toBeUndefined();
  expect(
    resolveWorkspaceScope(owned, { activeId: "w", readFrom: ["w", "deleted"] }),
  ).toBeUndefined();
});

test("excluding the active workspace strips the preview, title, route and selection", () => {
  expect(
    editorContext(
      {
        activeEditors: ["page:private"],
        currentDate: "2026-12-19",
        currentEditor: {
          empty: false,
          id: "page:private",
          textPreview: "private",
          truncated: false,
        },
        highlightedText: ["private"],
        reasoning: "instant",
        view: { id: "private", name: "page", title: "private" },
      },
      false,
    ),
  ).toEqual({
    activeEditors: [],
    currentDate: "2026-12-19",
    highlightedText: [],
    reasoning: "instant",
    view: { name: "other" },
  });
});
