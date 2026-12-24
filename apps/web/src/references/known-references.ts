import { and, eq, inArray, ne } from "@acme/db";
import {
  BlockNode,
  Document,
  DocumentReference,
  JournalEntry,
  Page,
} from "@acme/db/schema";
import type { KnownReferences, ReferencePreviewData } from "@acme/references";
import { env } from "~/env";
import type { TRPCContext } from "~/trpc/trpc";
import { listWorkspaces } from "~/workspaces/server";

type ReadOptions = {
  /** The notes that are about to be shown. The caller may show all of them. */
  documentIds: readonly string[];
  userId: string;
  /** The workspace of those notes. */
  workspaceId: string;
  /** The workspace the reader is in, if that is another one. */
  readerWorkspaceId?: string;
};

/**
 * Read what the references in some notes are called, so that the notes show
 * with their names at once.
 *
 * It is one query for all notes. The names of notes that the person cannot open
 * are not read. Those references come back as unavailable.
 *
 * @returns The references of each note, by its document ID.
 * @example
 * const references = await readKnownReferences(db, {
 *   documentIds: [page.document_id],
 *   userId,
 *   workspaceId,
 * });
 * return { ...page, references: references.get(page.document_id) };
 */
export async function readKnownReferences(
  db: TRPCContext["db"],
  {
    documentIds,
    userId,
    workspaceId,
    readerWorkspaceId = workspaceId,
  }: ReadOptions,
): Promise<Map<string, KnownReferences>> {
  const known = new Map<string, KnownReferences>();
  if (!documentIds.length) return known;
  const readAt = Date.now();
  const space = listWorkspaces(db, userId).as("space");
  const rows = await db
    .selectDistinct({
      blockId: DocumentReference.target_block_id,
      date: JournalEntry.date,
      documentId: DocumentReference.target_document_id,
      entryUpdatedAt: JournalEntry.updated_at,
      foundBlockId: BlockNode.id,
      pageId: Page.id,
      pageUpdatedAt: Page.updated_at,
      source: DocumentReference.source_document_id,
      spaceIcon: space.icon,
      spaceId: space.id,
      spaceName: space.name,
      title: Page.title,
    })
    .from(DocumentReference)
    .leftJoin(Document, eq(Document.id, DocumentReference.target_document_id))
    .leftJoin(space, eq(space.id, Document.workspace_id))
    .leftJoin(
      Page,
      and(eq(Page.document_id, Document.id), eq(Page.workspace_id, space.id)),
    )
    .leftJoin(
      JournalEntry,
      and(
        eq(JournalEntry.document_id, Document.id),
        eq(JournalEntry.workspace_id, space.id),
      ),
    )
    .leftJoin(
      BlockNode,
      and(
        eq(BlockNode.id, DocumentReference.target_block_id),
        eq(BlockNode.document_id, Document.id),
      ),
    )
    .where(
      and(
        eq(DocumentReference.workspace_id, workspaceId),
        inArray(DocumentReference.source_document_id, [...documentIds]),
        eq(DocumentReference.target_kind, "document"),
        // A plain link shows its own text.
        ne(DocumentReference.presentation, "link"),
      ),
    );
  for (const row of rows) {
    if (!row.documentId) continue;
    const references = known.get(row.source) ?? { items: [], readAt };
    known.set(row.source, references);
    references.items.push({
      preview: previewOf(row, readerWorkspaceId),
      target: {
        documentId: row.documentId,
        kind: "document",
        ...(row.blockId ? { blockId: row.blockId } : {}),
      },
    });
  }
  return known;
}

type ReferenceRow = {
  blockId: string | null;
  date: string | null;
  entryUpdatedAt: string | null;
  foundBlockId: string | null;
  pageId: string | null;
  pageUpdatedAt: string | null;
  spaceIcon: string | null;
  spaceId: string | null;
  spaceName: string | null;
  title: string | null;
};

function previewOf(
  row: ReferenceRow,
  readerWorkspaceId: string,
): ReferencePreviewData {
  const note = row.pageId
    ? {
        kind: "page" as const,
        path: `pages/${row.pageId}`,
        title: row.title ?? "",
        updatedAt: row.pageUpdatedAt,
      }
    : row.date
      ? {
          kind: "journal" as const,
          path: `journal/${row.date}`,
          title: row.date,
          updatedAt: row.entryUpdatedAt,
        }
      : undefined;
  if (!note || !row.spaceId || (row.blockId && !row.foundBlockId))
    return { status: "unavailable", unavailableReason: "target-unavailable" };
  return {
    href: noteUrl(row.spaceId, note.path, row.blockId),
    kind: note.kind,
    metadataUpdatedAt: note.updatedAt ?? undefined,
    status: "ready",
    title: note.title,
    // Worth naming only when it isn't the workspace the reader is in.
    workspace:
      row.spaceId !== readerWorkspaceId && row.spaceIcon && row.spaceName
        ? { icon: row.spaceIcon, name: row.spaceName }
        : undefined,
  };
}

/** The address of a note, or of one block in it. */
export function noteUrl(
  workspaceId: string,
  path: string,
  blockId?: string | null,
) {
  const url = `${env.PUBLIC_WEB_URL}/w/${workspaceId}/${path}`;
  return blockId ? `${url}#block=${blockId}` : url;
}
