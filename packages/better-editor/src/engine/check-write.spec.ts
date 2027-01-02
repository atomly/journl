import { expect, test } from "vitest";
import * as Y from "yjs";
import {
  type DocumentBlock,
  type DocumentOperation,
  parseBlock,
  testDocument,
} from "../testing/contract";
import { tableCells } from "../testing/table";
import { checkWrite, markEdit, snapshotOf } from "./check-write";
import { mergeCollaborationUpdates, openReplica } from "./collaboration";

const line = (id: string, content: string) =>
  parseBlock({ content, id, type: "paragraph" });
const write = (id: string, content: string): DocumentOperation => ({
  data: { content, type: "paragraph" },
  id,
  type: "update",
});
const table = (...cells: string[]) => ({
  content: {
    rows: [{ cells: tableCells(...cells) }],
    type: "tableContent" as const,
  },
  type: "table" as const,
});
const fill = (...cells: string[]): DocumentOperation => ({
  data: table(...cells),
  id: "table",
  type: "update",
});
const moveAfter = (id: string, afterId: string | null): DocumentOperation => ({
  afterId,
  id,
  parentId: null,
  type: "move",
});
const toTop = (id: string) => moveAfter(id, null);
const remove = (id: string): DocumentOperation => ({ id, type: "remove" });
const add = (id: string, content: string, afterId: string | null) =>
  ({
    afterId,
    block: line(id, content),
    parentId: null,
    type: "insert",
  }) satisfies DocumentOperation;
const reference = {
  props: { label: "Ann", source: "ann" },
  type: "citation" as const,
};

const open = (state: Uint8Array) =>
  openReplica({ definition: testDocument, update: state });
const textOf = (state: Uint8Array) => {
  const copy = open(state);
  const show = (blocks: DocumentBlock[]): string =>
    JSON.stringify(blocks, (key, value) =>
      key === "props" ? undefined : value,
    );
  const text = show(copy.blocks());
  copy.destroy();
  return text;
};

function createNote() {
  const note = openReplica({
    blocks: [
      line("a", "one two"),
      line("b", "three"),
      line("c", "four"),
      parseBlock({ ...table("five", "six"), id: "table" }),
    ],
    definition: testDocument,
  });
  const state = note.snapshot();
  note.destroy();
  return state;
}

/** An edit that one tab makes, as it sends it. */
function edit(state: Uint8Array, operations: readonly DocumentOperation[]) {
  const copy = open(state);
  const update = copy.edit(operations);
  copy.destroy();
  if (!update) throw new Error("The operations changed nothing.");
  return markEdit(update);
}

const join = (...updates: Uint8Array[]) => mergeCollaborationUpdates(updates);

type Case = [string, DocumentOperation[], DocumentOperation[]];

const together: Case[] = [
  [
    "type in different paragraphs",
    [write("a", "one two!")],
    [write("b", "three!")],
  ],
  [
    "type in one paragraph",
    [write("a", "zero one two")],
    [write("a", "one two three")],
  ],
  ["move one block and type in another", [toTop("c")], [write("a", "one!")]],
  ["add blocks", [add("x", "new", "a")], [add("y", "other", "c")]],
  ["remove different blocks", [remove("a")], [remove("b")]],
  ["type in different cells", [fill("five!", "six")], [fill("five", "six!")]],
];

const apart: Case[] = [
  ["move a block and type in it", [toTop("c")], [write("c", "four!")]],
  ["move a block and delete in it", [toTop("c")], [write("c", "f")]],
  ["remove a block and type in it", [remove("c")], [write("c", "four!")]],
  ["delete some of the same letters", [write("a", "one")], [write("a", "o")]],
  [
    "split a line and type behind that place",
    [write("a", "one"), add("x", " two", "a")],
    [write("a", "one two three")],
  ],
  [
    "join a paragraph and type in it",
    [write("a", "one twothree"), remove("b")],
    [write("b", "three!")],
  ],
  [
    "put a reference into a text and type behind it",
    [
      {
        data: {
          content: [reference, { styles: {}, text: "three", type: "text" }],
          type: "paragraph",
        },
        id: "b",
        type: "update",
      },
    ],
    [write("b", "three!")],
  ],
  ["bring back the same block", [add("x", "one", "a")], [add("x", "two", "a")]],
  [
    "swap the columns of a table and type in it",
    [fill("six", "five")],
    [fill("five!", "six")],
  ],
  [
    "remove the table and type in it",
    [remove("table")],
    [fill("five!", "six")],
  ],
];

const bothOrders = ([name, first, second]: Case): Case[] => [
  [name, first, second],
  [`${name}, saved the other way round`, second, first],
];

test.each(together.flatMap(bothOrders))(
  "two people can %s",
  (_, first, second) => {
    const note = createNote();
    const known = snapshotOf(note);
    const [one, two] = [edit(note, first), edit(note, second)];
    expect(checkWrite(join(note, one), { known, update: two })).toBe("new");
  },
);

test.each(apart.flatMap(bothOrders))(
  "the second one is behind if two people %s",
  (_, first, second) => {
    const note = createNote();
    const known = snapshotOf(note);
    const [one, two] = [edit(note, first), edit(note, second)];
    expect(checkWrite(join(note, one), { known, update: two })).toBe("behind");
  },
);

test.each([...together, ...apart].map(([name, first]) => [name, first]))(
  "a write that arrives twice is saved once: %s",
  (_, operations) => {
    const note = createNote();
    const update = edit(note, operations);
    const saved = join(note, update);
    expect(checkWrite(saved, { known: snapshotOf(note), update })).toBe(
      "saved",
    );
    // Also after somebody else wrote something.
    const later = join(saved, edit(saved, [add("z", "later", null)]));
    expect(checkWrite(later, { known: snapshotOf(note), update })).toBe(
      "saved",
    );
  },
);

test.each([
  ["letters", write("a", "one")],
  ["block", remove("c")],
])("two people who delete the same %s are both done", (_, operation) => {
  const note = createNote();
  const [one, two] = [edit(note, [operation]), edit(note, [operation])];
  const known = snapshotOf(note);
  expect(checkWrite(join(note, one), { known, update: two })).toBe("saved");
});

test("an edit that repeats a saved part of itself is behind", () => {
  const note = createNote();
  const first = edit(note, [write("a", "one two!")]);
  const saved = join(note, first);
  const update = join(first, edit(saved, [write("b", "three!")]));
  expect(checkWrite(saved, { known: snapshotOf(note), update })).toBe("behind");
});

test("two tabs that restore the same deletion send the same write", () => {
  const note = createNote();
  const copy = open(note);
  const deletion = copy.edit([write("a", "one")]);
  copy.destroy();
  if (!deletion) throw new Error("Nothing was deleted.");
  const [one, two] = [markEdit(deletion), markEdit(deletion)];
  expect(one).not.toEqual(deletion);
  expect(two).toEqual(one);
  expect(textOf(join(note, one))).toBe(textOf(join(note, deletion)));
});

test("a tab that typed before is behind too if its block was moved", () => {
  const note = createNote();
  const tab = open(note);
  const first = tab.edit([write("a", "one two three")]);
  const second = tab.edit([write("a", "one two three four")]);
  tab.destroy();
  if (!first || !second) throw new Error("Nothing was typed.");
  // Yjs joins what one tab types in a row, here with what was deleted.
  const typed = join(note, first);
  const moved = join(typed, edit(typed, [moveAfter("a", "c")]));
  expect(checkWrite(moved, { known: snapshotOf(typed), update: second })).toBe(
    "behind",
  );
  expect(checkWrite(typed, { known: snapshotOf(typed), update: second })).toBe(
    "new",
  );
});

test("a mark keeps a note small, however often its tab deletes", () => {
  const marker = new Y.Doc();
  const deletions = Array.from({ length: 50 }, () => {
    const update = open(createNote()).edit([write("a", "one")]);
    return markEdit(update ?? new Uint8Array(), marker);
  });
  const { sv } = Y.decodeSnapshot(snapshotOf(join(...deletions)));
  expect([...sv]).toEqual([[marker.clientID, 50]]);
});

test("a damaged write is refused", () => {
  const note = createNote();
  const known = snapshotOf(note);
  const unsaved = join(note, edit(note, [add("x", "new", "a")]));
  const update = edit(unsaved, [write("x", "new!")]);
  expect(() => checkWrite(note, { known, update })).toThrow();
  expect(() =>
    checkWrite(note, { known, update: new Uint8Array([1, 2, 3]) }),
  ).toThrow();
});
