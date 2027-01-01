import { randomUUID } from "node:crypto";
import { decodeBytes } from "@acme/better-editor/collaboration/document-transport";
import { openReplica } from "@acme/better-editor/engine/collaboration";
import { eq } from "@acme/db";
import * as schema from "@acme/db/schema";
import { createWorkspace } from "@acme/db/workspaces";
import {
  type DocumentBlock,
  documentBlocks,
  documentRows,
} from "@acme/document";
import { journlDocument } from "@acme/document/definition";
import { emptyDocument } from "@acme/document/empty-document";
import { historicalFixtures, parityBlocks } from "@acme/document/fixtures";
import { beforeEach, expect, test } from "vitest";
import { createPostgresFixture } from "~/testing/postgres";
import { firstDifference, storeMissingValues } from "./store-missing-values";

const { client, db } = createPostgresFixture({
  BlockEdge: schema.BlockEdge,
  BlockNode: schema.BlockNode,
  Document: schema.Document,
  DocumentCollaboration: schema.DocumentCollaboration,
  user: schema.user,
});
const owned = { user_id: "owner", workspace_id: randomUUID() };

beforeEach(async () => {
  await client`truncate "user" cascade`;
  await db
    .insert(schema.user)
    .values({ email: "owner@example.invalid", id: "owner", name: "Owner" });
  await createWorkspace(db, {
    icon: "House",
    id: owned.workspace_id,
    name: "Personal",
    owner_id: owned.user_id,
  });
});

/** A note as it was stored before anybody opened it. */
async function addNote({
  edges = [],
  nodes = [],
}: {
  edges?: readonly { from_id: string; to_id: string }[];
  nodes?: readonly { id: string; parent_id: string | null; data: unknown }[];
}) {
  const document_id = randomUUID();
  await db.insert(schema.Document).values({ ...owned, id: document_id });
  // Two notes can't have the same block, and these come from one.
  const ids = new Map(nodes.map(({ id }) => [id, randomUUID()]));
  const idOf = (id: string) => ids.get(id) ?? id;
  if (nodes.length)
    await db.insert(schema.BlockNode).values(
      nodes.map(({ data, id, parent_id }) => ({
        ...owned,
        data,
        document_id,
        id: idOf(id),
        parent_id: parent_id && idOf(parent_id),
      })),
    );
  if (edges.length)
    await db.insert(schema.BlockEdge).values(
      edges.map(({ from_id, to_id }) => ({
        ...owned,
        document_id,
        from_id: idOf(from_id),
        to_id: idOf(to_id),
        type: "sibling" as const,
      })),
    );
  return document_id;
}
/** The blocks of a note, once from its rows and once from its value. */
async function readBlocks(documentId: string) {
  const nodes = await db
    .select()
    .from(schema.BlockNode)
    .where(eq(schema.BlockNode.document_id, documentId));
  const edges = await db
    .select()
    .from(schema.BlockEdge)
    .where(eq(schema.BlockEdge.document_id, documentId));
  const [value] = await db
    .select()
    .from(schema.DocumentCollaboration)
    .where(eq(schema.DocumentCollaboration.document_id, documentId));
  const note = openReplica({
    definition: journlDocument,
    update: decodeBytes(value?.state ?? ""),
  });
  const inValue = note.blocks();
  note.destroy();
  return {
    inRows: (documentBlocks(nodes, edges) ?? []).map(asValue),
    inValue: inValue.map(asValue),
  };
}

const text = (text: string, styles = {}) => ({
  styles,
  text,
  type: "text" as const,
});
type Runs = ReturnType<typeof text>[];
/** Text with the same styles in several runs, and the same in one. */
const pieces = [
  text("one"),
  text("\n"),
  text("two"),
  text("!", { bold: true }),
];
const joined = [text("one\ntwo"), text("!", { bold: true })];
const link = (content: Runs) => ({
  content,
  href: "https://example.invalid/",
  type: "link" as const,
});
/** A paragraph, a link and a table cell that hold the same. */
const noteWith = (runs: Runs): DocumentBlock[] => [
  { content: runs, id: "text", type: "paragraph" },
  { content: [link(runs)], id: "link", type: "paragraph" },
  {
    content: {
      rows: [{ cells: [{ content: runs, type: "tableCell" }] }],
      type: "tableContent",
    },
    id: "table",
    type: "table",
  },
];

/** Rows say "no children" and "text without styles" in another way. */
function asValue({
  children = [],
  content,
  ...block
}: DocumentBlock): Record<string, unknown> {
  return {
    ...block,
    children: children.map(asValue),
    content:
      typeof content === "string" && block.type !== "codeBlock"
        ? [{ styles: {}, text: content, type: "text" }]
        : Array.isArray(content) && !content.length
          ? undefined
          : content,
  };
}
const readAll = async () => ({
  blocks: await db.select().from(schema.BlockNode).orderBy(schema.BlockNode.id),
  edges: await db
    .select()
    .from(schema.BlockEdge)
    .orderBy(schema.BlockEdge.from_id),
  values: await db
    .select()
    .from(schema.DocumentCollaboration)
    .orderBy(schema.DocumentCollaboration.document_id),
});

test("every old note gets its value, and keeps its blocks", async () => {
  const { blocks, edges } = documentRows(parityBlocks);
  const written = [await addNote({ edges, nodes: blocks })];
  const readable = historicalFixtures.filter(
    ({ disposition }) => disposition === "load",
  );
  for (const note of readable) written.push(await addNote(note));
  const empty = await addNote({});
  const before = await readAll();

  const trial = await storeMissingValues(db, { isTrial: true });
  expect(trial).toEqual({
    empty: 1,
    failed: [],
    skipped: 0,
    written: written.length,
  });
  expect(await readAll()).toEqual(before);

  expect(await storeMissingValues(db, { isTrial: false })).toEqual(trial);
  const after = await readAll();
  expect(after.blocks).toEqual(before.blocks);
  expect(after.edges).toEqual(before.edges);
  expect(after.values).toHaveLength(written.length + 1);
  for (const id of written) {
    const { inRows, inValue } = await readBlocks(id);
    expect(inRows).not.toEqual([]);
    expect(inValue).toEqual(inRows);
  }
  // The same as what two tabs make of a new note, so that their text merges.
  expect(after.values).toContainEqual(
    expect.objectContaining({
      document_id: empty,
      revision: 0,
      state: emptyDocument(empty).state,
    }),
  );

  // Nothing is left for a second run.
  expect(await storeMissingValues(db, { isTrial: false })).toEqual({
    empty: 0,
    failed: [],
    skipped: written.length + 1,
    written: 0,
  });
  expect(await readAll()).toEqual(after);
});

test("a note that can't be read is left alone and named, and the others go on", async () => {
  const damaged = historicalFixtures.filter(
    // The database itself refuses a block whose parent is missing.
    ({ disposition, name }) =>
      disposition === "preserve-raw" && name !== "missing-parent",
  );
  const ids: string[] = [];
  for (const note of damaged) ids.push(await addNote(note));
  await addNote({});
  const before = await readAll();
  const { empty, failed, written } = await storeMissingValues(db, {
    isTrial: false,
  });
  expect({ empty, written }).toEqual({ empty: 1, written: 0 });
  expect(failed.map(({ documentId }) => documentId).sort()).toEqual(ids.sort());
  const after = await readAll();
  expect(after.blocks).toEqual(before.blocks);
  expect(after.values).toHaveLength(1);
});

test("text in several runs is the same note, in a paragraph, a link and a cell", async () => {
  const rows = documentRows(noteWith(pieces));
  const id = await addNote({ edges: rows.edges, nodes: rows.blocks });

  const { failed, written } = await storeMissingValues(db, { isTrial: false });

  expect({ failed, written }).toEqual({ failed: [], written: 1 });
  const { inValue } = await readBlocks(id);
  expect(inValue).toMatchObject(
    noteWith(joined).map(({ content, type }) => ({ content, type })),
  );
});

test.each([
  ["text", [text("one\ntwo."), text("!", { bold: true })]],
  ["styles", [text("one\n"), text("two!", { bold: true })]],
  ["order", [text("two\none"), text("!", { bold: true })]],
  ["missing end", [text("one\ntwo")]],
])("a note with other %s is not the same", (_, other) => {
  const different = noteWith(other);
  for (const [index, block] of noteWith(pieces).entries())
    expect(firstDifference([block], different.slice(index, index + 1))).toMatch(
      /^0\.content/,
    );
});
