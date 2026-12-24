import { expect, test } from "vitest";
import {
  firstMoveRow,
  listMoveRows,
  type MoveGroup,
} from "./move-destinations";

const folder = (node_id: string, parent_node_id: string | null = null) => ({
  name: node_id,
  node_id,
  parent_node_id,
});
const garden: MoveGroup = {
  folders: [
    folder("Tools"),
    folder("Beds"),
    folder("Spring", "Beds"),
    folder("Autumn", "Beds"),
  ],
  here: "Beds",
  workspace: { icon: "Sprout", id: "garden", name: "Garden" },
};
const work: MoveGroup = {
  folders: [folder("Plans"), folder("Spring launch", "Plans")],
  workspace: { icon: "Star", id: "work", name: "Work" },
};
const list = (input: Partial<Parameters<typeof listMoveRows>[0]> = {}) =>
  listMoveRows({
    expanded: new Set(["garden"]),
    groups: [garden, work],
    query: "",
    ...input,
  });
const outline = (rows: ReturnType<typeof list>) =>
  rows.map((row) => "  ".repeat(row.depth) + row.label);

test("shows the folders of expanded workspaces, nested and by name", () => {
  expect(outline(list())).toEqual([
    "Garden",
    "  Beds",
    "    Autumn",
    "    Spring",
    "  Tools",
    "Work",
  ]);
  expect(list().map((row) => row.expanded)).toEqual([
    true,
    ...Array(4).fill(undefined),
    false,
  ]);
});

test("the current place can't be chosen", () => {
  expect(list().filter((row) => row.here)).toMatchObject([
    { disabled: true, folderId: "Beds" },
  ]);
  const top = list({ groups: [{ ...garden, here: null }, work] });
  expect(top.filter((row) => row.disabled)).toMatchObject([
    { here: true, label: "Garden" },
  ]);
});

test("a folder can't move into itself or anything in it", () => {
  expect(outline(list({ movingId: "Beds" }))).toEqual([
    "Garden",
    "  Tools",
    "Work",
  ]);
});

test("search finds folders in every workspace, with their path", () => {
  expect(outline(list({ query: " SPRING " }))).toEqual([
    "Garden",
    "  Beds / Spring",
    "Work",
    "  Plans / Spring launch",
  ]);
  expect(outline(list({ query: "plans spring" }))).toEqual([
    "Work",
    "  Plans / Spring launch",
  ]);
  expect(outline(list({ query: "work" }))).toEqual(["Work"]);
  expect(list({ query: "nothing" })).toEqual([]);
});

test("starts on what was searched for, and never on a disabled row", () => {
  const first = (query: string) => firstMoveRow(list({ query }), query)?.label;
  expect(first("")).toBe("Garden");
  expect(first("spring")).toBe("Beds / Spring");
  expect(first("work")).toBe("Work");
  const taken = [
    { here: null, workspace: garden.workspace },
    { unavailable: "Already has an entry", workspace: work.workspace },
  ];
  expect(firstMoveRow(list({ groups: taken }), "")).toBeUndefined();
});

test("broken parents don't repeat or hang", () => {
  const folders = [folder("A", "B"), folder("B", "A"), folder("C")];
  expect(outline(list({ groups: [{ ...garden, folders }] }))).toEqual([
    "Garden",
    "  C",
  ]);
});
