import { createEditorServer } from "@acme/better-editor/server";
import { eq } from "@acme/db";
import { broker } from "@acme/db/broker";
import { type DbTransaction, db } from "@acme/db/client";
import {
  BlockNode,
  Document,
  DocumentCollaboration,
  DocumentCommit,
} from "@acme/db/schema";
import type { DocumentBlock } from "@acme/document";
import { journlDocument } from "@acme/document/definition";
import { z } from "zod/v4";
import { lockExploreOwner } from "~/explore/refresh";
import { saveBlocks } from "~/model/blocks";
import type { TRPCContext } from "~/trpc/trpc";
import {
  dispatchDocumentEmbedding,
  queueDocumentEmbedding,
} from "~/workflows/document-embedding-outbox";
import { editableDocument } from "./access";
import { documentSaveTransactions } from "./save-transactions";

/** Who reads or writes a note. */
type EditorContext = Pick<TRPCContext, "afterResponse"> & {
  userId: string;
  /**
   * The assistant's run that writes. It is sent again after a lost answer, and
   * writes something else then. So it is saved once, by its ID.
   */
  run?: { id: string; signal: AbortSignal };
};

/** An earlier try of the assistant's run is saved already. */
export class RunSavedError extends Error {}

/**
 * The note has no value, but it can have blocks. It must not open empty, because
 * the first save would then remove them.
 *
 * Every note gets its value when it is created, but one that is older and was
 * never opened had none. The last of them got it in the run of #963. This can go
 * once that ran for the second time, right after the release of this server.
 */
class MissingValueError extends Error {
  /** As in HTTP. */
  readonly status = 422;
}

/** Reads, merges and saves the notes of Journl. */
export const editorServer = createEditorServer({
  broker: {
    publish: (message) => broker.publish(message, db),
    subscribe: broker.subscribe,
  },
  definition: journlDocument,
  handlers: {
    authorize: async (id, { userId }: EditorContext) =>
      isDocumentId(id) &&
      (await db.$count(Document, editableDocument(id, userId))) > 0,
    async load(id) {
      const [stored] = await db
        .select(savedValue)
        .from(DocumentCollaboration)
        .where(eq(DocumentCollaboration.document_id, id));
      return existing(stored);
    },
    async save(id, merge, { afterResponse, run, userId }) {
      let embed = false;
      await db.transaction(async (tx) => {
        const document = await lockDocument(tx, id, userId);
        if (!document) return;
        const [stored] = await tx
          .select(savedValue)
          .from(DocumentCollaboration)
          .where(eq(DocumentCollaboration.document_id, id));
        const current = existing(stored);
        if (run) await addRun(tx, id, run.id);
        const { blocks, previousBlocks, value } = merge(current);
        await tx
          .update(DocumentCollaboration)
          .set({
            revision: value.revision,
            state: value.state,
            // Only the version before this one reads it, after going back.
            structure_revision: value.revision,
          })
          .where(eq(DocumentCollaboration.document_id, id));
        // A new document starts with a paragraph that only exists in the value.
        // Save it along with the first edit.
        const isFirst =
          current.revision === 0 && !(await hasBlocks(tx, document.id));
        embed = await saveRows(
          tx,
          document,
          isFirst ? [] : previousBlocks,
          blocks,
        );
        // Throwing here undoes it.
        run?.signal.throwIfAborted();
      });
      if (embed) afterResponse?.(() => dispatchDocumentEmbedding(id));
    },
  },
});

const savedValue = {
  revision: DocumentCollaboration.revision,
  state: DocumentCollaboration.state,
};

/** An address can hold anything, and the database refuses other IDs. */
const isDocumentId = (id: string) => z.uuid().safeParse(id).success;

function existing<Value>(value: Value | undefined) {
  if (!value) throw new MissingValueError("The note has no saved value.");
  return value;
}

/**
 * Lock a document for writing after checking access.
 *
 * Explore is the graph view of a workspace's notes. It reads all of its
 * documents at once when it publishes a snapshot, and holds one lock per
 * workspace while doing so. Every writer takes that lock first and the document second.
 * Using the same order everywhere prevents deadlocks.
 *
 * @returns Undefined if this person can't have it.
 */
async function lockDocument(
  tx: DbTransaction,
  documentId: string,
  userId: string,
) {
  const access = editableDocument(documentId, userId);
  const [found] = await tx
    .select({ home: Document.workspace_id })
    .from(Document)
    .where(access);
  if (!found) return;
  await lockExploreOwner(tx, found.home);
  const [document] = await tx
    .select()
    .from(Document)
    .where(access)
    .for("update");
  // The browser sends the edit again, and then locks the right workspace.
  if (document && document.workspace_id !== found.home)
    throw new Error("The document moved to another workspace. Try again.");
  return document;
}

async function addRun(tx: DbTransaction, documentId: string, id: string) {
  const added = await tx
    .insert(DocumentCommit)
    .values({ document_id: documentId, id })
    .onConflictDoNothing()
    .returning();
  if (!added.length) throw new RunSavedError("The run is saved already.");
}

/**
 * Store everything Journl derives from a note: block rows, references and
 * pending embeddings.
 *
 * @returns Whether a new embedding workflow must be started.
 */
async function saveRows(
  tx: DbTransaction,
  document: Document,
  before: readonly DocumentBlock[],
  after: readonly DocumentBlock[],
) {
  // Merging can reorganize the text without changing any block.
  const rows = documentSaveTransactions(before, after);
  return (
    rows.length > 0 &&
    (await queueDocumentEmbedding(tx, await saveBlocks(tx, document, rows)))
  );
}

async function hasBlocks(tx: DbTransaction, documentId: string) {
  const [block] = await tx
    .select({ id: BlockNode.id })
    .from(BlockNode)
    .where(eq(BlockNode.document_id, documentId))
    .limit(1);
  return Boolean(block);
}
