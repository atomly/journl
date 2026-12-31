import { and, eq, inArray } from "@acme/db";
import {
  BlockNode,
  Document,
  DocumentReference,
  JournalEntry,
  Page,
} from "@acme/db/schema";
import type { ReferenceTarget } from "@acme/references";
import type { TRPCRouterRecord } from "@trpc/server";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { env } from "~/env";
import { readableWorkspaces, zReadFrom } from "~/model/workspace";
import { readMentionedNames } from "~/references/mentioned-names";
import { blockText, truncate } from "~/references/note-text";
import { externalPreview, resolveInternal } from "~/references/resolve-target";
import { workspaceProcedure } from "../trpc";

export const referenceNeighborsProcedures = {
  queryNeighbors: workspaceProcedure
    .input(
      z.object({
        blockId: z.uuid().optional(),
        cursor: z.string().optional(),
        direction: z.enum(["incoming", "outgoing", "both"]).default("both"),
        documentId: z.uuid(),
        limit: z.number().min(1).max(20).default(10),
        readFrom: zReadFrom,
      }),
    )
    .query(async ({ ctx, input }) => {
      const workspaces = await readableWorkspaces(ctx, input.readFrom);
      const workspaceIds = workspaces.map(({ id }) => id);
      const [seed] = await ctx.db
        .select({ id: Document.id })
        .from(Document)
        .where(
          and(
            eq(Document.id, input.documentId),
            inArray(Document.workspace_id, workspaceIds),
          ),
        )
        .limit(1);
      if (!seed) throw new TRPCError({ code: "NOT_FOUND" });
      const cursorScope = `${input.documentId}|${input.blockId ?? ""}|${input.direction}`;
      let cursorKey: string | undefined;
      if (input.cursor) {
        try {
          const cursor = z
            .object({ key: z.string(), scope: z.literal(cursorScope) })
            .parse(
              JSON.parse(
                Buffer.from(input.cursor, "base64url").toString("utf8"),
              ),
            );
          cursorKey = cursor.key;
        } catch {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Invalid cursor",
          });
        }
      }
      const [outgoing, incoming] = await Promise.all([
        input.direction === "incoming"
          ? Promise.resolve([])
          : ctx.db
              .select()
              .from(DocumentReference)
              .where(
                and(
                  inArray(DocumentReference.workspace_id, workspaceIds),
                  eq(DocumentReference.source_document_id, input.documentId),
                  input.blockId
                    ? eq(DocumentReference.source_block_id, input.blockId)
                    : undefined,
                ),
              )
              .limit(1000),
        input.direction === "outgoing"
          ? Promise.resolve([])
          : ctx.db
              .select()
              .from(DocumentReference)
              .where(
                and(
                  inArray(DocumentReference.workspace_id, workspaceIds),
                  eq(DocumentReference.target_document_id, input.documentId),
                  input.blockId
                    ? eq(DocumentReference.target_block_id, input.blockId)
                    : undefined,
                ),
              )
              .limit(1000),
      ]);
      type NeighborGroup = {
        key: string;
        target: ReferenceTarget;
        directions: Set<"incoming" | "outgoing">;
        occurrences: (typeof DocumentReference.$inferSelect)[];
      };
      const neighbors = new Map<string, NeighborGroup>();
      for (const occurrence of outgoing) {
        const target: ReferenceTarget | null =
          occurrence.target_kind === "document" && occurrence.target_document_id
            ? {
                documentId: occurrence.target_document_id,
                kind: "document",
                ...(occurrence.target_block_id
                  ? { blockId: occurrence.target_block_id }
                  : {}),
              }
            : occurrence.target_kind === "external" && occurrence.target_url
              ? { kind: "external", url: occurrence.target_url }
              : null;
        if (!target) continue;
        const key =
          target.kind === "document"
            ? `document:${target.documentId}`
            : occurrence.target_key;
        if (key === `document:${input.documentId}`) continue;
        const group = neighbors.get(key) ?? {
          directions: new Set(),
          key,
          occurrences: [],
          target,
        };
        group.directions.add("outgoing");
        group.occurrences.push(occurrence);
        neighbors.set(key, group);
      }
      for (const occurrence of incoming) {
        if (occurrence.source_document_id === input.documentId) continue;
        const key = `document:${occurrence.source_document_id}`;
        const group = neighbors.get(key) ?? {
          directions: new Set(),
          key,
          occurrences: [],
          target: {
            documentId: occurrence.source_document_id,
            kind: "document",
          },
        };
        group.directions.add("incoming");
        group.occurrences.push(occurrence);
        neighbors.set(key, group);
      }
      const ordered = [...neighbors.values()].sort((a, b) =>
        a.key.localeCompare(b.key),
      );
      const afterCursor = ordered.filter(
        (neighbor) => !cursorKey || neighbor.key > cursorKey,
      );
      const selected = afterCursor.slice(0, input.limit);
      const sourceDocumentIds = [
        ...new Set(
          selected.flatMap((item) =>
            item.occurrences.map((occurrence) => occurrence.source_document_id),
          ),
        ),
      ];
      const [sourcePages, sourceEntries, sourceBlocks] = await Promise.all([
        sourceDocumentIds.length
          ? ctx.db
              .select({
                documentId: Page.document_id,
                id: Page.id,
                title: Page.title,
                workspaceId: Page.workspace_id,
              })
              .from(Page)
              .where(
                and(
                  inArray(Page.workspace_id, workspaceIds),
                  inArray(Page.document_id, sourceDocumentIds),
                ),
              )
          : Promise.resolve([]),
        sourceDocumentIds.length
          ? ctx.db
              .select({
                date: JournalEntry.date,
                documentId: JournalEntry.document_id,
                workspaceId: JournalEntry.workspace_id,
              })
              .from(JournalEntry)
              .where(
                and(
                  inArray(JournalEntry.workspace_id, workspaceIds),
                  inArray(JournalEntry.document_id, sourceDocumentIds),
                ),
              )
          : Promise.resolve([]),
        sourceDocumentIds.length
          ? ctx.db
              .select()
              .from(BlockNode)
              .where(
                and(
                  inArray(BlockNode.workspace_id, workspaceIds),
                  inArray(BlockNode.document_id, sourceDocumentIds),
                ),
              )
          : Promise.resolve([]),
      ]);
      const sourceMeta = new Map<
        string,
        { href: string; title: string; kind: "page" | "journal" }
      >();
      for (const page of sourcePages)
        sourceMeta.set(page.documentId, {
          href: `${env.PUBLIC_WEB_URL}/w/${page.workspaceId}/pages/${page.id}`,
          kind: "page",
          title: page.title,
        });
      for (const entry of sourceEntries)
        sourceMeta.set(entry.documentId, {
          href: `${env.PUBLIC_WEB_URL}/w/${entry.workspaceId}/journal/${entry.date}`,
          kind: "journal",
          title: entry.date,
        });
      const names = await readMentionedNames(ctx.db, sourceBlocks, workspaces);
      const blockById = new Map(sourceBlocks.map((block) => [block.id, block]));
      const resultNeighbors = await Promise.all(
        selected.map(async (group) => {
          const preview =
            group.target.kind === "external"
              ? await externalPreview(group.target.url, ctx.workspaceId)
              : await resolveInternal(
                  ctx.db,
                  ctx.workspaceId,
                  group.target,
                  workspaces,
                );
          const occurrences = group.occurrences
            .slice(0, 3)
            .flatMap((occurrence) => {
              const source = sourceMeta.get(occurrence.source_document_id);
              if (!source) return [];
              return [
                {
                  presentation: occurrence.presentation,
                  snippet: truncate(
                    blockText(
                      blockById.get(occurrence.source_block_id)?.data,
                      names,
                    ),
                    160,
                  ).text,
                  sourceBlockId: occurrence.source_block_id,
                  sourceDocumentId: occurrence.source_document_id,
                  sourceHref: `${source.href}#block=${occurrence.source_block_id}`,
                  sourceKind: source.kind,
                  sourceTitle: source.title,
                  target: group.target,
                  targetPreview: preview,
                },
              ];
            });
          return {
            directions: [...group.directions],
            key: group.key,
            occurrences,
            preview,
            target: group.target,
          };
        }),
      );
      let bounded = resultNeighbors;
      let truncated = afterCursor.length > input.limit;
      while (
        bounded.length > 0 &&
        Buffer.byteLength(JSON.stringify(bounded), "utf8") > 16 * 1024
      ) {
        bounded = bounded.slice(0, -1);
        truncated = true;
      }
      const last = bounded.at(-1)?.key;
      return {
        neighbors: bounded,
        nextCursor:
          truncated && last
            ? Buffer.from(
                JSON.stringify({ key: last, scope: cursorScope }),
              ).toString("base64url")
            : null,
        seed: await resolveInternal(
          ctx.db,
          ctx.workspaceId,
          { documentId: input.documentId, kind: "document" },
          workspaces,
        ),
        truncated,
      };
    }),
} satisfies TRPCRouterRecord;
