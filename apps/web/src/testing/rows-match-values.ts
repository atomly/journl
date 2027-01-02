import { openReplica } from "@acme/better-editor/engine/collaboration";
import type { db as Database } from "@acme/db/client";
import { journlDocument } from "@acme/document/definition";
import { expect } from "vitest";
import { editorParser } from "~/documents/editor-parser";
import { storedBlocks } from "./stored-blocks";

function blocksOf(state: string) {
  const copy = openReplica({
    definition: journlDocument,
    update: Buffer.from(state, "base64"),
  });
  const blocks = copy.blocks();
  copy.destroy();
  return blocks;
}

/**
 * Check every note of a test: its block rows say the same as its value. Call it
 * at the end, whatever created or changed the notes.
 */
export async function expectRowsToMatchValues(
  db: Pick<typeof Database, "query">,
) {
  const values = await db.query.DocumentCollaboration.findMany();
  for (const { document_id, revision, state } of values) {
    const stored = await storedBlocks(db, document_id);
    // The paragraph that an empty note starts with gets its row later.
    if (!revision && !stored.length) continue;
    // Plain text in a row can have a shorter form, which means the same.
    const { state: same } = editorParser.toValue(stored);
    expect(blocksOf(same)).toEqual(blocksOf(state));
  }
}
