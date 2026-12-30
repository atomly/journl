import { defineEvent } from "@acme/events";
import { z } from "zod/v4";

const zDocument = z.object({ documentId: z.uuid() });

/** The page of this document has another title. */
export const pageRenamed = defineEvent("page.renamed", zDocument);

/** The document of a journal entry belongs to a page now. */
export const entryBecamePage = defineEvent("entry.became-page", zDocument);

/**
 * The document is in another workspace now, or it was the blank one of a day
 * that an entry moved to.
 */
export const documentMoved = defineEvent("document.moved", zDocument);
