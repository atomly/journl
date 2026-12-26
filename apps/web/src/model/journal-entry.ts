import type { DocumentSnapshot } from "@acme/better-editor/server";
import { and, eq, inArray } from "@acme/db";
import type { DbTransaction } from "@acme/db/client";
import {
  Document,
  DocumentCollaboration,
  JournalEntry,
  JournalReservation,
} from "@acme/db/schema";
import { parseBlock } from "@acme/document";
import { emptySnapshot } from "@acme/document/empty-snapshot";
import { TRPCError } from "@trpc/server";
import { documentMoved, mentionsChanged } from "~/documents/events";
import { mentioning } from "~/documents/mentions";
import { documents } from "~/documents/server";
import { lockExploreOwner, markExploreDirty } from "~/explore/refresh";
import { saveBlocks } from "./blocks";
import type { Db } from "./db";
import { createDocument, moveDocuments, rehome, savedCopy } from "./document";
import { createPage } from "./page";
import { lockTree } from "./tree/order";
import type { Author } from "./workspace";

/**
 * Move the entry of one date to the same date in another workspace.
 *
 * A day has one entry, and this never merges or replaces writing, so it refuses
 * when the other workspace already has one. Check first that the person may use
 * both workspaces.
 */
export async function moveJournalEntry(
  tx: DbTransaction,
  source: string,
  destination: string,
  entry: { date: string; documentId: string },
) {
  if (source === destination) throw new TRPCError({ code: "BAD_REQUEST" });
  const order = [source, destination].sort();
  // The first writing on an empty date takes the same lock.
  for (const id of order) await lockExploreOwner(tx, id);
  const [taken] = await tx
    .select({ id: JournalEntry.id })
    .from(JournalEntry)
    .where(
      and(
        eq(JournalEntry.workspace_id, destination),
        eq(JournalEntry.date, entry.date),
      ),
    );
  if (taken)
    throw new TRPCError({
      code: "CONFLICT",
      message: "That workspace already has an entry for this day.",
    });
  const [moved] = await tx
    .update(JournalEntry)
    .set(rehome(JournalEntry, destination))
    .where(
      and(
        eq(JournalEntry.workspace_id, source),
        eq(JournalEntry.date, entry.date),
        eq(JournalEntry.document_id, entry.documentId),
      ),
    )
    .returning({ id: JournalEntry.id });
  if (!moved)
    throw new TRPCError({
      code: "CONFLICT",
      message: "This entry has changed. Reload it before moving it.",
    });
  // Opening an empty day reserves a blank document. Drop it, and tell the tabs
  // that show it to open the entry instead.
  const [blank] = await tx
    .delete(JournalReservation)
    .where(
      and(
        eq(JournalReservation.workspace_id, destination),
        eq(JournalReservation.date, entry.date),
      ),
    )
    .returning({ documentId: JournalReservation.document_id });
  if (blank) {
    await tx.delete(Document).where(eq(Document.id, blank.documentId));
    await documents.announce(documentMoved, [blank.documentId], tx);
  }
  await moveDocuments(tx, source, destination, [entry.documentId]);
  for (const id of order) await markExploreDirty(tx, id);
}

/**
 * Give each date without writing a document, so that every tab types in the
 * same one. A date is listed as an entry only after the first save.
 *
 * @returns One row for each date that has no entry.
 */
export async function reserveDates(
  db: Db,
  author: Author,
  dates: readonly string[],
): Promise<{ date: string; document: DocumentSnapshot }[]> {
  const { workspaceId } = author;
  if (!dates.length) return [];
  const known = await readReservations(db, workspaceId, dates);
  if (!known.missing.length) return known.rows;
  const created = await db.transaction(async (tx) => {
    // A first save takes the same lock. The date cannot gain an entry here.
    await lockExploreOwner(tx, workspaceId);
    const latest = await readReservations(tx, workspaceId, known.missing);
    if (!latest.missing.length) return latest.rows;
    const owned = { user_id: author.userId, workspace_id: workspaceId };
    const rows = latest.missing.map((date) => ({
      date,
      document: emptySnapshot(crypto.randomUUID()),
    }));
    await tx
      .insert(Document)
      .values(
        rows.map(({ document }) => ({ ...owned, id: document.documentId })),
      );
    await tx.insert(DocumentCollaboration).values(
      rows.map(({ document: { documentId, state } }) => ({
        document_id: documentId,
        state,
      })),
    );
    await tx.insert(JournalReservation).values(
      rows.map(({ date, document }) => ({
        ...owned,
        date,
        document_id: document.documentId,
      })),
    );
    return [...latest.rows, ...rows];
  });
  return [...known.rows, ...created];
}

async function readReservations(
  db: Db,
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
      document: document ?? emptySnapshot(documentId),
    })),
  };
}

/**
 * Turn an entry into a page. The day keeps an entry, with a link to the page.
 *
 * The page takes over the document instead of a copy of its blocks. So links to
 * the writing keep working, and edits still arriving from open tabs follow it.
 */
export async function convertEntryToPage(
  tx: DbTransaction,
  author: Author,
  {
    date,
    documentId,
    parentNodeId,
    title,
  }: {
    date: string;
    documentId: string;
    parentNodeId: string | null;
    title: string;
  },
) {
  const { workspaceId } = author;
  await lockTree(tx, workspaceId);
  await lockExploreOwner(tx, workspaceId);
  const current = await tx.query.JournalEntry.findFirst({
    where: { date, workspace_id: workspaceId },
  });
  if (current?.document_id !== documentId)
    throw new TRPCError({
      code: "CONFLICT",
      message: "This entry has changed. Reload it before moving it to a page.",
    });
  // Wait for edits that are being saved.
  await tx
    .select({ id: Document.id })
    .from(Document)
    .where(eq(Document.id, documentId))
    .for("update");
  const item = await createPage(
    tx,
    author,
    { document_id: documentId, title, updated_at: current.updated_at },
    { parent_node_id: parentNodeId },
  );
  const replacement = await createDocument(tx, author);
  await tx
    .update(JournalEntry)
    .set({ document_id: replacement.id, updated_at: replacement.updated_at })
    .where(eq(JournalEntry.id, current.id));
  const reference = parseBlock({
    id: crypto.randomUUID(),
    props: {
      blockId: "",
      documentId: documentId,
      label: title,
      targetKind: "document",
      url: `/w/${workspaceId}/pages/${item.page.id}`,
      version: 1,
    },
    type: "referenceCard",
  });
  await saveBlocks(tx, replacement, [
    {
      args: {
        data: { props: reference.props, type: reference.type },
        id: reference.id,
        parent_id: null,
      },
      type: "block_upsert",
    },
  ]);
  await documents.announce(documentMoved, [documentId], tx);
  await documents.announce(
    mentionsChanged,
    await mentioning(tx, { account: author.userId, documentId }),
    tx,
  );
  return { page: item.page };
}
