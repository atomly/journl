import type { DocumentSnapshot } from "@acme/better-editor/collaboration/document-transport";
import { and, asc, desc, eq, inArray, type SQL } from "@acme/db";
import {
  Document,
  DocumentCollaboration,
  JournalEntry,
  JournalReservation,
} from "@acme/db/schema";
import { DocumentReadError } from "@acme/document";
import { emptyDocument } from "@acme/document/empty-document";
import type { KnownReferences } from "@acme/references";
import { TRPCError } from "@trpc/server";
import { canEditDocument } from "~/documents/access";
import { documentServer } from "~/documents/document-adapter";
import { lockExploreOwner } from "~/explore/refresh";
import { readKnownReferences } from "~/references/known-references";
import { workspaceOwner } from "~/workspaces/server";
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

const savedCopy = {
  documentId: DocumentCollaboration.document_id,
  revision: DocumentCollaboration.revision,
  state: DocumentCollaboration.state,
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

/**
 * Give each date without writing a document, so that every tab types in the
 * same one. A date is listed as an entry only after the first save.
 *
 * @returns One row for each date that has no entry.
 */
export async function reserveDates(
  { db, workspaceId }: JournalContext,
  dates: readonly string[],
): Promise<JournalListEntry[]> {
  if (!dates.length) return [];
  const known = await readReservations(db, workspaceId, dates);
  if (!known.missing.length) return known.rows;
  const created = await db.transaction(async (tx) => {
    // A first save takes the same lock. The date cannot gain an entry here.
    await lockExploreOwner(tx, workspaceId);
    const latest = await readReservations(tx, workspaceId, known.missing);
    if (!latest.missing.length) return latest.rows;
    const owner = {
      user_id: workspaceOwner(workspaceId),
      workspace_id: workspaceId,
    };
    const documents = await tx
      .insert(Document)
      .values(latest.missing.map(() => owner))
      .returning({ id: Document.id });
    const rows = latest.missing.map((date, index) => {
      const id = documents[index]?.id;
      if (!id)
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to create document",
        });
      return { date, document: emptyDocument(id) };
    });
    await tx.insert(DocumentCollaboration).values(
      rows.map(({ document: { documentId, state } }) => ({
        document_id: documentId,
        state,
      })),
    );
    await tx.insert(JournalReservation).values(
      rows.map(({ date, document }) => ({
        ...owner,
        date,
        document_id: document.documentId,
      })),
    );
    return [...latest.rows, ...rows];
  });
  return [...known.rows, ...created];
}

async function readReservations(
  db: TRPCContext["db"],
  workspaceId: string,
  dates: readonly string[],
) {
  const wanted = [...dates];
  const [reservations, entries] = await Promise.all([
    db
      .select({
        date: JournalReservation.date,
        document: savedCopy,
        documentId: JournalReservation.document_id,
      })
      .from(JournalReservation)
      .leftJoin(
        DocumentCollaboration,
        eq(DocumentCollaboration.document_id, JournalReservation.document_id),
      )
      .where(
        and(
          eq(JournalReservation.workspace_id, workspaceId),
          inArray(JournalReservation.date, wanted),
        ),
      ),
    db
      .select({ date: JournalEntry.date })
      .from(JournalEntry)
      .where(
        and(
          eq(JournalEntry.workspace_id, workspaceId),
          inArray(JournalEntry.date, wanted),
        ),
      ),
  ]);
  const taken = new Set([...reservations, ...entries].map(({ date }) => date));
  return {
    missing: wanted.filter((date) => !taken.has(date)),
    rows: reservations.map(({ date, document, documentId }) => ({
      date,
      document: document ?? emptyDocument(documentId),
    })),
  };
}
