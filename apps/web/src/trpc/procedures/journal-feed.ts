import { and, asc, eq, gt, gte, lt, lte, type SQL } from "@acme/db";
import { JournalEntry } from "@acme/db/schema";
import type { TRPCRouterRecord } from "@trpc/server";
import { z } from "zod/v4";
import { addDays } from "~/lib/local-date";
import { reserveDates } from "~/model/journal-entry";
import { workspaceProcedure } from "../trpc";
import {
  type JournalContext,
  type JournalListEntry,
  readEntries,
} from "./journal-content";

const HOUR_MS = 60 * 60 * 1000;
/** The furthest ahead of UTC that a time zone can be. */
const MAX_UTC_OFFSET_MS = 14 * HOUR_MS;
/** The furthest behind UTC that a time zone can be. */
const MIN_UTC_OFFSET_MS = -12 * HOUR_MS;
/** A tab that stays open can start this many new days without the server. */
const DAYS_AHEAD = 10;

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

/** The days that are today for someone, now or while a tab stays open. */
function possibleTodays() {
  const earliest = new Date(Date.now() + MIN_UTC_OFFSET_MS)
    .toISOString()
    .slice(0, 10);
  return Array.from({ length: DAYS_AHEAD }, (_, day) => addDays(earliest, day));
}

/** Up to `limit` entries before or after a date, newest first. */
async function readPage(
  ctx: JournalContext,
  dates: SQL,
  limit: number,
  { first = "newest" }: { first?: "newest" | "oldest" } = {},
) {
  const rows = await readEntries(ctx, dates, { first, limit: limit + 1 });
  const entries = rows.slice(0, limit);
  if (first === "oldest") entries.reverse();
  return {
    entries,
    hasMore: rows.length > limit,
    newest: entries[0]?.date ?? null,
    oldest: entries.at(-1)?.date ?? null,
  };
}

/** One row for each date without writing, with a document to start typing in. */
const readEmpty = (ctx: JournalContext, dates: readonly string[]) =>
  reserveDates(
    ctx.db,
    { userId: ctx.session.user.id, workspaceId: ctx.workspaceId },
    dates,
  );

/** Part of the journal, newest first. */
export type JournalFeedPage = {
  entries: JournalListEntry[];
  /**
   * Days without writing that someone can write on at once: the date that was
   * asked for, and each day that can be today. Only the first page has them.
   */
  empty: JournalListEntry[];
  /** Load past this date for newer entries. Null when there are none. */
  newer: string | null;
  /** Load past this date for older entries. Null when there are none. */
  older: string | null;
};

export const journalFeedProcedures = {
  /** The dates with an entry, oldest first. */
  getDates: workspaceProcedure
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
  getFeed: workspaceProcedure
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
    .query(
      async ({
        ctx,
        input: { around, cursor, limit },
      }): Promise<JournalFeedPage> => {
        if (cursor && "after" in cursor) {
          const page = await readPage(
            ctx,
            gt(JournalEntry.date, cursor.after),
            limit,
            { first: "oldest" },
          );
          return {
            empty: [],
            entries: page.entries,
            newer: page.hasMore ? page.newest : null,
            // The page after this one starts from the date that was asked for.
            older: page.oldest ?? addDays(cursor.after, 1),
          };
        }
        if (cursor) {
          const page = await readPage(
            ctx,
            lt(JournalEntry.date, cursor.before),
            limit,
          );
          return {
            empty: [],
            entries: page.entries,
            newer: page.newest ?? addDays(cursor.before, -1),
            older: page.hasMore ? page.oldest : null,
          };
        }
        if (!around) {
          const today = latestToday();
          // Entries for later days stay folded, so only check that they exist.
          const [page, empty, later] = await Promise.all([
            readPage(ctx, lte(JournalEntry.date, today), limit),
            readEmpty(ctx, possibleTodays()),
            ctx.db.query.JournalEntry.findFirst({
              columns: { id: true },
              where: { date: { gt: today }, workspace_id: ctx.workspaceId },
            }),
          ]);
          return {
            empty,
            entries: page.entries,
            newer: later ? today : null,
            older: page.hasMore ? page.oldest : null,
          };
        }
        const [older, newer, empty] = await Promise.all([
          readPage(ctx, lte(JournalEntry.date, around), limit),
          readPage(ctx, gt(JournalEntry.date, around), NEWER_ENTRIES, {
            first: "oldest",
          }),
          readEmpty(ctx, [...new Set([around, ...possibleTodays()])]),
        ]);
        return {
          empty,
          entries: [...newer.entries, ...older.entries],
          newer: newer.hasMore ? newer.newest : null,
          older: older.hasMore ? older.oldest : null,
        };
      },
    ),
} satisfies TRPCRouterRecord;
