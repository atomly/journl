import { and, eq, inArray, ne, sql } from "@acme/db";
import { db } from "@acme/db/client";
import {
  Document,
  DocumentReference,
  JournalEntry,
  Page,
} from "@acme/db/schema";
import type { TRPCContext } from "~/trpc/trpc";
import { listWorkspaces } from "~/workspaces/server";
import { canEditDocument } from "./access";
import type { DocumentEvent } from "./events";
import { documentEventChannel } from "./publish-event";

// A plain link shows its own text, not the name of the note.
const showsName = ne(DocumentReference.presentation, "link");

/**
 * Tell every note that mentions a document that it has another name now.
 *
 * It is one statement, however many notes there are. Servers drop the signals
 * for notes that nobody has open.
 *
 * @param options.documentId - The document with another name.
 * @param options.userId - Who changed it. Notes in every workspace that this
 *   person can open are told.
 */
export async function publishNewName(
  tx: TRPCContext["db"],
  { documentId, userId }: { documentId: string; userId: string },
) {
  const spaces = listWorkspaces(tx, userId).as("spaces");
  const mentioning = tx
    .selectDistinct({ id: DocumentReference.source_document_id })
    .from(DocumentReference)
    // The index of incoming references starts with the workspace.
    .innerJoin(spaces, eq(spaces.id, DocumentReference.workspace_id))
    .where(and(eq(DocumentReference.target_document_id, documentId), showsName))
    .as("mentioning");
  await tx
    .select({
      sent: sql`pg_notify(${documentEventChannel}, json_build_object('documentId', ${mentioning.id}, 'type', 'mentions')::text)`,
    })
    .from(mentioning);
}

/**
 * Read which notes some documents mention, and when each of those changed last.
 * Notes that the person cannot open are left out.
 */
export async function readMentions(
  userId: string,
  documentIds: string[],
): Promise<DocumentEvent[]> {
  const opened = db
    .select({ id: Document.id, workspaceId: Document.workspace_id })
    .from(Document)
    .where(and(inArray(Document.id, documentIds), canEditDocument(userId)))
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
  const mentions = new Map<
    string,
    Extract<DocumentEvent, { type: "mentions" }>
  >();
  for (const { documentId, entryUpdatedAt, pageUpdatedAt, source } of rows) {
    const updatedAt = pageUpdatedAt ?? entryUpdatedAt;
    if (!updatedAt) continue;
    const event = mentions.get(source) ?? {
      documentId: source,
      notes: [],
      type: "mentions",
    };
    mentions.set(source, event);
    event.notes.push({
      documentId,
      kind: pageUpdatedAt ? "page" : "journal",
      updatedAt,
    });
  }
  return [...mentions.values()];
}
