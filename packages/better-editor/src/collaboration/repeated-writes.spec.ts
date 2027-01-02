import { expect, test } from "vitest";
import { markEdit } from "../engine/check-write";
import { openReplica } from "../engine/collaboration";
import {
  type DocumentBlock,
  type DocumentOperation,
  parseBlock,
  testDocument,
} from "../testing/contract";
import { createMemoryDocuments } from "../testing/memory-documents";
import { tableCells } from "../testing/table";
import { createDocumentSnapshot } from "./document-snapshot";
import {
  DocumentError,
  type DocumentSnapshot,
  decodeBytes,
} from "./document-transport";
import { saveEdit } from "./save-edit";

const documentId = "note";

/** The same numbers in every run. */
function createRandom(seed: number) {
  let last = seed;
  const below = (limit: number) => {
    last = (last * 48271) % 2147483647;
    return last % limit;
  };
  function pick<Item>(items: readonly Item[]) {
    const item = items[below(items.length)];
    if (item === undefined) throw new Error("Nothing to pick from");
    return item;
  }
  return { below, pick };
}
type Random = ReturnType<typeof createRandom>;

function blocksOf({ state }: DocumentSnapshot) {
  const copy = openReplica({
    definition: testDocument,
    update: decodeBytes(state),
  });
  const blocks = copy.blocks();
  copy.destroy();
  return blocks;
}
const textOf = (content: unknown): string =>
  typeof content === "string"
    ? content
    : Array.isArray(content)
      ? content.map((part) => part.text ?? "").join("")
      : "";
const hasText = (blocks: readonly DocumentBlock[], text: string) =>
  blocks.some((block) =>
    (rowsOf(block)?.flat() ?? [textOf("content" in block ? block.content : "")])
      .join()
      .includes(text),
  );
const rowsOf = (block: DocumentBlock) =>
  block.type === "table" && block.content
    ? block.content.rows.map(({ cells }) =>
        cells.map((cell) => textOf(cell.content)),
      )
    : undefined;
const table = (rows: readonly (readonly string[])[]) => ({
  content: {
    rows: rows.map((cells) => ({ cells: tableCells(...cells) })),
    type: "tableContent" as const,
  },
  type: "table" as const,
});

const insertAt = <Item>(items: readonly Item[], index: number, item: Item) => [
  ...items.slice(0, index),
  item,
  ...items.slice(index),
];
const removeAt = <Item>(items: readonly Item[], index: number) =>
  items.filter((_, at) => at !== index);

/** Type in a cell, empty one, or add or remove a row or a column. */
function changeTable({ below, pick }: Random, rows: string[][], added: string) {
  const row = below(rows.length);
  const column = below(rows[0]?.length ?? 1);
  const inCell = (write: (cell: string) => string) =>
    rows.map((cells, y) =>
      cells.map((cell, x) => (y === row && x === column ? write(cell) : cell)),
    );
  switch (pick(["type", "empty", "add row", "add column", "remove"])) {
    case "type":
      return inCell((cell) => cell + added);
    case "empty":
      return inCell(() => "");
    case "add row":
      return insertAt(rows, row, rows[row]?.map(() => added) ?? []);
    case "add column":
      return rows.map((cells) => insertAt(cells, column, added));
    default:
      if (rows.length > 1) return removeAt(rows, row);
      return rows.map((cells) =>
        cells.length > 1 ? removeAt(cells, column) : cells,
      );
  }
}

function changeNote(
  random: Random,
  blocks: readonly DocumentBlock[],
  added: string,
): DocumentOperation {
  const { below, pick } = random;
  const block = pick(blocks);
  const { id } = block;
  const afterId = pick([
    null,
    ...blocks.map((other) => other.id).filter((other) => other !== id),
  ]);
  const kind = pick(["write", "write", "shorten", "move", "remove", "insert"]);
  if (kind === "move") return { afterId, id, parentId: null, type: "move" };
  if (kind === "remove") return { id, type: "remove" };
  if (kind === "insert")
    return {
      afterId,
      block: { content: added, id: `new ${added}`, type: "paragraph" },
      parentId: null,
      type: "insert",
    };
  const rows = rowsOf(block);
  if (rows)
    return {
      data: table(changeTable(random, rows, added)),
      id,
      type: "update",
    };
  const text = textOf("content" in block ? block.content : "");
  const content =
    kind === "shorten" ? text.slice(0, below(text.length + 1)) : text + added;
  return { data: { content, type: "paragraph" }, id, type: "update" };
}

test.each([1, 2, 3, 4, 5, 6, 7, 8])(
  "no write is saved twice, whatever others saved in between (seed %i)",
  async (seed) => {
    // Seeds next to each other start with almost the same numbers.
    const random = createRandom(seed * 7919);
    const seen = { late: 0, saved: 0, tables: 0 };
    let letter = 0x4e00;

    for (let round = 0; round < 5; round++) {
      const snapshot = createDocumentSnapshot({
        blocks: [
          ...["a", "b", "c"].map((id) =>
            parseBlock({ content: `text ${id}`, id, type: "paragraph" }),
          ),
          parseBlock({
            ...table([
              ["one", "two"],
              ["three", "four"],
            ]),
            id: "table",
          }),
        ],
        definition: testDocument,
        documentId,
      });
      const { documents } = createMemoryDocuments(
        { definition: testDocument },
        snapshot,
      );
      const versions: DocumentSnapshot[] = [snapshot];
      const send = (base: DocumentSnapshot, update: Uint8Array) =>
        saveEdit({
          commit: documents.commit,
          definition: testDocument,
          documentId,
          edit: { base: decodeBytes(base.state), update: markEdit(update) },
          saved: decodeBytes(base.state),
        });
      const saved: (() => ReturnType<typeof send>)[] = [];

      for (let turn = 0; turn < 6; turn++) {
        // Somebody who may not have heard of the last saves.
        const base = random.pick(versions);
        const isLate = base !== versions.at(-1);
        const copy = openReplica({
          definition: testDocument,
          update: decodeBytes(base.state),
        });
        const operation = changeNote(
          random,
          copy.blocks(),
          String.fromCharCode(letter++),
        );
        const added = String.fromCharCode(letter - 1);
        const update = copy.edit([operation]);
        const typed = copy.blocks();
        copy.destroy();
        if (!update) continue;
        try {
          await send(base, update);
        } catch (error) {
          // Two changes of one table can't always be merged.
          if (!(error instanceof DocumentError)) throw error;
          continue;
        }
        const latest = await documents.load(documentId);
        if (isLate) seen.late++;
        // A note always keeps one block to type in.
        else if (typed.length)
          expect(blocksOf(latest), `round ${round}`).toEqual(typed);
        // What somebody typed is there, whatever the others did.
        if (hasText(typed, added))
          expect(hasText(blocksOf(latest), added), `round ${round}`).toBe(true);
        if ("data" in operation && operation.data.type === "table")
          seen.tables++;
        seen.saved++;
        versions.push(latest);
        saved.push(() => send(base, update));

        // The answer got lost, here and for everything before.
        for (const again of saved) await again();
        expect(await documents.load(documentId), `round ${round}`).toEqual(
          latest,
        );
      }
    }
    // Yjs orders what people add in the same place by chance, so these differ a bit.
    expect(seen.saved).toBeGreaterThan(15);
    expect(seen.late).toBeGreaterThan(5);
    expect(seen.tables).toBeGreaterThan(0);
  },
);
