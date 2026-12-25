import { and, asc, eq, gte, lte } from "@acme/db";
import { JournalEntry } from "@acme/db/schema";
import type { TRPCRouterRecord } from "@trpc/server";
import { z } from "zod/v4";
import { addDays } from "~/lib/local-date";
import { protectedProcedure, type TRPCContext } from "../trpc";
import { readJournalContent } from "./journal-content";

/** The furthest ahead of UTC that a time zone can be. */
const MAX_UTC_OFFSET_MS = 14 * 60 * 60 * 1000;

/** Newer entries that come with a date, so it does not open at the very top. */
const NEWER_ENTRIES = 3;

/**
 * The newest date that is already today for someone. The server does not know
 * the reader's time zone, so the journal leaves out a day that has not started
 * for them.
 */
export function latestToday() {
  return new Date(Date.now() + MAX_UTC_OFFSET_MS).toISOString().slice(0, 10);
}

type WorkspaceContext = Pick<TRPCContext, "db"> & { workspaceId: string };

/** Up to `limit` entries before or after a date, newest first. */
async function readEntries(
  ctx: WorkspaceContext,
  date: { gt: string } | { lt: string } | { lte: string },
  limit: number,
) {
  const after = "gt" in date;
  const rows = await ctx.db.query.JournalEntry.findMany({
    limit: limit + 1,
    // Read outward from the date, so the limit keeps the closest entries.
    orderBy: { date: after ? "asc" : "desc" },
    where: { date, workspace_id: ctx.workspaceId },
    with: { block_edges: true, block_nodes: true },
  });
  const entries = rows.slice(0, limit).map(readJournalContent);
  if (after) entries.reverse();
  return {
    entries,
    hasMore: rows.length > limit,
    newest: entries[0]?.date ?? null,
    oldest: entries.at(-1)?.date ?? null,
  };
}

export const journalFeedProcedures = {
  /** The dates with an entry, oldest first. */
  getDates: protectedProcedure
    .input(
      z.object({
        from: z.iso.date(),
        limit: z.number().int().min(1).max(100).default(31),
        to: z.iso.date().optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const rows = await ctx.db
        .select({ date: JournalEntry.date })
        .from(JournalEntry)
        .where(
          and(
            eq(JournalEntry.workspace_id, ctx.workspaceId),
            gte(JournalEntry.date, input.from),
            input.to ? lte(JournalEntry.date, input.to) : undefined,
          ),
        )
        .orderBy(asc(JournalEntry.date))
        .limit(input.limit);
      return rows.map((row) => row.date);
    }),
  /**
   * Entries around a date, newest first. More load in both directions.
   *
   * A page holds every entry from its oldest to its newest day. `older` and
   * `newer` are those days when there is more to load past them, and null when
   * there is not. Days in between without an entry are left out.
   */
  getFeed: protectedProcedure
    .input(
      z.object({
        /** The date to start from. Today by default. */
        around: z.iso.date().nullable().default(null),
        cursor: z
          .union([
            z.object({ after: z.iso.date() }),
            z.object({ before: z.iso.date() }),
          ])
          .nullish(),
        limit: z.number().int().min(1).max(30).default(10),
      }),
    )
    .query(async ({ ctx, input: { around, cursor, limit } }) => {
      if (cursor && "after" in cursor) {
        const page = await readEntries(ctx, { gt: cursor.after }, limit);
        return {
          entries: page.entries,
          newer: page.hasMore ? page.newest : null,
          // The page after this one starts from the date that was asked for.
          older: page.oldest ?? addDays(cursor.after, 1),
        };
      }
      if (cursor) {
        const page = await readEntries(ctx, { lt: cursor.before }, limit);
        return {
          entries: page.entries,
          newer: page.newest ?? addDays(cursor.before, -1),
          older: page.hasMore ? page.oldest : null,
        };
      }
      if (!around) {
        const today = latestToday();
        // Entries for later days stay folded, so only check that they exist.
        const [page, later] = await Promise.all([
          readEntries(ctx, { lte: today }, limit),
          ctx.db.query.JournalEntry.findFirst({
            columns: { id: true },
            where: { date: { gt: today }, workspace_id: ctx.workspaceId },
          }),
        ]);
        return {
          entries: page.entries,
          newer: later ? today : null,
          older: page.hasMore ? page.oldest : null,
        };
      }
      const [older, newer] = await Promise.all([
        readEntries(ctx, { lte: around }, limit),
        readEntries(ctx, { gt: around }, NEWER_ENTRIES),
      ]);
      return {
        entries: [...newer.entries, ...older.entries],
        newer: newer.hasMore ? newer.newest : null,
        older: older.hasMore ? older.oldest : null,
      };
    }),
} satisfies TRPCRouterRecord;
