import { eq } from "@acme/db";
import { db } from "@acme/db/client";
import { Document, Page } from "@acme/db/schema";
import { editableDocuments } from "./access";

/** Read the titles of documents that are pages. A journal entry has none. */
export const readTitles = (documentIds: readonly string[], userId: string) =>
  db
    .select({
      documentId: Document.id,
      title: Page.title,
      updated_at: Page.updated_at,
    })
    .from(Page)
    .innerJoin(Document, eq(Document.id, Page.document_id))
    .where(editableDocuments(documentIds, userId));
