import type { DocumentSnapshot } from "@acme/better-editor/collaboration/document-transport";
import { and, asc, desc, eq, type SQL } from "@acme/db";
import { Document, DocumentCollaboration, JournalEntry } from "@acme/db/schema";
import { DocumentReadError } from "@acme/document";
import type { KnownReferences } from "@acme/references";
import { canEditDocument } from "~/documents/access";
import { documentServer } from "~/documents/document-adapter";
import { savedCopy } from "~/model/document";
import { readKnownReferences } from "~/references/known-references";
import type { TRPCContext } from "../trpc";

/** A day in the journal, with what an editor needs to open it at once. */
export type JournalListEntry = {
  date: string;
  /** Set once the date has writing. */
  document_id?: string;
  /** The saved copy. A date without writing has one to start typing in. */
  document?: DocumentSnapshot;
  /** What the notes that the day refers to are called. */
  references?: KnownReferences;
  /** The saved content could not be read. It is unchanged. */
  contentReadError?: true;
};

export type JournalContext = Pick<TRPCContext, "db" | "afterResponse"> & {
  session: NonNullable<TRPCContext["session"]>;
  workspaceId: string;
};

/** One unsupported document must not hide other dates or appear empty. */
export async function readJournalContent(
  {
    date,
    document_id,
    document,
  }: { date: string; document_id: string; document: DocumentSnapshot | null },
  load: (documentId: string) => Promise<DocumentSnapshot>,
): Promise<JournalListEntry> {
  try {
    const { documentId, revision, state } =
      document ?? (await load(document_id));
    return { date, document: { documentId, revision, state }, document_id };
  } catch (error) {
    if (!(error instanceof DocumentReadError)) throw error;
    return { contentReadError: true, date, document_id };
  }
}

/**
 * Read the dates that have writing, newest first unless you ask for `oldest`.
 *
 * Only the shared state is read. Block rows are needed once, the first time
 * someone opens the document.
 */
export async function readEntries(
  ctx: JournalContext,
  dates: SQL | undefined,
  {
    first = "newest",
    limit,
  }: { first?: "newest" | "oldest"; limit?: number } = {},
) {
  const query = ctx.db
    .select({
      date: JournalEntry.date,
      document: savedCopy,
      document_id: JournalEntry.document_id,
    })
    .from(JournalEntry)
    .innerJoin(Document, eq(Document.id, JournalEntry.document_id))
    .leftJoin(
      DocumentCollaboration,
      eq(DocumentCollaboration.document_id, Document.id),
    )
    .where(
      and(
        eq(JournalEntry.workspace_id, ctx.workspaceId),
        canEditDocument(ctx.session.user.id),
        dates,
      ),
    )
    .orderBy(
      first === "newest" ? desc(JournalEntry.date) : asc(JournalEntry.date),
    )
    .$dynamic();
  const rows = await (limit === undefined ? query : query.limit(limit));
  const [entries, references] = await Promise.all([
    Promise.all(
      rows.map((row) =>
        readJournalContent(row, (id) => documentServer(ctx).load(id)),
      ),
    ),
    readKnownReferences(ctx.db, {
      documentIds: rows.map((row) => row.document_id),
      userId: ctx.session.user.id,
      workspaceId: ctx.workspaceId,
    }),
  ]);
  return entries.map((entry) => {
    const known = entry.document_id && references.get(entry.document_id);
    return known ? { ...entry, references: known } : entry;
  });
}
