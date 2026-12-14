import { randomUUID } from "node:crypto";
import { and, eq, gt, isNotNull, lte, sql } from "@acme/db";
import type { DbTransaction } from "@acme/db/client";
import {
  Document,
  DocumentEmbeddingOutbox,
  JournalCollaboration,
  JournalCollaborationCommit,
  JournalEntry,
} from "@acme/db/schema";
import {
  applyDocumentOperations,
  type DocumentOperation,
  documentBlocks,
  parseBlock,
} from "@acme/document";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { documentSaveTransactions } from "~/components/editor/document-save-adapter";
import { lockExploreOwner } from "~/explore/refresh";

import { saveTransactions } from "../shared/block-transaction";
import {
  changedStructure,
  reconcileConcurrentStructure,
} from "../shared/collaboration-structure";
import { pageRevisionChannel } from "../shared/page-revisions";
import { protectedProcedure, type TRPCContext } from "../trpc";

const editor = () => import("@acme/better-editor/engine/collaboration");
const encode = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");
const dateInput = z.object({ date: z.iso.date() });
const target = dateInput.extend({ sessionId: z.uuid() });
const conflict = () =>
  new TRPCError({
    code: "CONFLICT",
    message:
      "This entry changed outside the editing session. Your draft has been kept.",
  });

async function lockDate(tx: DbTransaction, owner: string, date: string) {
  await lockExploreOwner(tx, owner);
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext(${owner}), hashtext(${date}))`,
  );
}
function entryScope(owner: string, date: string) {
  return and(eq(JournalEntry.user_id, owner), eq(JournalEntry.date, date));
}
function sessionScope(owner: string, date: string) {
  return and(
    eq(JournalCollaboration.user_id, owner),
    eq(JournalCollaboration.date, date),
  );
}
type Context = Pick<TRPCContext, "db" | "session">;
type Target = z.infer<typeof target>;
const humanWrite = target.extend({
  base: z.number().int().nonnegative(),
  id: z.uuid(),
  update: z.base64().max(1_400_000),
});
type GeneratedWrite = Target & {
  base: number;
  id: string;
  operations: readonly DocumentOperation[];
};
const journalSession = (owner: string, input: Target) =>
  and(
    sessionScope(owner, input.date),
    eq(JournalCollaboration.id, input.sessionId),
  );

export async function beginJournalWrite(
  ctx: Context,
  input: Target & { id: string; base: number },
) {
  if (!ctx.session) throw new TRPCError({ code: "UNAUTHORIZED" });
  const owner = ctx.session.user.id;
  return ctx.db.transaction(async (tx) => {
    await lockDate(tx, owner, input.date);
    const row = await tx.query.JournalCollaboration.findFirst({
      where: journalSession(owner, input),
    });
    if (!row) throw new TRPCError({ code: "NOT_FOUND" });
    if (row.revision !== input.base) throw conflict();
    const [reserved] = await tx
      .insert(JournalCollaborationCommit)
      .values({
        agent_blocks: [],
        id: input.id,
        revision: -1,
        session_id: row.id,
      })
      .onConflictDoNothing()
      .returning({ id: JournalCollaborationCommit.id });
    if (!reserved)
      throw new TRPCError({
        code: "CONFLICT",
        message: "This writing run already started.",
      });
    const { createCollaborativeDocument } = await editor();
    const doc = createCollaborativeDocument({
      update: Buffer.from(row.state, "base64"),
    });
    try {
      return doc.blocks();
    } finally {
      doc.destroy();
    }
  });
}
function affectedIds(changes: ReturnType<typeof documentSaveTransactions>) {
  return new Set(
    changes.flatMap(({ args }) =>
      "id" in args ? [args.id] : [args.from_id, args.to_id],
    ),
  );
}

export async function commitJournalWrite(
  ctx: Context,
  input: z.infer<typeof humanWrite> | GeneratedWrite,
  signal?: AbortSignal,
) {
  if (!ctx.session) throw new TRPCError({ code: "UNAUTHORIZED" });
  signal?.throwIfAborted();
  const owner = ctx.session.user.id;
  return ctx.db.transaction(async (tx) => {
    await lockDate(tx, owner, input.date);
    const row = await tx.query.JournalCollaboration.findFirst({
      where: and(
        sessionScope(owner, input.date),
        eq(JournalCollaboration.id, input.sessionId),
      ),
    });
    if (!row) throw new TRPCError({ code: "NOT_FOUND" });
    const previous = await tx.query.JournalCollaborationCommit.findFirst({
      columns: { agent_blocks: true, revision: true },
      where: and(
        eq(JournalCollaborationCommit.session_id, row.id),
        eq(JournalCollaborationCommit.id, input.id),
      ),
    });
    const generated = "operations" in input;
    if (previous && (previous.agent_blocks !== null) !== generated)
      throw conflict();
    if (previous && previous.revision >= 0)
      return {
        changed: generated ? Boolean(previous.agent_blocks?.length) : true,
        revision: previous.revision,
        updatedAt: row.source_updated_at,
      };
    if (generated && (previous?.revision !== -1 || row.revision !== input.base))
      throw conflict();
    const entry = await tx.query.JournalEntry.findFirst({
      where: entryScope(owner, input.date),
      with: { block_edges: true, block_nodes: true },
    });
    if (
      input.base > row.revision ||
      row.document_id !== (entry?.document_id ?? null) ||
      row.source_updated_at !== (entry?.updated_at ?? null)
    )
      throw conflict();
    const { createCollaborativeDocument } = await editor();
    const doc = createCollaborativeDocument({
      update: Buffer.from(row.state, "base64"),
    });
    try {
      const savedBlocks = doc.blocks();
      const identities = doc.blockIdentities();
      let after: typeof savedBlocks;
      if ("operations" in input) {
        const next = applyDocumentOperations(savedBlocks, input.operations);
        doc.edit(
          next.length
            ? input.operations
            : [
                ...input.operations,
                {
                  afterId: null,
                  block: parseBlock({ id: randomUUID(), type: "paragraph" }),
                  parentId: null,
                  type: "insert",
                },
              ],
        );
        after = doc.blocks();
      } else {
        const bytes = Buffer.from(input.update, "base64");
        if (input.base < row.agent_revision) {
          const guards = await tx
            .select({
              baseline: JournalCollaborationCommit.previous_state,
              ids: JournalCollaborationCommit.agent_blocks,
            })
            .from(JournalCollaborationCommit)
            .where(
              and(
                eq(JournalCollaborationCommit.session_id, row.id),
                gt(JournalCollaborationCommit.revision, input.base),
                sql`cardinality(${JournalCollaborationCommit.agent_blocks}) > 0`,
              ),
            )
            .limit(9);
          if (guards.length > 8) throw conflict();
          for (const { baseline, ids } of guards) {
            if (!ids?.length) continue;
            if (!baseline) throw conflict();
            const check = createCollaborativeDocument({
              update: Buffer.from(baseline, "base64"),
            });
            try {
              const before = check.blocks();
              check.applyUpdate(bytes);
              const touched = affectedIds(
                documentSaveTransactions(before, check.blocks()),
              );
              if (ids.some((id) => touched.has(id))) throw conflict();
            } catch {
              throw conflict();
            } finally {
              check.destroy();
            }
          }
        }
        try {
          doc.applyUpdate(bytes);
          after = doc.blocks();
        } catch {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "This update could not be merged.",
          });
        }
      }
      const structural = changedStructure(savedBlocks, identities, doc, after);
      if (
        "update" in input &&
        input.base < row.revision &&
        (structural || input.base < row.structure_revision)
      ) {
        const receipt = await tx.query.JournalCollaborationCommit.findFirst({
          where: and(
            eq(JournalCollaborationCommit.session_id, row.id),
            eq(JournalCollaborationCommit.revision, input.base + 1),
          ),
        });
        const current = createCollaborativeDocument({
          update: Buffer.from(row.state, "base64"),
        });
        try {
          const repaired = await reconcileConcurrentStructure(
            receipt?.previous_state,
            current,
            savedBlocks,
            doc,
            Buffer.from(input.update, "base64"),
          );
          if (repaired) after = doc.blocks();
        } finally {
          current.destroy();
        }
      }
      const documentId = row.document_id ?? row.id;

      const before = entry
        ? (documentBlocks(entry.block_nodes, entry.block_edges) ?? [])
        : [];
      const agentBlocks = generated
        ? [...affectedIds(documentSaveTransactions(savedBlocks, after))]
        : null;
      const changes =
        generated && !agentBlocks?.length
          ? []
          : documentSaveTransactions(before, after);
      let updatedAt = row.source_updated_at;
      if (changes.length) {
        if (!entry) {
          const [created] = await tx
            .insert(Document)
            .values({ id: documentId, user_id: owner })
            .returning();
          if (!created) throw conflict();
          await tx.insert(JournalEntry).values({
            date: row.date,
            document_id: documentId,
            updated_at: created.updated_at,
            user_id: owner,
          });
          updatedAt = created.updated_at;
        }
        const saved = await saveTransactions(
          { ...ctx, db: tx },
          {
            document_id: documentId,
            expected_updated_at: updatedAt,
            transactions: changes,
          },
          { collaboration: true },
        );
        updatedAt = saved.updatedAt;
        const embedding = {
          dispatched_at: null,
          document_updated_at: updatedAt,
          due_at: sql`now() + interval '30 seconds'`,
        };
        await tx
          .insert(DocumentEmbeddingOutbox)
          .values({ ...embedding, document_id: documentId })
          .onConflictDoUpdate({
            set: embedding,
            target: DocumentEmbeddingOutbox.document_id,
          });
        await tx
          .update(JournalEntry)
          .set({ updated_at: updatedAt })
          .where(entryScope(owner, input.date));
      }
      const revision = row.revision + 1;
      const anchored = doc.anchorEmptyText();
      await tx
        .update(JournalCollaboration)
        .set({
          revision,
          ...(agentBlocks?.length ? { agent_revision: revision } : {}),
          ...(structural ? { structure_revision: revision } : {}),
          document_id: updatedAt ? documentId : null,
          source_updated_at: updatedAt,
          state: encode(doc.snapshot()),
        })
        .where(eq(JournalCollaboration.id, row.id));
      const receipt = {
        agent_blocks: agentBlocks,
        previous_state: row.state,
        revision,
      };
      if (generated)
        await tx
          .update(JournalCollaborationCommit)
          .set(receipt)
          .where(
            and(
              eq(JournalCollaborationCommit.session_id, row.id),
              eq(JournalCollaborationCommit.id, input.id),
            ),
          );
      else
        await tx
          .insert(JournalCollaborationCommit)
          .values({ ...receipt, id: input.id, session_id: row.id });
      if (revision > 32)
        await tx
          .update(JournalCollaborationCommit)
          .set({ previous_state: null })
          .where(
            and(
              eq(JournalCollaborationCommit.session_id, row.id),
              lte(JournalCollaborationCommit.revision, revision - 32),
              isNotNull(JournalCollaborationCommit.previous_state),
            ),
          );
      await tx.execute(
        sql`select pg_notify(${pageRevisionChannel},${`journal:${row.id}`})`,
      );
      signal?.throwIfAborted();
      return {
        changed: changes.length > 0,
        revision,
        updatedAt,
        ...(!generated &&
          input.base === row.revision &&
          !anchored && { appliedAsSent: true }),
      };
    } finally {
      doc.destroy();
    }
  });
}
export const journalCollaborationRouter = {
  agentResult: protectedProcedure
    .input(target.extend({ id: z.uuid() }))
    .query(async ({ ctx, input }) => {
      const [result] = await ctx.db
        .select({
          blocks: JournalCollaborationCommit.agent_blocks,
          revision: JournalCollaborationCommit.revision,
        })
        .from(JournalCollaborationCommit)
        .innerJoin(
          JournalCollaboration,
          eq(JournalCollaboration.id, JournalCollaborationCommit.session_id),
        )
        .where(
          and(
            journalSession(ctx.session.user.id, input),
            eq(JournalCollaborationCommit.id, input.id),
            gt(JournalCollaborationCommit.revision, -1),
            isNotNull(JournalCollaborationCommit.agent_blocks),
          ),
        );
      return result
        ? { changed: Boolean(result.blocks?.length), revision: result.revision }
        : null;
    }),
  commit: protectedProcedure
    .input(humanWrite)
    .mutation(({ ctx, input }) => commitJournalWrite(ctx, input)),
  open: protectedProcedure
    .input(dateInput)
    .mutation(async ({ ctx, input: { date } }) => {
      const owner = ctx.session.user.id;
      return ctx.db.transaction(async (tx) => {
        await lockDate(tx, owner, date);
        const session = await tx.query.JournalCollaboration.findFirst({
          where: sessionScope(owner, date),
        });
        const entry = await tx.query.JournalEntry.findFirst({
          columns: { document_id: true, updated_at: true },
          where: entryScope(owner, date),
        });
        if (
          session &&
          session.document_id === (entry?.document_id ?? null) &&
          session.source_updated_at === (entry?.updated_at ?? null)
        )
          return {
            documentId: session.document_id ?? session.id,
            sessionId: session.id,
            snapshot: {
              guardedRevision: Math.max(
                session.agent_revision,
                session.structure_revision,
              ),
              revision: session.revision,
              update: session.state,
              updatedAt: session.source_updated_at,
            },
          };
        // Another version of the app may have saved or converted the entry.
        // Never merge a stale Yjs lineage into its replacement.
        if (session)
          await tx
            .delete(JournalCollaboration)
            .where(eq(JournalCollaboration.id, session.id));
        const rows =
          entry &&
          (await tx.query.JournalEntry.findFirst({
            where: entryScope(owner, date),
            with: { block_edges: true, block_nodes: true },
          }));
        const blocks =
          rows && documentBlocks(rows.block_nodes, rows.block_edges);
        const sessionId = randomUUID();
        const documentId = entry?.document_id ?? sessionId;
        const { createCollaborativeDocument } = await editor();
        const doc = createCollaborativeDocument({
          blocks: blocks?.length
            ? blocks
            : [parseBlock({ id: randomUUID(), type: "paragraph" })],
        });
        try {
          const update = encode(doc.snapshot());
          await tx.insert(JournalCollaboration).values({
            date,
            document_id: entry?.document_id,
            id: sessionId,
            source_updated_at: entry?.updated_at,
            state: update,
            user_id: owner,
          });
          return {
            documentId,
            sessionId,
            snapshot: {
              guardedRevision: 0,
              revision: 0,
              update,
              updatedAt: entry?.updated_at ?? null,
            },
          };
        } finally {
          doc.destroy();
        }
      });
    }),
  sync: protectedProcedure
    .input(
      target.extend({
        revision: z.number().int().min(-1),
        vector: z.base64().max(1_400_000).optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const [row] = await ctx.db
        .select()
        .from(JournalCollaboration)
        .where(
          and(
            sessionScope(ctx.session.user.id, input.date),
            eq(JournalCollaboration.id, input.sessionId),
          ),
        );
      if (!row) throw new TRPCError({ code: "NOT_FOUND" });
      if (input.revision > row.revision) throw conflict();
      const cursor = {
        guardedRevision: Math.max(row.agent_revision, row.structure_revision),
        revision: row.revision,
        updatedAt: row.source_updated_at,
      };
      if (row.revision === input.revision) return { ...cursor, update: null };
      if (!input.vector) return { ...cursor, update: row.state };
      const { createCollaborativeDocument } = await editor();
      const doc = createCollaborativeDocument({
        update: Buffer.from(row.state, "base64"),
      });
      try {
        return {
          ...cursor,
          update: encode(doc.updateSince(Buffer.from(input.vector, "base64"))),
        };
      } finally {
        doc.destroy();
      }
    }),
};
