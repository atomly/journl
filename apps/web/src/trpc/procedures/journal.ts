import {
  and,
  between,
  cosineDistance,
  desc,
  eq,
  gt,
  lt,
  lte,
  sql,
} from "@acme/db";
import {
  Document,
  DocumentEmbedding,
  JournalCollaboration,
  JournalEntry,
  Page,
  TreeNode,
  zJournalEntryDate,
} from "@acme/db/schema";
import { documentBlocks, parseBlock } from "@acme/document";
import type { TRPCRouterRecord } from "@trpc/server";
import { TRPCError } from "@trpc/server";
import { embed } from "ai";
import { z } from "zod/v4";
import { model } from "~/ai/providers/openai/embedding";
import { dispatchExploreRefresh } from "~/explore/dispatch";
import { lockExploreOwner } from "~/explore/refresh";
import { startDocumentEmbedding } from "~/workflows/document-embedding";
import {
  saveTransactions,
  zBlockTransactions,
} from "../shared/block-transaction";
import { pageRevisionChannel } from "../shared/page-revisions";
import { protectedProcedure, usageGuard } from "../trpc";
import { readJournalContent } from "./journal-content";
import { insertEdgeAtPosition, lockTreeOwner } from "./tree-helpers";

type JournalContentEntry = JournalEntry & ReturnType<typeof readJournalContent>;

type JournalContentEntries = (
  | { date: string }
  | Exclude<JournalContentEntry, undefined>
)[];

function formatDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getServerTodayKey() {
  return formatDateKey(new Date());
}

export const journalRouter = {
  convertToPage: protectedProcedure
    .input(
      z.object({
        date: zJournalEntryDate,
        documentId: z.uuid(),
        expectedUpdatedAt: z.string(),
        parentNodeId: z.uuid().nullable().default(null),
        title: z.string().trim().min(1).max(255),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const owner = ctx.session.user.id;
      const result = await ctx.db.transaction(async (tx) => {
        await lockTreeOwner(tx, owner);
        await lockExploreOwner(tx, owner);
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtext(${owner}), hashtext(${input.date}))`,
        );
        const current = await tx.query.JournalEntry.findFirst({
          where: and(
            eq(JournalEntry.user_id, owner),
            eq(JournalEntry.date, input.date),
          ),
        });
        if (
          !current ||
          current.document_id !== input.documentId ||
          current.updated_at !== input.expectedUpdatedAt
        )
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
              eq(Document.user_id, owner),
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
        const [page] = await tx
          .insert(Page)
          .values({
            document_id: original.id,
            title: input.title,
            updated_at: current.updated_at,
            user_id: owner,
          })
          .returning();
        if (!page)
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Failed to create page",
          });
        const [node] = await tx
          .insert(TreeNode)
          .values({ node_type: "page", page_id: page.id, user_id: owner })
          .returning();
        if (!node)
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Failed to add page to Library",
          });
        await insertEdgeAtPosition({
          db: tx,
          nodeId: node.id,
          parentNodeId: input.parentNodeId,
          userId: owner,
        });
        const [replacement] = await tx
          .insert(Document)
          .values({ user_id: owner })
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
            url: `/pages/${page.id}`,
            version: 1,
          },
          type: "referenceCard",
        });
        const saved = await saveTransactions(
          { ...ctx, db: tx },
          {
            document_id: replacement.id,
            expected_updated_at: replacement.updated_at,
            transactions: [
              {
                args: {
                  data: { props: reference.props, type: reference.type },
                  id: reference.id,
                  parent_id: null,
                },
                type: "block_upsert",
              },
            ],
          },
        );
        const [entry] = await tx
          .update(JournalEntry)
          .set({ updated_at: saved.updatedAt })
          .where(eq(JournalEntry.id, current.id))
          .returning();
        if (!entry)
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Failed to update journal",
          });
        const [retired] = await tx
          .delete(JournalCollaboration)
          .where(
            and(
              eq(JournalCollaboration.user_id, owner),
              eq(JournalCollaboration.date, input.date),
            ),
          )
          .returning({ id: JournalCollaboration.id });
        if (retired)
          await tx.execute(
            sql`select pg_notify(${pageRevisionChannel},${"journal:" + retired.id})`,
          );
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
        where: and(
          eq(JournalEntry.user_id, ctx.session.user.id),
          between(JournalEntry.date, input.from, input.to),
        ),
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
          where: and(
            eq(JournalEntry.date, input.date),
            eq(JournalEntry.user_id, ctx.session.user.id),
          ),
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
        const todayKey = getServerTodayKey();

        const results = await ctx.db.query.JournalEntry.findMany({
          limit: input.limit + 1,
          orderBy: desc(JournalEntry.date),
          where: and(
            eq(JournalEntry.user_id, ctx.session.user.id),
            input.cursor
              ? lt(JournalEntry.date, input.cursor)
              : lte(JournalEntry.date, todayKey),
          ),
          with: {
            block_edges: true,
            block_nodes: true,
          },
        });

        const hasMore = results.length > input.limit;
        const pageResults = hasMore ? results.slice(0, input.limit) : results;

        const timeline: JournalContentEntries =
          pageResults.map(readJournalContent);

        if (!input.cursor && todayKey) {
          const hasToday = timeline.some((entry) => entry.date === todayKey);
          if (!hasToday) {
            timeline.unshift({ date: todayKey });
          }
        }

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
          model,
          value: input.query,
        });

        const embeddingSimilarity = sql<number>`1 - (${cosineDistance(DocumentEmbedding.vector, embedding)})`;

        const distinctMatches = ctx.db
          .selectDistinctOn([DocumentEmbedding.document_id], {
            chunk_markdown_text: DocumentEmbedding.chunk_markdown_text,
            date: JournalEntry.date,
            document_id: DocumentEmbedding.document_id,
            similarity: embeddingSimilarity.as("similarity"),
          })
          .from(DocumentEmbedding)
          .where(eq(DocumentEmbedding.user_id, ctx.session.user.id))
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
          .describe("The cursor to start the search from, 0 is today"),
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
        const startDate = input.cursor ? new Date(input.cursor) : new Date();
        startDate.setHours(0, 0, 0, 0);

        // Given a limit of 7 days, 1 page will be equivalent to 7 days going backward from today
        const from = new Date(startDate);
        const to = new Date(from);
        to.setDate(to.getDate() - (input.limit - 1)); // Subtract (limit - 1) to get exactly 'limit' days
        to.setHours(0, 0, 0, 0); // Start of day
        const fromKey = formatDateKey(from);
        const toKey = formatDateKey(to);

        const results = await ctx.db.query.JournalEntry.findMany({
          orderBy: JournalEntry.date,
          where: and(
            eq(JournalEntry.user_id, ctx.session.user.id),
            between(JournalEntry.date, toKey, fromKey),
          ),
          with: {
            block_edges: true,
            block_nodes: true,
          },
        });

        const entriesByDate = new Map(
          results.map((entry) => {
            return [entry.date, readJournalContent(entry)];
          }),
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
  saveTransactions: protectedProcedure
    .input(
      zBlockTransactions.extend({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        document_id: z.uuid().nullable(),
        expected_updated_at: z.string().nullable(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      try {
        const result = await ctx.db.transaction(async (tx) => {
          await lockExploreOwner(tx, ctx.session.user.id);
          // Serialize creation and retries for a date, including when no row exists yet.
          await tx.execute(
            sql`select pg_advisory_xact_lock(hashtext(${ctx.session.user.id}), hashtext(${input.date}))`,
          );
          if (
            await tx.query.JournalCollaboration.findFirst({
              columns: { id: true },
              where: and(
                eq(JournalCollaboration.user_id, ctx.session.user.id),
                eq(JournalCollaboration.date, input.date),
              ),
            })
          )
            throw new TRPCError({
              code: "CONFLICT",
              message:
                "This journal entry now uses collaboration. Reopen it before saving.",
            });
          const current = await tx.query.JournalEntry.findFirst({
            where: and(
              eq(JournalEntry.user_id, ctx.session.user.id),
              eq(JournalEntry.date, input.date),
            ),
          });
          if ((current?.updated_at ?? null) !== input.expected_updated_at) {
            throw new TRPCError({
              code: "CONFLICT",
              message: "This entry has changed since it was loaded.",
            });
          }
          if (input.document_id && current?.document_id !== input.document_id) {
            throw new TRPCError({
              code: "NOT_FOUND",
              message: "Journal entry not found",
            });
          }
          let documentId = input.document_id;
          let expectedUpdatedAt = input.expected_updated_at;

          if (!documentId) {
            const [document] = await tx
              .insert(Document)
              .values({
                user_id: ctx.session.user.id,
              })
              .returning();

            if (!document) {
              throw new TRPCError({
                code: "INTERNAL_SERVER_ERROR",
                message: "Failed to create document",
              });
            }

            documentId = document.id;

            const [entry] = await tx
              .insert(JournalEntry)
              .values({
                date: input.date,
                document_id: document.id,
                user_id: ctx.session.user.id,
              })
              .returning();

            expectedUpdatedAt = entry?.updated_at ?? null;
            if (!entry) {
              throw new TRPCError({
                code: "INTERNAL_SERVER_ERROR",
                message: "Failed to create journal entry",
              });
            }
          }

          const document = await saveTransactions(
            { ...ctx, db: tx },
            {
              ...input,
              document_id: documentId,
              expected_updated_at: expectedUpdatedAt,
            },
          );

          const [saved] = await tx
            .update(JournalEntry)
            .set({
              updated_at: document.updatedAt,
            })
            .where(
              and(
                eq(JournalEntry.document_id, documentId),
                eq(JournalEntry.user_id, ctx.session.user.id),
              ),
            )
            .returning();
          if (!saved)
            throw new TRPCError({
              code: "NOT_FOUND",
              message: "Journal entry not found",
            });
          return { document, saved };
        });
        try {
          await startDocumentEmbedding({
            documentId: result.document.id,
            documentUpdatedAt: result.document.updatedAt,
            userId: ctx.session.user.id,
          });
        } catch (error) {
          console.error("Failed to start document embedding workflow", {
            documentId: result.document.id,
            error,
          });
        }
        await dispatchExploreRefresh(ctx.session.user.id);
        return result.saved;
      } catch (error) {
        if (error instanceof TRPCError) {
          throw error;
        }
        console.error("Database error in journal.saveTransactions:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to update journal entry",
        });
      }
    }),
} satisfies TRPCRouterRecord;
