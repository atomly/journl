import {
  alias,
  and,
  asc,
  desc,
  eq,
  gt,
  ilike,
  inArray,
  lt,
  or,
  sql,
} from "@acme/db";
import {
  BlockSearchText,
  Folder,
  JournalEntry,
  Page,
  TreeEdge,
  TreeNode,
} from "@acme/db/schema";
import type { TRPCRouterRecord } from "@trpc/server";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { env } from "~/env";
import { nearbyDates } from "~/lib/journal-date";
import { listWorkspaces, requireWorkspace } from "~/workspaces/server";
import { protectedProcedure } from "../trpc";

import { truncate } from "./reference-api-helpers";

/** The last result of one kind on a page of results. */
const zSearchAfter = z.object({
  documentId: z.uuid(),
  updatedAt: z.string().refine((value) => !Number.isNaN(Date.parse(value))),
});

const ParentNode = alias(TreeNode, "parent_node");

/** Every way someone types a date: 2026-12-18, December 18, Fri, 18 Dec. */
const journalDateText = sql`concat_ws(' | ', ${JournalEntry.date}::text, to_char(${JournalEntry.date}::timestamp, 'FMDay, FMMonth FMDD, YYYY | Dy, Mon FMDD, YYYY | FMDD FMMonth YYYY | FMDD Mon YYYY'))`;

export const referenceSearchProcedures = {
  searchBlocks: protectedProcedure
    .input(
      z.object({
        cursor: z.string().optional(),
        limit: z.number().min(1).max(50).default(20),
        query: z.string().min(1).max(200),
        workspaceId: z.string().min(1).optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const workspaceId = input.workspaceId
        ? await requireWorkspace(ctx.db, ctx.session.user.id, input.workspaceId)
        : ctx.workspaceId;
      let after: { documentId: string; blockId: string } | undefined;
      if (input.cursor) {
        try {
          after = z
            .object({ blockId: z.string(), documentId: z.string() })
            .parse(
              JSON.parse(
                Buffer.from(input.cursor, "base64url").toString("utf8"),
              ),
            );
        } catch {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Invalid cursor",
          });
        }
      }
      const pattern = `%${input.query.replace(/[\\%_]/g, "\\$&")}%`;
      const matches = await ctx.db
        .select({
          blockId: BlockSearchText.block_id,
          documentId: BlockSearchText.document_id,
          snippet: BlockSearchText.search_text,
        })
        .from(BlockSearchText)
        .where(
          and(
            eq(BlockSearchText.workspace_id, workspaceId),
            ilike(BlockSearchText.search_text, pattern),
            after
              ? or(
                  gt(BlockSearchText.document_id, after.documentId),
                  and(
                    eq(BlockSearchText.document_id, after.documentId),
                    gt(BlockSearchText.block_id, after.blockId),
                  ),
                )
              : undefined,
          ),
        )
        .orderBy(BlockSearchText.document_id, BlockSearchText.block_id)
        .limit(input.limit + 1);
      const page = matches.slice(0, input.limit);
      const documentIds = [...new Set(page.map((match) => match.documentId))];
      const [pages, entries] = await Promise.all([
        documentIds.length
          ? ctx.db
              .select({
                documentId: Page.document_id,
                entityId: Page.id,
                title: Page.title,
              })
              .from(Page)
              .where(
                and(
                  eq(Page.workspace_id, workspaceId),
                  inArray(Page.document_id, documentIds),
                ),
              )
          : Promise.resolve([]),
        documentIds.length
          ? ctx.db
              .select({
                documentId: JournalEntry.document_id,
                entityId: JournalEntry.id,
                title: JournalEntry.date,
              })
              .from(JournalEntry)
              .where(
                and(
                  eq(JournalEntry.workspace_id, workspaceId),
                  inArray(JournalEntry.document_id, documentIds),
                ),
              )
          : Promise.resolve([]),
      ]);
      const noteByDocument = new Map<
        string,
        {
          documentId: string;
          entityId: string;
          kind: "page" | "journal";
          title: string;
        }
      >();
      for (const page of pages) {
        noteByDocument.set(page.documentId, { ...page, kind: "page" });
      }
      for (const entry of entries) {
        noteByDocument.set(entry.documentId, { ...entry, kind: "journal" });
      }
      const items = page.flatMap((match) => {
        const note = noteByDocument.get(match.documentId);
        if (!note) return [];
        const snippet = truncate(match.snippet, 160).text;
        const href =
          note.kind === "page"
            ? `${env.PUBLIC_WEB_URL}/w/${workspaceId}/pages/${note.entityId}#block=${match.blockId}`
            : `${env.PUBLIC_WEB_URL}/w/${workspaceId}/journal/${note.title}#block=${match.blockId}`;
        return [
          {
            blockId: match.blockId,
            documentId: match.documentId,
            documentTitle: note.title,
            href,
            kind: note.kind,
            snippet,
          },
        ];
      });
      const last = page.at(-1);
      return {
        items,
        nextCursor:
          matches.length > input.limit && last
            ? Buffer.from(
                JSON.stringify({
                  blockId: last.blockId,
                  documentId: last.documentId,
                }),
              ).toString("base64url")
            : null,
      };
    }),
  searchTargets: protectedProcedure
    .input(
      z.object({
        cursor: z.string().optional(),
        limit: z.number().min(1).max(50).default(20),
        query: z.string().max(200),
        today: z.iso
          .date()
          .optional()
          .describe('The reader\'s date, so that "yesterday" finds an entry.'),
        workspaceId: z
          .string()
          .min(1)
          .optional()
          .describe('A workspace, or "all". The current one if absent.'),
      }),
    )
    .query(async ({ ctx, input }) => {
      const userId = ctx.session.user.id;
      const workspaceIds =
        input.workspaceId === "all"
          ? (await listWorkspaces(ctx.db, userId)).map(({ id }) => id).sort()
          : [
              input.workspaceId
                ? await requireWorkspace(ctx.db, userId, input.workspaceId)
                : ctx.workspaceId,
            ];
      const cursorScope = JSON.stringify({
        limit: input.limit,
        query: input.query,
        today: input.today,
        workspaceIds,
      });
      let pageAfter: z.infer<typeof zSearchAfter> | undefined;
      let journalAfter: z.infer<typeof zSearchAfter> | undefined;
      if (input.cursor) {
        try {
          const cursor = z
            .object({
              journalAfter: zSearchAfter.optional(),
              pageAfter: zSearchAfter.optional(),
              scope: z.literal(cursorScope),
            })
            .parse(
              JSON.parse(
                Buffer.from(input.cursor, "base64url").toString("utf8"),
              ),
            );
          pageAfter = cursor.pageAfter;
          journalAfter = cursor.journalAfter;
        } catch {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Invalid cursor",
          });
        }
      }
      const pattern = input.query
        ? `%${input.query.replace(/[\\%_]/g, "\\$&")}%`
        : "%";
      const days =
        input.today && input.query.trim()
          ? nearbyDates(input.query, input.today).map((day) => day.date)
          : [];
      const pages = await ctx.db
        .select({
          documentId: Page.document_id,
          entityId: Page.id,
          folder: Folder.name,
          title: Page.title,
          updatedAt: Page.updated_at,
          workspaceId: Page.workspace_id,
        })
        .from(Page)
        .leftJoin(
          TreeNode,
          and(
            eq(TreeNode.workspace_id, Page.workspace_id),
            eq(TreeNode.page_id, Page.id),
          ),
        )
        .leftJoin(
          TreeEdge,
          and(
            eq(TreeEdge.workspace_id, Page.workspace_id),
            eq(TreeEdge.node_id, TreeNode.id),
          ),
        )
        .leftJoin(ParentNode, eq(ParentNode.id, TreeEdge.parent_node_id))
        .leftJoin(Folder, eq(Folder.id, ParentNode.folder_id))
        .where(
          and(
            inArray(Page.workspace_id, workspaceIds),
            ilike(Page.title, pattern),
            pageAfter
              ? or(
                  lt(Page.updated_at, pageAfter.updatedAt),
                  and(
                    eq(Page.updated_at, pageAfter.updatedAt),
                    gt(Page.document_id, pageAfter.documentId),
                  ),
                )
              : undefined,
          ),
        )
        .orderBy(desc(Page.updated_at), asc(Page.document_id))
        .limit(input.limit + 1);
      const entries = await ctx.db
        .select({
          date: JournalEntry.date,
          documentId: JournalEntry.document_id,
          entityId: JournalEntry.id,
          updatedAt: JournalEntry.updated_at,
          workspaceId: JournalEntry.workspace_id,
        })
        .from(JournalEntry)
        .where(
          and(
            inArray(JournalEntry.workspace_id, workspaceIds),
            or(
              ilike(journalDateText, pattern),
              days.length ? inArray(JournalEntry.date, days) : undefined,
            ),
            journalAfter
              ? or(
                  lt(JournalEntry.updated_at, journalAfter.updatedAt),
                  and(
                    eq(JournalEntry.updated_at, journalAfter.updatedAt),
                    gt(JournalEntry.document_id, journalAfter.documentId),
                  ),
                )
              : undefined,
          ),
        )
        .orderBy(desc(JournalEntry.updated_at), asc(JournalEntry.document_id))
        .limit(input.limit + 1);
      const items = [
        ...pages.map((page) => ({
          documentId: page.documentId,
          entityId: page.entityId,
          folder: page.folder,
          href: `${env.PUBLIC_WEB_URL}/w/${page.workspaceId}/pages/${page.entityId}`,
          kind: "page" as const,
          title: page.title,
          updatedAt: page.updatedAt,
          workspaceId: page.workspaceId,
        })),
        ...entries.map((entry) => ({
          documentId: entry.documentId,
          entityId: entry.entityId,
          folder: null,
          href: `${env.PUBLIC_WEB_URL}/w/${entry.workspaceId}/journal/${entry.date}`,
          kind: "journal" as const,
          title: entry.date,
          updatedAt: entry.updatedAt,
          workspaceId: entry.workspaceId,
        })),
      ].sort(
        (a, b) =>
          b.updatedAt.localeCompare(a.updatedAt) ||
          a.documentId.localeCompare(b.documentId) ||
          a.kind.localeCompare(b.kind),
      );
      const available = items.slice(0, input.limit + 1);
      const page = available.slice(0, input.limit);
      let nextPageAfter = pageAfter;
      let nextJournalAfter = journalAfter;
      for (const item of page) {
        const position = {
          documentId: item.documentId,
          updatedAt: item.updatedAt,
        };
        if (item.kind === "page") nextPageAfter = position;
        else nextJournalAfter = position;
      }
      const nextCursor =
        available.length > input.limit
          ? Buffer.from(
              JSON.stringify({
                journalAfter: nextJournalAfter,
                pageAfter: nextPageAfter,
                scope: cursorScope,
              }),
            ).toString("base64url")
          : null;
      return { items: page, nextCursor };
    }),
} satisfies TRPCRouterRecord;
