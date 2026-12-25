import { expect, test } from "vitest";
import { findTreeDrop, type TreeRow } from "./tree-drop";

/** Rows of 30 px: `name`, `name/` for a closed folder, `name/+` for an open one. */
function tree(...names: string[]) {
  const parents: (string | null)[] = [null];
  return names.map((indented, index): TreeRow => {
    const depth = (indented.length - indented.trimStart().length) / 2;
    const [name = "", folder] = indented.trim().split("/");
    parents[depth + 1] = name;
    return {
      bottom: index * 30 + 30,
      edgeId: `${name}-edge`,
      held: false,
      label: name,
      left: 8 + depth * 12,
      nodeId: name,
      open: folder === undefined ? undefined : folder === "+",
      parentNodeId: parents[depth] ?? null,
      top: index * 30,
    };
  });
}

const rows = tree(
  "work/+",
  "  brief",
  "  drafts/+",
  "    copy",
  "notes",
  "archive/",
  "budget",
);

function drop(y: number, held: string[] = [], from = rows) {
  const found = findTreeDrop({
    empty: { left: 8, top: 2 },
    indent: 12,
    parentNodeId: null,
    rows: from.map((row) => ({ ...row, held: held.includes(row.nodeId) })),
    y,
  });
  if (!found) return;
  const { anchor_edge_id, parent_node_id, position } = found.destination;
  return {
    at: [position, anchor_edge_id].filter(Boolean).join(" "),
    in: parent_node_id,
    line: [found.line.left, found.line.top],
  };
}

test.each([
  ["above a page", 122, { at: "before notes-edge", in: null, line: [8, 120] }],
  ["below a page", 148, { at: "after notes-edge", in: null, line: [8, 150] }],
  ["above a folder", 3, { at: "before work-edge", in: null, line: [8, 0] }],
  ["in an open folder", 28, { at: "", in: "work", line: [20, 30] }],
  ["in a closed folder", 165, { at: "", in: "archive", line: [20, 180] }],
  [
    "below a closed folder",
    178,
    { at: "after archive-edge", in: null, line: [8, 180] },
  ],
  [
    "at the end of a nested folder",
    118,
    { at: "after copy-edge", in: "drafts", line: [32, 120] },
  ],
  ["below everything", 400, { at: "after", in: null, line: [8, 210] }],
])("points %s", (_, y, expected) => {
  expect(drop(y)).toEqual(expected);
});

test("the line is never further from the pointer than a row is high", () => {
  for (let y = 0; y < 210; y++) {
    const top = drop(y)?.line[1] ?? Number.NaN;
    expect(Math.abs(top - y)).toBeLessThanOrEqual(30);
  }
});

test.each([
  ["itself", 135, ["notes"]],
  ["the end of the row above", 118, ["copy"]],
  ["the top of the row below", 152, ["notes"]],
  ["the start of the folder that has it first", 20, ["brief"]],
  ["below everything, for the last one", 400, ["budget"]],
  ["a row inside of a dragged folder", 45, ["work", "brief", "drafts", "copy"]],
])("points nowhere on %s", (_, y, held) => {
  expect(drop(y, held)).toBeUndefined();
});

test("an empty tree takes something at the top", () => {
  expect(drop(50, [], [])).toEqual({ at: "", in: null, line: [8, 2] });
});
