import { DocumentReadError } from "@acme/document";
import type { openDocument } from "~/documents/collaboration";

type Saved = Awaited<ReturnType<typeof openDocument>>;

/** One unsupported document must not hide other dates or appear empty. */
export async function readJournalContent(
  {
    date,
    document_id,
    initial,
  }: { date: string; document_id: string; initial: Saved | null },
  open: (documentId: string) => Promise<Saved>,
) {
  try {
    return { date, document_id, initial: initial ?? (await open(document_id)) };
  } catch (error) {
    if (!(error instanceof DocumentReadError)) throw error;
    return { contentReadError: true as const, date, document_id };
  }
}
