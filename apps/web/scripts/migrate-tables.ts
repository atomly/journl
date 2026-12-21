import { and, eq, gt, isNotNull, sql } from "@acme/db";
import type { DbTransaction, db } from "@acme/db/client";
import {
  BlockNode,
  Document,
  DocumentCollaboration,
  DocumentCommit,
  DocumentReference,
} from "@acme/db/schema";
import { zBlockData } from "@acme/document";
import * as Y from "yjs";
import { z } from "zod/v4";

// Only inspect the containers we change. Parsing all fields through the
// document codec would also write back defaults for unrelated properties.
const table = z.looseObject({
  content: z
    .looseObject({
      rows: z.array(z.strictObject({ cells: z.array(z.unknown()) })),
    })
    .optional(),
});

function convertBlock(input: unknown) {
  const data = table.parse(input);
  let changed = false;
  for (const row of data.content?.rows ?? []) {
    row.cells = row.cells.map((cell) => {
      if (typeof cell !== "string" && !Array.isArray(cell)) return cell;
      changed = true;
      return { content: cell, type: "tableCell" };
    });
  }
  zBlockData.parse(data);
  return changed ? data : undefined;
}

/** Remove only the row attribute. Rebuilding from JSON would break Yjs identities. */
function convertSnapshot(state: string) {
  const doc = new Y.Doc();
  try {
    const body = doc.getXmlFragment("body");
    Y.applyUpdate(doc, Buffer.from(state, "base64"));
    if (doc.store.pendingStructs || doc.store.pendingDs)
      throw new Error("Incomplete Yjs snapshot");
    let changed = false;
    doc.transact(() => {
      for (const node of body.createTreeWalker(() => true)) {
        if (
          node instanceof Y.XmlElement &&
          node.nodeName === "tableRow" &&
          node.hasAttribute("legacy")
        ) {
          node.removeAttribute("legacy");
          changed = true;
        }
      }
    });
    return changed
      ? Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64")
      : undefined;
  } finally {
    doc.destroy();
  }
}

async function migrateDocument(tx: DbTransaction, id: string, apply: boolean) {
  const counts = { blocks: 0, references: 0, snapshots: 0 };
  const tableRows = tx
    .select({ data: BlockNode.data, id: BlockNode.id })
    .from(BlockNode)
    .where(
      and(
        eq(BlockNode.document_id, id),
        sql`${BlockNode.data}->>'type' = 'table'`,
      ),
    );
  const blocks = await (apply ? tableRows.for("update") : tableRows);
  for (const block of blocks) {
    const data = convertBlock(block.data);
    if (!data) continue;
    counts.blocks++;
    if (apply)
      await tx
        .update(BlockNode)
        .set({ data, updated_at: BlockNode.updated_at })
        .where(eq(BlockNode.id, block.id));
    // Keep occurrence IDs and targets, including references to deleted notes.
    const refs = await tx
      .select({
        id: DocumentReference.id,
        path: DocumentReference.occurrence_path,
      })
      .from(DocumentReference)
      .where(eq(DocumentReference.source_block_id, block.id));
    for (const ref of refs) {
      const path = ref.path.replace(
        /^(\/content\/rows\/\d+\/cells\/\d+)\/(?=\d+\/|\d+$)/,
        "$1/content/",
      );
      if (path === ref.path) continue;
      counts.references++;
      if (apply)
        await tx
          .update(DocumentReference)
          .set({
            occurrence_path: path,
            updated_at: DocumentReference.updated_at,
          })
          .where(eq(DocumentReference.id, ref.id));
    }
  }
  // A table may have been deleted since the oldest retained revision.
  const live = tx
    .select()
    .from(DocumentCollaboration)
    .where(eq(DocumentCollaboration.document_id, id));
  const [current] = await (apply ? live.for("update") : live);
  if (!current) return counts;
  const state = convertSnapshot(current.state);
  if (state) {
    counts.snapshots++;
    if (apply)
      await tx
        .update(DocumentCollaboration)
        .set({ state })
        .where(eq(DocumentCollaboration.document_id, id));
  }
  const previous = await tx
    .select()
    .from(DocumentCommit)
    .where(
      and(
        eq(DocumentCommit.document_id, id),
        isNotNull(DocumentCommit.previous_state),
      ),
    );
  for (const commit of previous) {
    if (commit.previous_state === null) continue;
    const snapshot = convertSnapshot(commit.previous_state);
    if (!snapshot) continue;
    counts.snapshots++;
    if (apply)
      await tx
        .update(DocumentCommit)
        .set({ previous_state: snapshot })
        .where(
          and(
            eq(DocumentCommit.document_id, id),
            eq(DocumentCommit.id, commit.id),
          ),
        );
  }
  return counts;
}

/** Run with writers paused. Each document can be retried independently. */
export async function migrateTables(database: typeof db, apply: boolean) {
  const total = { blocks: 0, references: 0, snapshots: 0 };
  let cursor: string | undefined;
  while (true) {
    const batch = await database
      .select({ id: Document.id })
      .from(Document)
      .where(cursor ? gt(Document.id, cursor) : undefined)
      .orderBy(Document.id)
      .limit(100);
    if (!batch.length) return total;
    for (const { id } of batch) {
      try {
        const counts = await database.transaction(
          (tx) => migrateDocument(tx, id, apply),
          { accessMode: apply ? "read write" : "read only" },
        );
        total.blocks += counts.blocks;
        total.references += counts.references;
        total.snapshots += counts.snapshots;
        cursor = id;
      } catch (cause) {
        throw new Error(`Could not migrate document ${id}`, { cause });
      }
    }
  }
}
