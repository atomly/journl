import { and, eq, ne } from "@acme/db";
import { db } from "@acme/db/client";
import {
  Document,
  DocumentReference,
  JournalEntry,
  Page,
} from "@acme/db/schema";
import { listWorkspaces } from "~/model/workspace";
import type { TRPCContext } from "~/trpc/trpc";
import { canEditDocument, editableDocuments } from "./access";

// A plain link shows its own text, not the name of the note.
const showsName = ne(DocumentReference.presentation, "link");

/**
 * The notes that mention a document by its name, in every workspace that this
 * person can open. A plain link shows its own text instead.
 */
export async function mentioning(
  tx: TRPCContext["db"],
  { account, documentId }: { account: string; documentId: string },
) {
  const spaces = listWorkspaces(tx, account).as("spaces");
  const rows = await tx
    .selectDistinct({ id: DocumentReference.source_document_id })
    .from(DocumentReference)
    // The index of incoming references starts with the workspace.
    .innerJoin(spaces, eq(spaces.id, DocumentReference.workspace_id))
    .where(
      and(eq(DocumentReference.target_document_id, documentId), showsName),
    );
  return rows.map(({ id }) => id);
}

/**
 * Read which notes some documents mention, and when each of those changed last.
 * Notes that the person cannot open are left out.
 */
export async function readMentions(
  documentIds: readonly string[],
  userId: string,
) {
  const opened = db
    .select({ id: Document.id, workspaceId: Document.workspace_id })
    .from(Document)
    .where(editableDocuments(documentIds, userId))
    .as("opened");
  const rows = await db
    .selectDistinct({
      documentId: Document.id,
      entryUpdatedAt: JournalEntry.updated_at,
      pageUpdatedAt: Page.updated_at,
      source: opened.id,
    })
    .from(opened)
    .innerJoin(
      DocumentReference,
      and(
        eq(DocumentReference.workspace_id, opened.workspaceId),
        eq(DocumentReference.source_document_id, opened.id),
        showsName,
      ),
    )
    .innerJoin(
      Document,
      and(
        eq(Document.id, DocumentReference.target_document_id),
        canEditDocument(userId),
      ),
    )
    .leftJoin(Page, eq(Page.document_id, Document.id))
    .leftJoin(JournalEntry, eq(JournalEntry.document_id, Document.id));
  type Mentions = {
    documentId: string;
    notes: {
      documentId: string;
      kind: "page" | "journal";
      updatedAt: string;
    }[];
  };
  const mentions = new Map<string, Mentions>();
  for (const { documentId, entryUpdatedAt, pageUpdatedAt, source } of rows) {
    const updatedAt = pageUpdatedAt ?? entryUpdatedAt;
    if (!updatedAt) continue;
    const found = mentions.get(source) ?? { documentId: source, notes: [] };
    mentions.set(source, found);
    found.notes.push({
      documentId,
      kind: pageUpdatedAt ? "page" : "journal",
      updatedAt,
    });
  }
  return [...mentions.values()];
}
