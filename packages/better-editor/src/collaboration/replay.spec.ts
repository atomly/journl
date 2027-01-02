import { describe, expect, test, vi } from "vitest";
import { markEdit } from "../engine/check-write";
import {
  changesOnlyText,
  createReplica,
  mergeCollaborationUpdates,
  seedCollaborationState,
} from "../engine/collaboration";
import {
  type DocumentOperation,
  parseBlock,
  testDocument,
} from "../testing/contract";
import { tableCells } from "../testing/table";
import * as merge from "./merge-write";
import { addIfClean, replayEdits } from "./replay";

const say = (id: string, content: string): DocumentOperation => ({
  data: { content, type: "paragraph" },
  id,
  type: "update",
});
const paragraph = (id: string, content = id) =>
  parseBlock({ content, id, type: "paragraph" });

const base = seedCollaborationState({
  blocks: [
    paragraph("a", "The first line"),
    paragraph("b", "The second line"),
    paragraph("empty", ""),
    parseBlock({
      content: {
        rows: [{ cells: tableCells("x", "y") }],
        type: "tableContent",
      },
      id: "t",
      type: "table",
    }),
  ],
  definition: testDocument,
});

/** Edit a copy of the base. */
function edit(...operations: DocumentOperation[]) {
  const copy = createReplica({ definition: testDocument, update: base });
  const updates = operations.flatMap(
    (operation) => copy.edit([operation]) ?? [],
  );
  return { state: copy.snapshot(), updates };
}
const blocksOf = (state: Uint8Array) =>
  createReplica({ definition: testDocument, update: state }).blocks();
const replay = (
  mine: ReturnType<typeof edit>,
  theirs: ReturnType<typeof edit>,
) =>
  replayEdits({
    definition: testDocument,
    from: base,
    onto: theirs.state,
    updates: mine.updates,
  });

const bold: DocumentOperation = {
  data: {
    content: [
      { styles: { bold: true }, text: "The second line", type: "text" },
    ],
    type: "paragraph",
  },
  id: "b",
  type: "update",
};

describe("when both sides only typed text", () => {
  test.each<[string, DocumentOperation[], DocumentOperation[]]>([
    ["in two blocks", [say("a", "The first big line")], [bold]],
    [
      "in one block",
      [say("a", "The first big line"), say("a", "The first big line!")],
      [say("a", "See: The first line")],
    ],
    ["in an empty block", [say("empty", "one")], [say("empty", "two")]],
    ["and emptied a block", [say("a", "")], [say("a", "The first line, now")]],
  ])("%s, the edits stay as they are", (_, mine, theirs) => {
    const [ours, other] = [edit(...mine), edit(...theirs)];
    const merged = merge.mergeWrite({
      ancestor: base,
      definition: testDocument,
      state: other.state,
      update: mergeCollaborationUpdates(ours.updates),
    });
    const rebuild = vi.spyOn(merge, "mergeWrite");
    const result = replay(ours, other);
    expect(rebuild).not.toHaveBeenCalled();
    rebuild.mockRestore();
    expect(result.updates).toEqual(ours.updates);
    expect(blocksOf(result.state)).toEqual(merged.after);
  });
});

test.each<[string, DocumentOperation, boolean]>([
  ["typing", say("a", "Typed"), true],
  ["styling", bold, true],
  [
    "a new block",
    {
      afterId: "a",
      block: paragraph("new"),
      parentId: null,
      type: "insert",
    },
    false,
  ],
  ["a removed block", { id: "a", type: "remove" }, false],
  ["a move", { afterId: "b", id: "a", parentId: null, type: "move" }, false],
  [
    "typing in a table",
    {
      data: {
        content: {
          rows: [{ cells: tableCells("x", "typed") }],
          type: "tableContent",
        },
        type: "table",
      },
      id: "t",
      type: "update",
    },
    false,
  ],
])("%s only changes text: %s", (_, operation, expected) => {
  expect(changesOnlyText(base, edit(operation).updates)).toBe(expected);
});

test("the mark of a deletion is not a change of blocks", () => {
  const marked = markEdit(edit(say("a", "")).updates[0] ?? new Uint8Array());
  expect(changesOnlyText(base, [marked])).toBe(true);
});

test("an update that depends on missing edits is not only text", () => {
  const { updates } = edit(say("a", "One"), say("a", "One two"));
  expect(changesOnlyText(base, updates.slice(1))).toBe(false);
});

describe("an edit from a closed tab", () => {
  const add = (mine: DocumentOperation, theirs: DocumentOperation) =>
    addIfClean({
      definition: testDocument,
      from: base,
      state: edit(theirs).state,
      update: mergeCollaborationUpdates(edit(mine).updates),
    });
  const move: DocumentOperation = {
    afterId: "b",
    id: "a",
    parentId: null,
    type: "move",
  };

  test("shows if others typed or moved other blocks", () => {
    for (const theirs of [say("a", "The first line!"), move]) {
      const added = add(say("b", "The second big line"), theirs);
      expect(added && JSON.stringify(blocksOf(added))).toContain(
        "The second big line",
      );
    }
  });

  test("waits for the server if others moved or removed its block", () => {
    const typed = say("a", "The first big line");
    expect(add(typed, move)).toBeUndefined();
    expect(add(typed, { id: "a", type: "remove" })).toBeUndefined();
  });

  test("waits for the server if it is damaged", () => {
    const [state, update] = [base, new Uint8Array([9, 9, 9])];
    const options = { definition: testDocument, from: base, state, update };
    expect(addIfClean(options)).toBeUndefined();
  });
});
