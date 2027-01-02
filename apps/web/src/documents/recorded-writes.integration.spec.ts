import {
  DocumentError,
  encodeBytes,
} from "@acme/better-editor/collaboration/document-transport";
import {
  type MadeEdit,
  readEdit,
} from "@acme/better-editor/collaboration/save-edit";
import { openReplica } from "@acme/better-editor/engine/collaboration";
import { asc, eq } from "@acme/db";
import * as schema from "@acme/db/schema";
import { createWorkspace } from "@acme/db/workspaces";
import { documentRows, zDocument } from "@acme/document";
import { journlDocument } from "@acme/document/definition";
import { beforeAll, describe, expect, test, vi } from "vitest";
import { isRecord } from "~/lib/is-record";
import { editorRequests } from "~/testing/editor-requests";
import { createPostgresFixture } from "~/testing/postgres";
import { storeValues } from "~/testing/store-values";
import recorded from "./recorded-writes.json";

/**
 * A recorded list of writes, and what the server made of each on c7001a0d. A
 * server that is built in another way has to give the same.
 *
 * Yjs gives every writer a random number, so two servers never store the same
 * bytes. The test compares what the bytes say. The writes themselves stay as
 * they were recorded: made again, they would no longer fit the recorded notes.
 *
 * Every write was made on the copy of its note in `notes`, as by a browser that
 * heard of none of the others.
 */
const database = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock("@acme/db/client", () => ({
  get db() {
    return database.db;
  },
  listen: vi.fn(),
}));
vi.mock("~/env", () => ({ env: { PUBLIC_WEB_URL: "https://journl.example" } }));
vi.mock("~/workflows/document-embedding", () => ({
  startDocumentEmbedding: vi.fn(),
}));
vi.mock("~/explore/dispatch", () => ({ dispatchExploreRefresh: vi.fn() }));
const { db } = createPostgresFixture(
  Object.fromEntries(
    Object.entries(schema).filter(
      ([name]) =>
        name.startsWith("Explore") ||
        [
          "user",
          "Document",
          "DocumentCollaboration",
          "DocumentCommit",
          "DocumentEmbeddingOutbox",
          "Page",
          "JournalEntry",
          "JournalReservation",
          "BlockNode",
          "BlockEdge",
          "BlockSearchText",
          "DocumentReference",
        ].includes(name),
    ),
  ),
);

database.db = db;

const owner = "owner";
const workspaceId = "20000000-0000-4000-8000-000000000001";

type Recorded = (typeof recorded.writes)[number]["write"];

/**
 * Save one write the way a browser does that kept it on the device. Another
 * server needs to change only this function.
 *
 * @param opened - The copy of the note that it was made on.
 * @returns What the browser shows then. A refusal is a code.
 */
async function send(
  { documentId, resumes, update }: Recorded & { resumes?: string },
  opened: string,
) {
  let edit: MadeEdit;
  try {
    edit = readEdit({
      snapshot: { state: opened },
      write: { resumes, update },
    });
  } catch {
    // The browser can't read it either, and doesn't send it.
    return { refused: "BAD_REQUEST" };
  }
  try {
    const { revision, state } = await editorRequests(owner).saveEdit(
      documentId,
      edit,
    );
    return { blocks: blocksOf(encodeBytes(state)), revision };
  } catch (error) {
    const status = isRecord(error) && error.status;
    if (status === 404) return { refused: "NOT_FOUND" };
    if (status === 422 || error instanceof DocumentError)
      return { refused: "BAD_REQUEST" };
    throw error;
  }
}

const bytes = (value: string) => Buffer.from(value, "base64");

/** The blocks of a saved copy. */
function blocksOf(state: string) {
  const reader = openReplica({
    definition: journlDocument,
    update: bytes(state),
  });
  try {
    return reader.blocks();
  } finally {
    reader.destroy();
  }
}

/** Everything that is stored for a note, in a fixed order. */
async function storedFor(documentId: string) {
  const [shared] = await db
    .select({
      revision: schema.DocumentCollaboration.revision,
      state: schema.DocumentCollaboration.state,
    })
    .from(schema.DocumentCollaboration)
    .where(eq(schema.DocumentCollaboration.document_id, documentId));
  const blocks = await db
    .select({
      data: schema.BlockNode.data,
      id: schema.BlockNode.id,
      parent_id: schema.BlockNode.parent_id,
    })
    .from(schema.BlockNode)
    .where(eq(schema.BlockNode.document_id, documentId))
    .orderBy(asc(schema.BlockNode.id));
  const edges = await db
    .select({
      from_id: schema.BlockEdge.from_id,
      to_id: schema.BlockEdge.to_id,
      type: schema.BlockEdge.type,
    })
    .from(schema.BlockEdge)
    .where(eq(schema.BlockEdge.document_id, documentId))
    .orderBy(asc(schema.BlockEdge.from_id));
  const references = await db
    .select({
      occurrence_path: schema.DocumentReference.occurrence_path,
      presentation: schema.DocumentReference.presentation,
      source_block_id: schema.DocumentReference.source_block_id,
      target_document_id: schema.DocumentReference.target_document_id,
      target_identity: schema.DocumentReference.target_identity,
      target_key: schema.DocumentReference.target_key,
      target_kind: schema.DocumentReference.target_kind,
    })
    .from(schema.DocumentReference)
    .where(eq(schema.DocumentReference.source_document_id, documentId))
    .orderBy(asc(schema.DocumentReference.source_block_id));
  return { rows: { blocks, edges, references }, shared: shared ?? null };
}

beforeAll(async () => {
  await db
    .insert(schema.user)
    .values({ email: "owner@example.invalid", id: owner, name: owner });
  await createWorkspace(db, {
    icon: "House",
    id: workspaceId,
    name: "Personal",
    owner_id: owner,
  });
  const owned = { user_id: owner, workspace_id: workspaceId };
  for (const { blocks, documentId, state } of recorded.notes) {
    const inNote = { document_id: documentId, ...owned };
    await db.insert(schema.Document).values({ id: documentId, ...owned });
    await db.insert(schema.Page).values({ title: "Note", ...inNote });
    const rows = documentRows(zDocument.parse({ blocks, version: 1 }).blocks);
    await db
      .insert(schema.BlockNode)
      .values(rows.blocks.map((row) => ({ ...row, ...inNote })));
    if (rows.edges.length)
      await db
        .insert(schema.BlockEdge)
        .values(rows.edges.map((row) => ({ ...row, ...inNote })));
    // A note that nobody opened since live editing exists had only its
    // blocks. It gets its value below.
    if (state)
      await db
        .insert(schema.DocumentCollaboration)
        .values({ document_id: documentId, state });
  }
  await storeValues(db);
});

// The server of then asked for the copy that a late edit was made on, and the
// same edit came again with it. A browser has that copy, so it is one save now.
const writes = recorded.writes.filter(({ answer }) => answer.saved !== false);

// They build on each other, so they run in this order.
describe("recorded writes are saved as before", () => {
  test.each(writes)("$name", async ({ answer, stored, write }) => {
    const note = recorded.notes.find((n) => n.documentId === write.documentId);
    const received = await send(write, note?.opened ?? "AAA=");
    const { rows, shared } = await storedFor(write.documentId);

    expect(rows).toEqual(stored.rows);
    const expected = stored.shared && {
      revision: stored.shared.revision,
      state: blocksOf(stored.shared.state),
    };
    expect(shared && { ...shared, state: blocksOf(shared.state) }).toEqual(
      expected,
    );
    expect(received).toEqual(
      "refused" in answer
        ? { refused: answer.refused }
        : { blocks: expected?.state, revision: expected?.revision },
    );
  });
});
