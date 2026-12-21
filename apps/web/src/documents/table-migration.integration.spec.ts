import { randomUUID } from "node:crypto";
import { createCollaborativeDocument } from "@acme/better-editor/engine/collaboration";
import { eq } from "@acme/db";
import {
  BlockNode,
  Document,
  DocumentCollaboration,
  DocumentCommit,
  DocumentReference,
  user,
} from "@acme/db/schema";
import { journlDocument } from "@acme/document/definition";
import { inventoryReference } from "@acme/document/fixtures";
import { expect, test } from "vitest";
import * as Y from "yjs";
import { createPostgresFixture } from "~/testing/postgres";
import { migrateTables } from "../../scripts/migrate-tables";

const { db } = createPostgresFixture({
  BlockNode,
  Document,
  DocumentCollaboration,
  DocumentCommit,
  DocumentReference,
  user,
});

const reference = {
  props: inventoryReference,
  type: "contentReference" as const,
};
const block = {
  content: {
    columnWidths: [null, 140],
    rows: [
      { cells: ["Title", [reference]] },
      {
        cells: [
          { content: "Merged", props: { colspan: 2 }, type: "tableCell" },
        ],
      },
    ],
    type: "tableContent" as const,
  },
  type: "table" as const,
};

async function seed() {
  const owner = randomUUID();
  const id = randomUUID();
  await db
    .insert(user)
    .values({ email: `${owner}@example.invalid`, id: owner, name: owner });
  await db.insert(Document).values({ id, user_id: owner });
  const source = { document_id: id, user_id: owner };
  const key = randomUUID();
  await db.insert(BlockNode).values({ ...source, data: block, id: key });
  return { id, key, source };
}

test("converts table cells, reference paths and retained Yjs history once", async () => {
  const { source, key, id } = await seed();
  const refId = randomUUID();
  await db.insert(DocumentReference).values({
    id: refId,
    occurrence_path: "/content/rows/0/cells/1/0",
    presentation: "badge",
    source_block_id: key,
    source_document_id: id,
    target_document_id: inventoryReference.documentId,
    target_key: "target",
    target_kind: "document",
    user_id: source.user_id,
  });
  const original = createCollaborativeDocument({
    blocks: [
      {
        content: {
          rows: [
            {
              cells: [
                { content: "Title", type: "tableCell" },
                { content: [reference], type: "tableCell" },
              ],
            },
          ],
          type: "tableContent",
        },
        id: key,
        type: "table",
      },
    ],
    definition: journlDocument,
  });
  const identities = original.blockIdentities();
  const shared = new Y.Doc();
  Y.applyUpdate(shared, original.snapshot());
  original.destroy();
  for (const node of shared.getXmlFragment("body").createTreeWalker(() => true))
    if (node instanceof Y.XmlElement && node.nodeName === "tableRow")
      node.setAttribute("legacy", "true");
  const state = Buffer.from(Y.encodeStateAsUpdate(shared)).toString("base64");
  shared.destroy();
  await db
    .insert(DocumentCollaboration)
    .values({ document_id: id, revision: 1, state });
  await db.insert(DocumentCommit).values({
    document_id: id,
    id: randomUUID(),
    previous_state: state,
    revision: 1,
  });
  const changes = { blocks: 1, references: 1, snapshots: 2 };
  expect(await migrateTables(db, false)).toEqual(changes);
  expect(await migrateTables(db, true)).toEqual(changes);
  expect(await migrateTables(db, true)).toEqual({
    blocks: 0,
    references: 0,
    snapshots: 0,
  });
  const [stored] = await db
    .select()
    .from(BlockNode)
    .where(eq(BlockNode.id, key));
  expect(stored?.data).toEqual({
    ...block,
    content: {
      ...block.content,
      rows: [
        {
          cells: [
            { content: "Title", type: "tableCell" },
            { content: [reference], type: "tableCell" },
          ],
        },
        block.content.rows[1],
      ],
    },
  });
  const [ref] = await db
    .select()
    .from(DocumentReference)
    .where(eq(DocumentReference.id, refId));
  expect(ref?.occurrence_path).toBe("/content/rows/0/cells/1/content/0");
  const [current] = await db.select().from(DocumentCollaboration);
  const [commit] = await db.select().from(DocumentCommit);
  expect(current?.revision).toBe(1);
  for (const snapshot of [current?.state, commit?.previous_state]) {
    if (!snapshot) throw new Error("Missing history");
    const update = Buffer.from(snapshot, "base64");
    const migrated = new Y.Doc();
    Y.applyUpdate(migrated, update);
    for (const node of migrated
      .getXmlFragment("body")
      .createTreeWalker(() => true))
      if (node instanceof Y.XmlElement && node.nodeName === "tableRow")
        expect(node.hasAttribute("legacy")).toBe(false);
    migrated.destroy();
    const replica = createCollaborativeDocument({
      definition: journlDocument,
      update,
    });
    try {
      expect(replica.blockIdentities()).toEqual(identities);
      expect(replica.blocks()[0]?.content).toMatchObject({
        rows: [
          {
            cells: [
              { content: [{ text: "Title" }], type: "tableCell" },
              { content: [reference], type: "tableCell" },
            ],
          },
        ],
      });
    } finally {
      replica.destroy();
    }
  }
});

test("a broken snapshot rolls back conversion of its document", async () => {
  const { id, key } = await seed();
  await db
    .insert(DocumentCollaboration)
    .values({ document_id: id, state: "broken" });
  await expect(migrateTables(db, true)).rejects.toThrow(id);
  const [stored] = await db
    .select()
    .from(BlockNode)
    .where(eq(BlockNode.id, key));
  expect(stored?.data).toEqual(block);
});
