import { and, eq, inArray } from "@acme/db";
import { Document, JournalEntry, Page } from "@acme/db/schema";
import { isRecord } from "~/lib/is-record";
import type { Db } from "~/model/db";
import { type NoteNames, noteTitle } from "./note-text";

function mentionedNotes(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(mentionedNotes);
  if (!isRecord(value)) return [];
  return Object.entries(value).flatMap(([key, item]) =>
    key === "documentId" && typeof item === "string" && item
      ? [item]
      : mentionedNotes(item),
  );
}

/**
 * Read the names of the notes that some blocks mention. A mention saves no name,
 * because it follows the title of its note.
 *
 * @param blocks The saved blocks.
 * @param readable The workspaces whose names may be shown.
 */
export async function readMentionedNames(
  db: Db,
  blocks: unknown,
  readable: readonly { id: string }[],
): Promise<NoteNames> {
  const names = new Map<string, string>();
  const documentIds = [...new Set(mentionedNotes(blocks))];
  if (!documentIds.length) return names;
  const notes = await db
    .select({ date: JournalEntry.date, id: Document.id, title: Page.title })
    .from(Document)
    .leftJoin(Page, eq(Page.document_id, Document.id))
    .leftJoin(JournalEntry, eq(JournalEntry.document_id, Document.id))
    .where(
      and(
        inArray(Document.id, documentIds),
        inArray(
          Document.workspace_id,
          readable.map(({ id }) => id),
        ),
      ),
    );
  for (const { date, id, title } of notes) {
    const name = date
      ? noteTitle({ kind: "journal", title: date })
      : title !== null && noteTitle({ kind: "page", title });
    if (name) names.set(id, name);
  }
  return names;
}
