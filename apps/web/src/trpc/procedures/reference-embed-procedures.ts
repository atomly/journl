import { and, eq, inArray } from "@acme/db";
import { BlockEdge, BlockNode, JournalEntry, Page } from "@acme/db/schema";
import { documentBlocks } from "@acme/document";
import type {
  ReferenceEmbedBlock,
  ReferenceEmbedResult,
  ReferenceTarget,
} from "@acme/references";
import type { TRPCRouterRecord } from "@trpc/server";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { env } from "~/env";
import { listWorkspaces } from "~/model/workspace";
import { readKnownReferences } from "~/references/known-references";
import { collectBlock } from "~/references/note-text";
import {
  classifyInternalUrl,
  getTargetKey,
  normalizeExternalUrl,
} from "~/references/reference-utils";
import {
  externalPreview,
  resolveInternal,
  zTarget,
} from "~/references/resolve-target";
import { workspaceProcedure } from "../trpc";

/** How many blocks of each target were already sent, and of which version. */
const zOffsets = z.record(
  z.string(),
  z.object({ offset: z.number(), version: z.string() }),
);

export const referenceEmbedProcedures = {
  getEmbedContent: workspaceProcedure
    .input(
      z.object({
        cursor: z.string().optional(),
        targets: z
          .array(
            z.object({ blockId: z.uuid().optional(), documentId: z.uuid() }),
          )
          .min(1)
          .max(10),
      }),
    )
    .query(async ({ ctx, input }) => {
      const spaces = await listWorkspaces(ctx.db, ctx.session.user.id);
      const targets = input.targets.map((target) => ({
        kind: "document" as const,
        ...target,
      }));
      const signature = targets.map((target) => getTargetKey(target)).join("|");
      let savedOffsets: z.infer<typeof zOffsets> = {};
      if (input.cursor) {
        try {
          const cursor = z
            .object({ offsets: zOffsets, signature: z.literal(signature) })
            .parse(
              JSON.parse(
                Buffer.from(input.cursor, "base64url").toString("utf8"),
              ),
            );
          savedOffsets = cursor.offsets;
        } catch {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Invalid cursor",
          });
        }
      }
      const results: (ReferenceEmbedResult & { target: ReferenceTarget })[] =
        [];
      const offsets: z.infer<typeof zOffsets> = {};
      let totalBlocks = 0;
      let totalBytes = 0;
      let truncated = false;
      for (const target of targets) {
        const key = getTargetKey(target);
        if (!key) continue;
        const preview = await resolveInternal(
          ctx.db,
          ctx.workspaceId,
          target,
          spaces,
        );
        if (preview.status !== "ready") {
          results.push({ status: "unavailable", target });
          continue;
        }
        const [blocks, edges, references] = await Promise.all([
          ctx.db
            .select()
            .from(BlockNode)
            .where(
              and(
                eq(BlockNode.workspace_id, preview.workspaceId),
                eq(BlockNode.document_id, target.documentId),
              ),
            ),
          ctx.db
            .select()
            .from(BlockEdge)
            .where(
              and(
                eq(BlockEdge.workspace_id, preview.workspaceId),
                eq(BlockEdge.document_id, target.documentId),
              ),
            ),
          readKnownReferences(ctx.db, {
            documentIds: [target.documentId],
            readerWorkspaceId: ctx.workspaceId,
            userId: ctx.session.user.id,
            workspaceId: preview.workspaceId,
          }),
        ]);
        const tree = documentBlocks(blocks, edges);
        const content = collectBlock(tree, target.blockId);
        const savedOffset = savedOffsets[key];
        const offset =
          savedOffset?.version === preview.contentUpdatedAt
            ? savedOffset.offset
            : 0;
        const selected = content.slice(offset);
        const pageBlocks: ReferenceEmbedBlock[] = [];
        for (const block of selected) {
          if (pageBlocks.length >= 200 || totalBlocks >= 500) {
            truncated = true;
            break;
          }
          const normalized = {
            content: block.content,
            depth: block.depth,
            id: block.id,
            props: block.props,
            type: block.type,
          };
          const bytes = Buffer.byteLength(JSON.stringify(normalized), "utf8");
          if (totalBytes + bytes > 256 * 1024) {
            truncated = true;
            break;
          }
          pageBlocks.push(normalized);
          totalBytes += bytes;
          totalBlocks += 1;
        }
        const nextOffset = offset + pageBlocks.length;
        if (nextOffset < content.length) {
          truncated = true;
          offsets[key] = {
            offset: nextOffset,
            version: preview.contentUpdatedAt,
          };
        }
        results.push({
          blocks: pageBlocks,
          contentUpdatedAt: preview.contentUpdatedAt,
          href: preview.href,
          references: references.get(target.documentId),
          status: "ready",
          target,
          title: preview.title,
          truncated: nextOffset < content.length,
        });
      }
      return {
        items: results,
        nextCursor:
          Object.keys(offsets).length > 0
            ? Buffer.from(JSON.stringify({ offsets, signature })).toString(
                "base64url",
              )
            : null,
        truncated,
      };
    }),
  getPreviews: workspaceProcedure
    .input(z.object({ targets: z.array(zTarget).max(50) }))
    .query(async ({ ctx, input }) => {
      const spaces = await listWorkspaces(ctx.db, ctx.session.user.id);
      return {
        items: await Promise.all(
          input.targets.map(async (target) => ({
            preview:
              target.kind === "external"
                ? await externalPreview(target.url, ctx.workspaceId)
                : await resolveInternal(
                    ctx.db,
                    ctx.workspaceId,
                    target,
                    spaces,
                  ),
            target,
          })),
        ),
      };
    }),
  resolveUrls: workspaceProcedure
    .input(z.object({ urls: z.array(z.string().max(2048)).max(50) }))
    .query(async ({ ctx, input }) => {
      const spaces = await listWorkspaces(ctx.db, ctx.session.user.id);
      const uniqueUrls = [...new Set(input.urls)];
      if (uniqueUrls.length > 50) throw new TRPCError({ code: "BAD_REQUEST" });
      const items = await Promise.all(
        uniqueUrls.map(async (url) => {
          const route = classifyInternalUrl(
            url,
            env.AUTH_TRUSTED_ORIGINS.split(","),
            env.PUBLIC_WEB_URL,
          );
          let target: ReferenceTarget | null = null;
          if (route?.kind === "page") {
            const [page] = await ctx.db
              .select({ documentId: Page.document_id })
              .from(Page)
              .where(
                and(
                  eq(Page.id, route.entityId),
                  inArray(
                    Page.workspace_id,
                    spaces.map((space) => space.id),
                  ),
                ),
              )
              .limit(1);
            if (page)
              target = {
                documentId: page.documentId,
                kind: "document",
                ...(route.blockId ? { blockId: route.blockId } : {}),
              };
          } else if (route?.kind === "journal") {
            const [entry] = await ctx.db
              .select({ documentId: JournalEntry.document_id })
              .from(JournalEntry)
              .where(
                and(
                  eq(JournalEntry.date, route.date),
                  inArray(
                    JournalEntry.workspace_id,
                    spaces.map((space) => space.id),
                  ),
                  eq(JournalEntry.workspace_id, route.workspaceId),
                ),
              )
              .limit(1);
            if (entry)
              target = {
                documentId: entry.documentId,
                kind: "document",
                ...(route.blockId ? { blockId: route.blockId } : {}),
              };
          }
          if (target)
            return {
              preview: await resolveInternal(
                ctx.db,
                ctx.workspaceId,
                target,
                spaces,
              ),
              target,
              url,
            };
          if (!route && /^https?:\/\//i.test(url)) {
            try {
              const external = new URL(url);
              if (!external.username && !external.password) {
                const normalized = normalizeExternalUrl(external.toString());
                if (normalized) {
                  return {
                    preview: await externalPreview(normalized, ctx.workspaceId),
                    target: { kind: "external" as const, url: normalized },
                    url,
                  };
                }
              }
            } catch {
              // Invalid URLs use the unavailable fallback.
            }
          }
          return {
            preview: { status: "unavailable" as const },
            target: null,
            url,
          };
        }),
      );
      return { items };
    }),
} satisfies TRPCRouterRecord;
