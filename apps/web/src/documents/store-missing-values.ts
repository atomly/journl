import { isDeepStrictEqual } from "node:util";
import { createDocumentSnapshot } from "@acme/better-editor/collaboration/document-snapshot";
import { decodeBytes } from "@acme/better-editor/collaboration/document-transport";
import { openReplica } from "@acme/better-editor/engine/collaboration";
import { eq } from "@acme/db";
import type { db as Database } from "@acme/db/client";
import {
  BlockEdge,
  BlockNode,
  Document,
  DocumentCollaboration,
} from "@acme/db/schema";
import {
  type DocumentBlock,
  DocumentReadError,
  documentBlocks,
} from "@acme/document";
import { journlDocument } from "@acme/document/definition";
import { emptyDocument } from "@acme/document/empty-document";

/** What the run found. It never holds any text of a note. */
export type MissingValues = {
  /** Notes without a block. They got one empty paragraph. */
  empty: number;
  /** Notes whose blocks are in their value now. */
  written: number;
  /** Notes that had a value already. */
  skipped: number;
  /** Notes that were left as they are, with the reason. */
  failed: { documentId: string; reason: string }[];
};

/**
 * Give each note the value that an editor opens, made from its blocks.
 *
 * It was made when somebody opened the note for the first time, so a note that
 * nobody opened since has only blocks. Run it before and right after the
 * release that no longer does that. Running it again changes only what is
 * missing.
 *
 * Each note has a transaction of its own, so people can go on writing.
 *
 * @param options.isTrial - Do everything except storing the values.
 */
export async function storeMissingValues(
  db: Pick<typeof Database, "select" | "transaction">,
  { isTrial }: { isTrial: boolean },
): Promise<MissingValues> {
  const notes = await db
    .select({ id: Document.id, stored: DocumentCollaboration.document_id })
    .from(Document)
    .leftJoin(
      DocumentCollaboration,
      eq(DocumentCollaboration.document_id, Document.id),
    )
    .orderBy(Document.id);
  const missing = notes.filter(({ stored }) => !stored);
  const result: MissingValues = {
    empty: 0,
    failed: [],
    skipped: notes.length - missing.length,
    written: 0,
  };
  for (const { id } of missing)
    try {
      result[await storeValue(db, id, isTrial)]++;
    } catch (error) {
      if (!(error instanceof DocumentReadError) && !(error instanceof Changed))
        throw error;
      result.failed.push({ documentId: id, reason: error.message });
    }
  return result;
}

/** The value would not hold the same blocks. */
class Changed extends Error {}

function storeValue(
  db: Pick<typeof Database, "transaction">,
  documentId: string,
  isTrial: boolean,
) {
  return db.transaction(async (tx) => {
    // Saves and other first openings of this note wait here.
    const [note] = await tx
      .select({ id: Document.id })
      .from(Document)
      .where(eq(Document.id, documentId))
      .for("update");
    const [stored] = await tx
      .select({ id: DocumentCollaboration.document_id })
      .from(DocumentCollaboration)
      .where(eq(DocumentCollaboration.document_id, documentId));
    // Deleted, or opened in the meantime.
    if (!note || stored) return "skipped";
    const nodes = await tx
      .select()
      .from(BlockNode)
      .where(eq(BlockNode.document_id, documentId));
    const edges = await tx
      .select()
      .from(BlockEdge)
      .where(eq(BlockEdge.document_id, documentId));
    const blocks = documentBlocks(nodes, edges);
    const { state } = blocks
      ? createDocumentSnapshot({
          blocks,
          definition: journlDocument,
          documentId,
        })
      : emptyDocument(documentId);
    const difference = blocks && firstDifference(blocks, blocksIn(state));
    if (difference) throw new Changed(`The value would change ${difference}`);
    if (!isTrial)
      await tx
        .insert(DocumentCollaboration)
        .values({ document_id: documentId, state });
    return blocks ? "written" : "empty";
  });
}

function blocksIn(state: string) {
  const copy = openReplica({
    definition: journlDocument,
    update: decodeBytes(state),
  });
  try {
    return copy.blocks();
  } finally {
    copy.destroy();
  }
}

/**
 * Where two notes differ, such as "2.content.0.text", without saying how.
 *
 * Older notes wrote the same in other ways: text without styles as one string,
 * text with the same styles in several runs, and "children" also when there are
 * none.
 */
export function firstDifference(
  before: readonly DocumentBlock[],
  after: readonly DocumentBlock[],
) {
  const compare = (one: unknown, other: unknown, at: string[]): string => {
    if (isDeepStrictEqual(one, other)) return "";
    if (!isObject(one) || !isObject(other)) return at.join(".");
    for (const key of new Set([...Object.keys(one), ...Object.keys(other)])) {
      const plain = key === "content" ? runsOf : withoutEmpty;
      const difference = compare(plain(one[key]), plain(other[key]), [
        ...at,
        key,
      ]);
      if (difference) return difference;
    }
    return "";
  };
  return compare({ ...before }, { ...after }, []);
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;
const withoutEmpty = (value: unknown) =>
  Array.isArray(value) && !value.length ? undefined : value;

/** Text as the editor keeps it, with equal neighbors as one run. */
function runsOf(content: unknown) {
  if (typeof content === "string")
    return content ? [{ styles: {}, text: content, type: "text" }] : undefined;
  if (!Array.isArray(content)) return content;
  const runs: unknown[] = [];
  for (const run of content) {
    const last = runs.at(-1);
    if (
      isText(run) &&
      isText(last) &&
      isDeepStrictEqual(run.styles, last.styles)
    )
      runs[runs.length - 1] = { ...last, text: last.text + run.text };
    else runs.push(run);
  }
  return withoutEmpty(runs);
}

const isText = (
  run: unknown,
): run is Record<string, unknown> & { text: string } =>
  isObject(run) && run.type === "text" && typeof run.text === "string";
