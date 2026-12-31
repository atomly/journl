import { and, eq, inArray } from "@acme/db";
import {
  BlockEdge,
  BlockNode,
  Document,
  JournalEntry,
  Page,
} from "@acme/db/schema";
import { documentBlocks } from "@acme/document";
import type { ReferenceTarget } from "@acme/references";
import { z } from "zod/v4";
import type { Db } from "~/model/db";
import { externalPreviews } from "./external-preview";
import { noteUrl } from "./known-references";
import { readMentionedNames } from "./mentioned-names";
import { blockSnippet, collectBlock, truncate } from "./note-text";

export const zTarget = z.discriminatedUnion("kind", [
  z.object({
    blockId: z.uuid().optional(),
    documentId: z.uuid(),
    kind: z.literal("document"),
  }),
  z.object({ kind: z.literal("external"), url: z.string().url().max(2048) }),
]);

export function externalPreview(url: string, userId: string) {
  return externalPreviews.resolve(url, { ownerId: userId });
}

export async function resolveInternal(
  db: Db,
  scopeId: string,
  target: Extract<ReferenceTarget, { kind: "document" }>,
  accessible: readonly { icon: string; id: string; name: string }[],
) {
  const [document] = await db
    .select()
    .from(Document)
    .where(
      and(
        eq(Document.id, target.documentId),
        inArray(
          Document.workspace_id,
          accessible.map((space) => space.id),
        ),
      ),
    )
    .limit(1);
  if (!document)
    return {
      status: "unavailable" as const,
      unavailableReason: "target-unavailable" as const,
    };

  const workspaceId = document.workspace_id;
  const [page] = await db
    .select()
    .from(Page)
    .where(
      and(
        eq(Page.document_id, document.id),
        eq(Page.workspace_id, workspaceId),
      ),
    )
    .limit(1);
  const [entry] = await db
    .select()
    .from(JournalEntry)
    .where(
      and(
        eq(JournalEntry.document_id, document.id),
        eq(JournalEntry.workspace_id, workspaceId),
      ),
    )
    .limit(1);
  if ((!page && !entry) || (page && entry))
    return {
      status: "unavailable" as const,
      unavailableReason: "target-unavailable" as const,
    };

  const blocks = await db
    .select()
    .from(BlockNode)
    .where(
      and(
        eq(BlockNode.workspace_id, workspaceId),
        eq(BlockNode.document_id, document.id),
      ),
    );
  if (target.blockId && !blocks.some((block) => block.id === target.blockId)) {
    return {
      status: "unavailable" as const,
      unavailableReason: "target-unavailable" as const,
    };
  }
  const edges = await db
    .select()
    .from(BlockEdge)
    .where(
      and(
        eq(BlockEdge.workspace_id, workspaceId),
        eq(BlockEdge.document_id, document.id),
      ),
    );
  const tree = documentBlocks(blocks, edges);
  const names = await readMentionedNames(
    db,
    collectBlock(tree, target.blockId),
    accessible,
  );
  const content = blockSnippet(tree, names, target.blockId);
  const excerpt = truncate(content, 240);
  const title = page?.title ?? entry?.date ?? "Journal entry";
  const home = accessible.find((space) => space.id === workspaceId);
  const kind = page ? ("page" as const) : ("journal" as const);
  const entityId = page?.id ?? entry?.id;
  const path = page ? `pages/${page.id}` : `journal/${entry?.date}`;
  return {
    contentUpdatedAt: document.updated_at,
    documentId: document.id,
    entityId,
    excerpt: excerpt.text || "No description yet.",
    href: noteUrl(workspaceId, path, target.blockId),
    kind,
    metadataUpdatedAt: page?.updated_at ?? entry?.updated_at,
    status: "ready" as const,
    targetBlockId: target.blockId,
    title,
    truncated: excerpt.truncated,
    // Worth naming only when it isn't the workspace the reader is in.
    workspace:
      home && workspaceId !== scopeId
        ? { icon: home.icon, name: home.name }
        : undefined,
    workspaceId,
  };
}
