import {
  and,
  cosineDistance,
  desc,
  eq,
  gt,
  gte,
  inArray,
  lt,
  lte,
  type SQL,
  sql,
} from "@acme/db";
import {
  Document,
  DocumentCollaboration,
  DocumentEmbedding,
  JournalEntry,
  JournalReservation,
  Page,
  TreeNode,
  zJournalEntryDate,
} from "@acme/db/schema";
import { documentBlocks, parseBlock } from "@acme/document";
import type { TRPCRouterRecord } from "@trpc/server";
import { TRPCError } from "@trpc/server";
import { embed } from "ai";
import { z } from "zod/v4";
import { models } from "~/ai/models";
import { canEditDocument } from "~/documents/access";
import { openDocument } from "~/documents/collaboration";
import { publishDocumentEvent } from "~/documents/publish-event";
import { dispatchExploreRefresh } from "~/explore/dispatch";
import { lockExploreOwner } from "~/explore/refresh";
import { moveJournalEntry } from "~/workspaces/move";
import { requireWorkspace, workspaceOwner } from "~/workspaces/server";
import { saveBlocks } from "../shared/block-transaction";
import { editProcedure } from "../shared/edit-procedure";
import { protectedProcedure, type TRPCContext, usageGuard } from "../trpc";
import { readJournalContent } from "./journal-content";
import { insertEdgeAtPosition, lockTreeOwner } from "./tree-helpers";

type JournalContentEntries = (
  | { date: string; document_id?: string }
  | Awaited<ReturnType<typeof readJournalContent>>
)[];

type WorkspaceContext = Pick<TRPCContext, "db"> & {
  session: { user: { id: string } };
  workspaceId: string;
};

/** Read only the shared state. Block rows are needed once, on the first open. */
function feedRows(ctx: WorkspaceContext, dates: SQL | undefined) {
  return ctx.db
    .select({
      date: JournalEntry.date,
      document_id: JournalEntry.document_id,
      initial: {
        documentId: DocumentCollaboration.document_id,
        guardedRevision: DocumentCollaboration.structure_revision,
        revision: DocumentCollaboration.revision,
        state: DocumentCollaboration.state,
      },
    })
    .from(JournalEntry)
    .innerJoin(Document, eq(Document.id, JournalEntry.document_id))
    .leftJoin(
      DocumentCollaboration,
      eq(DocumentCollaboration.document_id, Document.id),
    )
    .where(
      and(
        eq(JournalEntry.workspace_id, ctx.workspaceId),
        canEditDocument(ctx.session.user.id),
        dates,
      ),
    )
    .orderBy(desc(JournalEntry.date));
}

function loadEntries(
  ctx: TRPCContext,
  rows: Awaited<ReturnType<typeof feedRows>>,
) {
  return Promise.all(
    rows.map((row) => readJournalContent(row, (id) => openDocument(ctx, id))),
  );
}

function formatDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** The furthest ahead of UTC that a time zone can be. */
const MAX_UTC_OFFSET_MS = 14 * 60 * 60 * 1000;

/**
 * The newest date that is already today for someone. The server does not know
 * the reader's time zone, so it sends up to this date and the journal feed
 * leaves out a day that has not started for them.
 */
function getLatestTodayKey() {
  return new Date(Date.now() + MAX_UTC_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * Find or create the document that an empty date will use.
 *
 * @param proposed - The ID a browser already shows for the date. It is used if
 *   the date has no reservation and no document has that ID yet.
 */
async function reserveDocument(
  tx: TRPCContext["db"],
  owner: string,
  date: string,
  proposed?: string,
) {
  const [reserved] = await tx
    .select({ documentId: JournalReservation.document_id })
    .from(JournalReservation)
    .where(
      and(
        eq(JournalReservation.workspace_id, owner),
        eq(JournalReservation.date, date),
      ),
    );
  if (reserved) return reserved.documentId;
  const home = { user_id: workspaceOwner(owner), workspace_id: owner };
  const [taken] = proposed
    ? await tx
        .insert(Document)
        .values({ ...home, id: proposed })
        .onConflictDoNothing()
        .returning({ id: Document.id })
    : [];
  // An ID in use, by anyone, is never reused. The browser carries its edits over.
  const [document] = taken
    ? [taken]
    : await tx.insert(Document).values(home).returning({ id: Document.id });
  if (!document)
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Failed to create document",
    });
  await tx.insert(JournalReservation).values({
    date,
    document_id: document.id,
    user_id: workspaceOwner(owner),
    workspace_id: owner,
  });
  return document.id;
}

export const journalRouter = {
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
        const entry = await tx.query.JournalEntry.findFirst({
          where: { id: current.id },
        });
        if (!entry)
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Failed to update journal",
          });
        await publishDocumentEvent(tx, {
          documentId: original.id,
          type: "moved",
        });
        return { entry: { ...entry, blocks: [reference] }, page };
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
        to: z
          .string()
          .describe("The end date of the search in ISO 8601 format"),
      }),
    )
    .query(async ({ ctx, input }) => {
      const entries = await ctx.db.query.JournalEntry.findMany({
        where: {
          date: { gte: input.from, lte: input.to },
          user_id: ctx.session.user.id,
          workspace_id: { in: ctx.readWorkspaceIds ?? [ctx.workspaceId] },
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
  getByDate: protectedProcedure
    .input(
      z.object({
        date: zJournalEntryDate,
      }),
    )
    .query(async ({ ctx, input }) => {
      try {
        const result = await ctx.db.query.JournalEntry.findFirst({
          where: { date: input.date, workspace_id: ctx.workspaceId },
          with: {
            block_edges: true,
            block_nodes: true,
          },
        });

        if (!result) {
          return {
            date: input.date,
          };
        }

        const { block_nodes, block_edges, ...entry } = result;

        return {
          ...entry,
          blocks: documentBlocks(block_nodes, block_edges),
        };
      } catch (error) {
        if (error instanceof TRPCError) {
          throw error;
        }
        console.error("Database error in journal.getByDate:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to fetch journal entry",
        });
      }
    }),
  getEntries: protectedProcedure
    .input(
      z.object({
        cursor: z
          .string()
          .nullable()
          .default(null)
          .describe("The cursor to start the search from, null is newest"),
        limit: z
          .number()
          .min(1)
          .max(30)
          .default(10)
          .describe("The number of entries to return per page"),
      }),
    )
    .query(async ({ ctx, input }) => {
      try {
        const results = await feedRows(
          ctx,
          input.cursor
            ? lt(JournalEntry.date, input.cursor)
            : lte(JournalEntry.date, getLatestTodayKey()),
        ).limit(input.limit + 1);

        const hasMore = results.length > input.limit;
        const pageResults = hasMore ? results.slice(0, input.limit) : results;

        const timeline: JournalContentEntries = await loadEntries(
          ctx,
          pageResults,
        );

        const nextPage = hasMore
          ? (pageResults[pageResults.length - 1]?.date ?? null)
          : null;

        return {
          nextPage,
          timeline,
        };
      } catch (error) {
        console.error("Database error in journal.getEntries:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to fetch journal entries",
        });
      }
    }),
  getRelevantEntries: protectedProcedure
    .use(usageGuard)
    .input(
      z.object({
        limit: z.number().min(1).max(20).default(5),
        query: z.string().max(10000),
        threshold: z.number().min(0).max(1).default(0.3),
      }),
    )
    .query(async ({ ctx, input }) => {
      try {
        const { embedding } = await embed({
          model: models.embedding,
          value: input.query,
        });

        const embeddingSimilarity = sql<number>`1 - (${cosineDistance(DocumentEmbedding.vector, embedding)})`;

        const distinctMatches = ctx.db
          .selectDistinctOn([DocumentEmbedding.document_id], {
            chunk_markdown_text: DocumentEmbedding.chunk_markdown_text,
            date: JournalEntry.date,
            document_id: DocumentEmbedding.document_id,
            similarity: embeddingSimilarity.as("similarity"),
            workspace_id: DocumentEmbedding.workspace_id,
          })
          .from(DocumentEmbedding)
          .where(
            and(
              eq(DocumentEmbedding.user_id, ctx.session.user.id),
              inArray(
                DocumentEmbedding.workspace_id,
                ctx.readWorkspaceIds ?? [ctx.workspaceId],
              ),
            ),
          )
          .innerJoin(
            JournalEntry,
            eq(DocumentEmbedding.document_id, JournalEntry.document_id),
          )
          .orderBy(DocumentEmbedding.document_id, desc(embeddingSimilarity))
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
  getTimeline: protectedProcedure
    .input(
      z.object({
        cursor: z
          .number()
          .default(0)
          .describe("The cursor to start the search from, 0 is newest"),
        limit: z
          .number()
          .min(1)
          .max(30)
          .default(7)
          .describe("The number of days to search for, 7 is a week"),
      }),
    )
    .query(async ({ ctx, input }) => {
      try {
        const startDate = new Date(
          input.cursor || `${getLatestTodayKey()}T00:00:00`,
        );
        startDate.setHours(0, 0, 0, 0);

        // Given a limit of 7 days, 1 page will be equivalent to 7 days going backward from today
        const from = new Date(startDate);
        const to = new Date(from);
        to.setDate(to.getDate() - (input.limit - 1)); // Subtract (limit - 1) to get exactly 'limit' days
        to.setHours(0, 0, 0, 0); // Start of day
        const fromKey = formatDateKey(from);
        const toKey = formatDateKey(to);

        const results = await feedRows(
          ctx,
          and(gte(JournalEntry.date, toKey), lte(JournalEntry.date, fromKey)),
        );
        const entries = await loadEntries(ctx, results);
        const entriesByDate = new Map(
          entries.map((entry) => [entry.date, entry]),
        );

        // Generate all dates in the range and fill missing days with placeholders
        // Start from the newest date and work backwards for descending order
        const timeline: JournalContentEntries = [];
        const currentDate = new Date(from);
        const endDate = new Date(to);

        while (currentDate >= endDate) {
          const dateKey = formatDateKey(currentDate);

          if (!dateKey) continue;

          const entry = entriesByDate.get(dateKey);

          if (entry) {
            // Use actual entry
            timeline.push(entry);
          } else {
            // Create placeholder entry
            timeline.push({
              date: dateKey,
            });
          }

          // Move to previous day
          currentDate.setDate(currentDate.getDate() - 1);
        }

        // Calculate next page cursor: continue from where this page ends
        // If current page is July 8th to July 2nd, next page should start July 1st
        const nextPageDate = new Date(from);
        nextPageDate.setDate(nextPageDate.getDate() - input.limit);

        return {
          nextPage: nextPageDate.getTime(),
          timeline,
        };
      } catch (error) {
        console.error("Database error in journal.getTimeline:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to fetch journal entries",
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
        workspaceId: z.string().min(1),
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
  /**
   * Open a date for editing and return its document with the saved state.
   *
   * An empty date gets a reserved document, so several tabs can edit it
   * together. It is listed as an entry only after the first write.
   */
  open: editProcedure
    .input(
      z.object({
        date: z.iso.date(),
        known: z
          .object({
            documentId: z.uuid(),
            revision: z.number().int().nonnegative(),
          })
          .optional(),
        /** A new document ID the browser already shows, for an empty date. */
        propose: z.uuid().optional(),
      }),
    )
    .mutation(async ({ ctx, input: { date, known, propose } }) => {
      const owner = ctx.workspaceId;
      // A feed or cached snapshot can be stale, including after conversion to a page.
      // Resolve the date under the current owner before trusting the client's cursor.
      const [entry] = await ctx.db
        .select({
          documentId: JournalEntry.document_id,
          guardedRevision: DocumentCollaboration.structure_revision,
          revision: DocumentCollaboration.revision,
        })
        .from(JournalEntry)
        .innerJoin(Document, eq(Document.id, JournalEntry.document_id))
        .leftJoin(
          DocumentCollaboration,
          eq(DocumentCollaboration.document_id, Document.id),
        )
        .where(
          and(
            eq(JournalEntry.date, date),
            eq(JournalEntry.workspace_id, owner),
            canEditDocument(ctx.session.user.id),
          ),
        );
      if (entry) {
        if (
          known?.documentId === entry.documentId &&
          known.revision === entry.revision &&
          entry.guardedRevision !== null
        )
          return {
            documentId: entry.documentId,
            guardedRevision: entry.guardedRevision,
            persisted: true,
            revision: known.revision,
            state: null,
          };
        return {
          ...(await openDocument(ctx, entry.documentId)),
          persisted: true,
        };
      }
      return ctx.db.transaction(async (tx) => {
        // First writes take the same lock, so the date cannot gain an entry here.
        await lockExploreOwner(tx, owner);
        const created = await tx.query.JournalEntry.findFirst({
          columns: { document_id: true },
          where: { date, workspace_id: owner },
        });
        const documentId =
          created?.document_id ??
          (await reserveDocument(tx, owner, date, propose));
        return {
          ...(await openDocument({ ...ctx, db: tx }, documentId)),
          persisted: Boolean(created),
        };
      });
    }),
} satisfies TRPCRouterRecord;
