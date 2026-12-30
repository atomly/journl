import { and, desc, eq, gt, inArray } from "@acme/db";
import { Document, DocumentEmbedding, Page } from "@acme/db/schema";
import type { TRPCRouterRecord } from "@trpc/server";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { embedQuery } from "~/ai/embed-query";
import { canEditDocument } from "~/documents/access";
import { loadReadableDocument } from "~/documents/document-adapter";
import { maxTitleLength } from "~/documents/protocol";
import { dispatchExploreRefresh } from "~/explore/dispatch";
import { duplicatePage, readPages, renamePage } from "~/model/page";
import { findPlace } from "~/model/tree/read";
import { readableWorkspaces, zReadFrom } from "~/model/workspace";
import { readKnownReferences } from "~/references/known-references";
import { dispatchDocumentEmbedding } from "~/workflows/document-embedding-outbox";
import { editProcedure } from "../shared/edit-procedure";
import {
  authenticatedProcedure,
  usageGuard,
  workspaceProcedure,
} from "../trpc";

export const pagesRouter = {
  duplicate: workspaceProcedure
    .input(z.object({ id: z.uuid() }))
    .mutation(async ({ ctx, input }) => {
      const { workspaceId } = ctx;
      const copy = await ctx.db.transaction((tx) =>
        duplicatePage(
          tx,
          { userId: ctx.session.user.id, workspaceId },
          input.id,
        ),
      );
      await dispatchDocumentEmbedding(copy.document.id);
      await dispatchExploreRefresh(workspaceId);
      return copy;
    }),
  getAll: workspaceProcedure
    .input(z.object({ query: z.string().trim().max(255).default("") }))
    .query(async ({ ctx, input }) => ({
      items: await readPages(ctx.db, ctx.workspaceId, input.query),
    })),
  getById: workspaceProcedure
    .input(z.object({ id: z.uuid() }))
    .query(async ({ ctx, input }) => {
      const page = await ctx.db.query.Page.findFirst({
        where: { id: input.id, workspace_id: ctx.workspaceId },
      });

      if (!page) {
        return null;
      }

      const [document, references, place] = await Promise.all([
        loadReadableDocument(ctx, page.document_id),
        readKnownReferences(ctx.db, {
          documentIds: [page.document_id],
          userId: ctx.session.user.id,
          workspaceId: ctx.workspaceId,
        }),
        findPlace(ctx.db, ctx.workspaceId, { page_id: page.id }),
      ]);

      return {
        ...page,
        /** The saved copy that an editor opens. Null if it can’t be read. */
        document,
        edge_id: place?.edge_id ?? null,
        node_id: place?.node_id ?? null,
        parent_node_id: place?.parent_node_id ?? null,
        /** What the notes that it refers to are called. */
        references: references.get(page.document_id),
      };
    }),
  getRelevantPages: workspaceProcedure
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
            document_id: DocumentEmbedding.document_id,
            page_id: Page.id,
            page_title: Page.title,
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
          .innerJoin(Page, eq(DocumentEmbedding.document_id, Page.document_id))
          .orderBy(DocumentEmbedding.document_id, desc(similarity))
          .as("distinct_page_matches");

        return await ctx.db
          .select({
            chunk_markdown_text: distinctMatches.chunk_markdown_text,
            document_id: distinctMatches.document_id,
            page_id: distinctMatches.page_id,
            page_title: distinctMatches.page_title,
            similarity: distinctMatches.similarity,
            workspace_id: distinctMatches.workspace_id,
          })
          .from(distinctMatches)
          .where(gt(distinctMatches.similarity, input.threshold))
          .orderBy(desc(distinctMatches.similarity))
          .limit(input.limit);
      } catch (error) {
        console.error("Database error in pages.getRelevantPages:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to fetch similar pages",
        });
      }
    }),
  /** The title that a document has. A journal entry has none. */
  getTitle: authenticatedProcedure
    .input(z.object({ documentId: z.uuid() }))
    .query(async ({ ctx, input }) => {
      const [document] = await ctx.db
        .select({
          page: { title: Page.title, updated_at: Page.updated_at },
        })
        .from(Document)
        .leftJoin(Page, eq(Page.document_id, Document.id))
        .where(
          and(
            eq(Document.id, input.documentId),
            canEditDocument(ctx.session.user.id),
          ),
        );
      if (!document) throw new TRPCError({ code: "NOT_FOUND" });
      return document.page;
    }),
  updateTitle: editProcedure
    .input(
      z.object({
        documentId: z.uuid(),
        id: z.uuid(),
        replaces: z.string().max(maxTitleLength),
        title: z.string().max(maxTitleLength),
      }),
    )
    .mutation(async ({ ctx, input: { account, protocol: _, ...rename } }) => {
      const { workspace_id, ...answer } = await ctx.db.transaction((tx) =>
        renamePage(tx, account, rename),
      );
      await dispatchExploreRefresh(workspace_id);
      return answer;
    }),
} satisfies TRPCRouterRecord;
