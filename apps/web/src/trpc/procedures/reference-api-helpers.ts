import { and, eq, inArray } from "@acme/db";
import {
  BlockEdge,
  BlockNode,
  Document,
  type DocumentReference,
  JournalEntry,
  Page,
} from "@acme/db/schema";
import { documentBlocks } from "@acme/document";
import type { ReferenceTarget } from "@acme/references";
import { z } from "zod/v4";
import { env } from "~/env";
import { isRecord } from "~/lib/is-record";
import { externalPreviews } from "~/references/external-preview";

import type { TRPCContext } from "../trpc";

export const zTarget = z.discriminatedUnion("kind", [
  z.object({
    blockId: z.uuid().optional(),
    documentId: z.uuid(),
    kind: z.literal("document"),
  }),
  z.object({ kind: z.literal("external"), url: z.string().url().max(2048) }),
]);

export function truncate(text: string, max: number) {
  const normalized = text.replace(/\s+/g, " ").trim();
  return normalized.length > max
    ? { text: `${normalized.slice(0, max - 1).trimEnd()}…`, truncated: true }
    : { text: normalized, truncated: false };
}

export function blockText(value: unknown, inCode = false): string {
  if (Array.isArray(value))
    return value.map((item) => blockText(item, inCode)).join(" ");
  if (!isRecord(value)) return "";
  const code = inCode || value.type === "codeBlock";
  if (code) return "";
  if (value.type === "text" && typeof value.text === "string")
    return value.text;
  if (
    value.type === "contentReference" ||
    value.type === "referenceCard" ||
    value.type === "contentEmbed"
  ) {
    const { props } = value;
    return isRecord(props) && typeof props.label === "string"
      ? props.label
      : "";
  }
  return ["content", "rows", "cells", "children"]
    .map((key) => blockText(value[key], code))
    .filter(Boolean)
    .join(" ");
}

export type GraphOccurrenceRow = Pick<
  typeof DocumentReference.$inferSelect,
  "id" | "presentation" | "source_block_id" | "source_document_id"
>;
export type GraphSourceBlock = Pick<
  typeof BlockNode.$inferSelect,
  "data" | "document_id" | "workspace_id"
>;
export type GraphSourceNote = { href: string };

export type GraphSourceExcerpt = {
  blockId: string;
  excerpt: string;
  href: string;
};

export function createGraphSourceExcerpt(
  occurrence: GraphOccurrenceRow,
  block: GraphSourceBlock | undefined,
  note: GraphSourceNote | undefined,
  workspaceId: string,
): GraphSourceExcerpt | undefined {
  if (
    !block ||
    !note ||
    block.workspace_id !== workspaceId ||
    block.document_id !== occurrence.source_document_id
  )
    return undefined;
  return {
    blockId: occurrence.source_block_id,
    excerpt: truncate(blockText(block.data), 160).text,
    href: `${note.href}#block=${occurrence.source_block_id}`,
  };
}

export type GraphEdgeAccumulator = {
  occurrenceCount: number;
  occurrenceIds: string[];
  presentations: Set<string>;
  sources: GraphSourceExcerpt[];
  sourceBlocks: string[];
};

export function addGraphOccurrence(
  edge: GraphEdgeAccumulator,
  occurrence: GraphOccurrenceRow,
  excerpt?: GraphSourceExcerpt,
) {
  if (edge.occurrenceIds.includes(occurrence.id)) return;
  edge.occurrenceIds.push(occurrence.id);
  edge.occurrenceCount = edge.occurrenceIds.length;
  edge.presentations.add(occurrence.presentation);
  if (
    edge.sourceBlocks.length < 3 &&
    !edge.sourceBlocks.includes(occurrence.source_block_id)
  )
    edge.sourceBlocks.push(occurrence.source_block_id);
  if (
    excerpt &&
    edge.sources.length < 3 &&
    !edge.sources.some((item) => item.blockId === excerpt.blockId)
  )
    edge.sources.push(excerpt);
}

export function collectBlock(
  blocks: ReturnType<typeof documentBlocks>,
  blockId?: string,
) {
  if (!blocks) return [];
  type TreeBlock = (typeof blocks)[number];
  const flattened: Array<TreeBlock & { depth: number }> = [];
  const visit = (block: TreeBlock, depth = 0): void => {
    flattened.push({ ...block, depth });
    for (const child of block.children ?? []) visit(child, depth + 1);
  };
  for (const block of blocks) visit(block);
  if (!blockId) return flattened;
  const targetIndex = flattened.findIndex((block) => block.id === blockId);
  if (targetIndex < 0) return [];
  const find = (items: readonly TreeBlock[]): TreeBlock | undefined => {
    for (const item of items) {
      if (item.id === blockId) return item;
      const child = find(item.children ?? []);
      if (child) return child;
    }
    return undefined;
  };
  const target = find(blocks);
  const subtree: Array<TreeBlock & { depth: number }> = [];
  if (target) {
    const visitSubtree = (block: TreeBlock, depth = 0): void => {
      subtree.push({ ...block, depth });
      for (const child of block.children ?? []) visitSubtree(child, depth + 1);
    };
    visitSubtree(target);
  }
  return subtree;
}

export function blockSnippet(
  blocks: ReturnType<typeof documentBlocks>,
  blockId?: string,
) {
  const selected = collectBlock(blocks, blockId);
  return selected
    .map((block) => blockText(block))
    .filter(Boolean)
    .join(" ");
}

export function externalPreview(url: string, userId: string) {
  return externalPreviews.resolve(url, { ownerId: userId });
}

export async function resolveInternal(
  db: TRPCContext["db"],
  scopeId: string,
  target: Extract<ReferenceTarget, { kind: "document" }>,
  accessible?: readonly { icon: string; id: string; name: string }[],
) {
  // Explicit links can cross owned workspaces. Graph discovery remains local.
  const [document] = await db
    .select()
    .from(Document)
    .where(
      and(
        eq(Document.id, target.documentId),
        inArray(
          Document.workspace_id,
          accessible?.map((space) => space.id) ?? [scopeId],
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
  const content = blockSnippet(tree, target.blockId);
  const excerpt = truncate(content, 240);
  const title = page?.title ?? entry?.date ?? "Journal entry";
  const home = accessible?.find((space) => space.id === workspaceId);
  const kind = page ? ("page" as const) : ("journal" as const);
  const entityId = page?.id ?? entry?.id;
  const href = page
    ? `${env.PUBLIC_WEB_URL}/w/${workspaceId}/pages/${page.id}`
    : `${env.PUBLIC_WEB_URL}/w/${workspaceId}/journal/${entry?.date}`;
  return {
    contentUpdatedAt: document.updated_at,
    documentId: document.id,
    entityId,
    excerpt: excerpt.text || "No description yet.",
    href: target.blockId ? `${href}#block=${target.blockId}` : href,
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
