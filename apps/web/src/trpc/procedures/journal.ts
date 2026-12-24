import { and, desc, eq, gt, inArray } from "@acme/db";
import {
  Document,
  DocumentEmbedding,
  JournalEntry,
  Page,
  TreeNode,
  zJournalEntryDate,
} from "@acme/db/schema";
import { documentBlocks, parseBlock } from "@acme/document";
import type { TRPCRouterRecord } from "@trpc/server";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { embedQuery } from "~/ai/embed-query";
import { publishNewName } from "~/documents/mentions";
import { publishDocumentEvent } from "~/documents/publish-event";
import { dispatchExploreRefresh } from "~/explore/dispatch";
import { lockExploreOwner } from "~/explore/refresh";
import { moveJournalEntry } from "~/workspaces/move";
import { readableWorkspaces, zReadFrom } from "~/workspaces/read-from";
import { requireWorkspace } from "~/workspaces/server";
import { saveBlocks } from "../shared/block-transaction";
import { protectedProcedure, usageGuard } from "../trpc";
import {
  type JournalListEntry,
  readEntries,
  reserveDates,
} from "./journal-content";
import { journalFeedProcedures } from "./journal-feed";
import { insertEdgeAtPosition, lockTreeOwner } from "./tree-helpers";

export const journalRouter = {
  ...journalFeedProcedures,
  convertToPage: protectedProcedure
    .input(
      z.object({
        date: zJournalEntryDate,
        documentId: z.uuid(),
        parentNodeId: z.uuid().nullable().default(null),
        title: z.string().trim().min(1).max(255),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const owner = ctx.workspaceId;
      const result = await ctx.db.transaction(async (tx) => {
        await lockTreeOwner(tx, owner);
        await lockExploreOwner(tx, owner);
        const current = await tx.query.JournalEntry.findFirst({
          where: { date: input.date, workspace_id: owner },
        });
        if (current?.document_id !== input.documentId)
          throw new TRPCError({
            code: "CONFLICT",
            message:
              "This entry has changed. Reload it before moving it to a page.",
          });
        const [original] = await tx
          .select({ id: Document.id })
          .from(Document)
          .where(
            and(
              eq(Document.id, current.document_id),
              eq(Document.workspace_id, owner),
            ),
          )
          .for("update");
        if (!original)
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Journal document not found",
          });
        // Transfer the document, rather than copying its blocks. Existing block
        // IDs, children, edges and references continue to identify the writing.
        // Edits still arriving from open tabs follow it to the page.
        const [page] = await tx
          .insert(Page)
          .values({
            document_id: original.id,
            title: input.title,
            updated_at: current.updated_at,
            user_id: ctx.session.user.id,
            workspace_id: owner,
          })
          .returning();
        if (!page)
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Failed to create page",
          });
        const [node] = await tx
          .insert(TreeNode)
          .values({
            node_type: "page",
            page_id: page.id,
            user_id: ctx.session.user.id,
            workspace_id: owner,
          })
          .returning();
        if (!node)
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Failed to add the page to the page tree",
          });
        await insertEdgeAtPosition({
          db: tx,
          nodeId: node.id,
          parentNodeId: input.parentNodeId,
          workspaceId: owner,
        });
        const [replacement] = await tx
          .insert(Document)
          .values({ user_id: ctx.session.user.id, workspace_id: owner })
          .returning();
        if (!replacement)
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Failed to create journal reference",
          });
        await tx
          .update(JournalEntry)
          .set({
            document_id: replacement.id,
            updated_at: replacement.updated_at,
          })
          .where(eq(JournalEntry.id, current.id));
        const reference = parseBlock({
          id: crypto.randomUUID(),
          props: {
            blockId: "",
            documentId: original.id,
            label: input.title,
            targetKind: "document",
            url: `/w/${owner}/pages/${page.id}`,
            version: 1,
          },
          type: "referenceCard",
        });
        await saveBlocks(tx, replacement, [
          {
            args: {
              data: { props: reference.props, type: reference.type },
              id: reference.id,
              parent_id: null,
            },
            type: "block_upsert",
          },
        ]);
        await publishDocumentEvent(tx, {
          documentId: original.id,
          type: "moved",
        });
        await publishNewName(tx, {
          documentId: original.id,
          userId: ctx.session.user.id,
        });
        return { page };
      });
      await dispatchExploreRefresh(owner);
      return result;
    }),
  getBetween: protectedProcedure
    .input(
      z.object({
        from: z
          .string()
          .describe("The start date of the search in ISO 8601 format"),
        readFrom: zReadFrom,
        to: z
          .string()
          .describe("The end date of the search in ISO 8601 format"),
      }),
    )
    .query(async ({ ctx, input }) => {
      const workspaces = await readableWorkspaces(ctx, input.readFrom);
      const entries = await ctx.db.query.JournalEntry.findMany({
        where: {
          date: { gte: input.from, lte: input.to },
          user_id: ctx.session.user.id,
          workspace_id: { in: workspaces.map(({ id }) => id) },
        },
        with: {
          block_edges: true,
          block_nodes: true,
        },
      });

      return entries.map(({ block_nodes, block_edges, ...entry }) => ({
        ...entry,
        blocks: documentBlocks(block_nodes, block_edges),
      }));
    }),
  /** One date, with or without writing. */
  getByDate: protectedProcedure
    .input(z.object({ date: zJournalEntryDate }))
    .query(async ({ ctx, input: { date } }): Promise<JournalListEntry> => {
      const read = () => readEntries(ctx, eq(JournalEntry.date, date));
      const [entry] = await read();
      if (entry) return entry;
      const [empty] = await reserveDates(ctx, [date]);
      if (empty) return empty;
      // Someone started writing in between.
      const [created] = await read();
      return created ?? { date };
    }),
  getRelevantEntries: protectedProcedure
    .use(usageGuard)
    .input(
      z.object({
        limit: z.number().min(1).max(20).default(5),
        query: z.string().max(10000),
        readFrom: zReadFrom,
        threshold: z.number().min(0).max(1).default(0.3),
      }),
    )
    .query(async ({ ctx, input }) => {
      const workspaces = await readableWorkspaces(ctx, input.readFrom);
      try {
        const { sameModel, similarity } = await embedQuery(input.query);

        const distinctMatches = ctx.db
          .selectDistinctOn([DocumentEmbedding.document_id], {
            chunk_markdown_text: DocumentEmbedding.chunk_markdown_text,
            date: JournalEntry.date,
            document_id: DocumentEmbedding.document_id,
            similarity: similarity.as("similarity"),
            workspace_id: DocumentEmbedding.workspace_id,
          })
          .from(DocumentEmbedding)
          .where(
            and(
              sameModel,
              eq(DocumentEmbedding.user_id, ctx.session.user.id),
              inArray(
                DocumentEmbedding.workspace_id,
                workspaces.map(({ id }) => id),
              ),
            ),
          )
          .innerJoin(
            JournalEntry,
            eq(DocumentEmbedding.document_id, JournalEntry.document_id),
          )
          .orderBy(DocumentEmbedding.document_id, desc(similarity))
          .as("distinct_journal_matches");

        const results = await ctx.db
          .select({
            chunk_markdown_text: distinctMatches.chunk_markdown_text,
            date: distinctMatches.date,
            document_id: distinctMatches.document_id,
            similarity: distinctMatches.similarity,
            workspace_id: distinctMatches.workspace_id,
          })
          .from(distinctMatches)
          .where(gt(distinctMatches.similarity, input.threshold))
          .orderBy(desc(distinctMatches.similarity))
          .limit(input.limit);

        return results;
      } catch (error) {
        console.error("Database error in journal.getRelevantEntries:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to fetch similar journal entries",
        });
      }
    }),
  /** Which of the account's workspaces have an entry on a date. */
  getWorkspacesByDate: protectedProcedure
    .input(z.object({ date: zJournalEntryDate }))
    .query(async ({ ctx, input }) => {
      const rows = await ctx.db
        .select({ id: JournalEntry.workspace_id })
        .from(JournalEntry)
        .where(
          and(
            eq(JournalEntry.user_id, ctx.session.user.id),
            eq(JournalEntry.date, input.date),
          ),
        );
      return rows.map((row) => row.id);
    }),
  /** Move an entry to the same date in another workspace. */
  move: protectedProcedure
    .input(
      z.object({
        date: zJournalEntryDate,
        documentId: z.uuid(),
        workspaceId: z.uuid(),
      }),
    )
    .mutation(async ({ ctx, input: { workspaceId, ...entry } }) => {
      const destination = await requireWorkspace(
        ctx.db,
        ctx.session.user.id,
        workspaceId,
      );
      await ctx.db.transaction((tx) =>
        moveJournalEntry(tx, ctx.workspaceId, destination, entry),
      );
      await Promise.all([
        dispatchExploreRefresh(ctx.workspaceId),
        dispatchExploreRefresh(destination),
      ]);
    }),
} satisfies TRPCRouterRecord;
