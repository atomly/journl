import { randomUUID } from "node:crypto";
import { diffDocumentSnapshots } from "@acme/better-editor/engine/changes";
import { and, eq, gt, isNotNull, lte, sql } from "@acme/db";
import {
  DocumentEmbeddingOutbox,
  Page,
  PageCollaboration,
  PageCollaborationCommit,
  PageCollaborator,
  user,
} from "@acme/db/schema";
import {
  applyDocumentOperations,
  type DocumentBlock,
  type DocumentOperation,
  documentBlocks,
  documentRows,
  parseBlock,
  zDocumentOperation,
} from "@acme/document";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import {
  collaborationProtocol,
  scriptedAgentRewrite,
} from "~/components/editor/collaboration-protocol";
import { documentSaveTransactions } from "~/components/editor/document-save-adapter";
import { env } from "~/env";
import { lockExploreOwner } from "~/explore/refresh";
import { saveTransactions } from "../shared/block-transaction";
import { editablePage } from "../shared/page-access";
import { pageRevisionChannel } from "../shared/page-revisions";
import { protectedProcedure, type TRPCContext } from "../trpc";

const pageInput = z.object({ pageId: z.uuid(), protocol: z.number().int() });
const bytes = z.base64().max(1_400_000);
const inverseSchema = z.object({
  expected: z.string(),
  operation: zDocumentOperation,
});
const conflict = (message: string) =>
  new TRPCError({ code: "CONFLICT", message });

function checkProtocol(protocol: number) {
  if (protocol !== collaborationProtocol)
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "Reload to update the editor.",
    });
}

function ownedPage(pageId: string, userId: string) {
  return and(eq(Page.id, pageId), eq(Page.user_id, userId));
}

function fingerprint(block: DocumentBlock | undefined) {
  return JSON.stringify(block ?? null);
}

function blockById(
  blocks: readonly DocumentBlock[],
  id: string,
): DocumentBlock | undefined {
  for (const block of blocks) {
    if (block.id === id) return block;
    const child = block.children && blockById(block.children, id);
    if (child) return child;
  }
}

// The regular page and tRPC routers also load in the RSC runtime. Only load the
// Yjs binding when an authenticated collaboration procedure needs it.
const editorCollaboration = () =>
  import("@acme/better-editor/engine/collaboration");

async function load(state: string) {
  const { createCollaborativeDocument } = await editorCollaboration();
  return createCollaborativeDocument({ update: Buffer.from(state, "base64") });
}

const encode = (update: Uint8Array) => Buffer.from(update).toString("base64");

const structureHistoryLimit = 32;
type SharedDocument = Awaited<ReturnType<typeof load>>;

function changesSince(
  base: ReturnType<typeof documentRows>["blocks"],
  baseIdentities: ReadonlyMap<string, string>,
  next: SharedDocument,
  blocks: readonly DocumentBlock[],
) {
  const rows = new Map(documentRows(blocks).blocks.map((row) => [row.id, row]));
  const identities = next.blockIdentities();
  const touched = new Set<string>();
  const replaced = new Set<string>();
  for (const old of base) {
    const row = rows.get(old.id);
    const changed = JSON.stringify(old.data) !== JSON.stringify(row?.data);
    if (
      !row ||
      old.parent_id !== row.parent_id ||
      old.data.type !== row.data.type ||
      baseIdentities.get(old.id) !== identities.get(old.id) ||
      (old.data.type === "table" && changed)
    )
      replaced.add(old.id);
    if (changed || replaced.has(old.id)) touched.add(old.id);
  }
  return { replaced, touched };
}

type BlockRows = ReturnType<typeof documentRows>["blocks"];

function blockOrder(rows: BlockRows) {
  return JSON.stringify(rows.map(({ id, parent_id }) => [id, parent_id]));
}

function sameTextBlock(
  before: BlockRows[number]["data"],
  after: BlockRows[number]["data"],
) {
  if (!("content" in before) || !("content" in after)) return false;
  const { content: _before, ...beforeShape } = before;
  const { content: _after, ...afterShape } = after;
  return (
    JSON.stringify({ ...beforeShape, props: before.props ?? {} }) ===
    JSON.stringify({ ...afterShape, props: after.props ?? {} })
  );
}

function mergeMoveAndText(
  base: BlockRows,
  moved: BlockRows,
  typed: BlockRows,
  candidate: SharedDocument,
) {
  const originalOrder = blockOrder(base);
  const movedOrder = blockOrder(moved);
  if (movedOrder === originalOrder || blockOrder(typed) !== originalOrder)
    return false;

  const originalData = new Map(base.map(({ id, data }) => [id, data]));
  if (
    moved.length !== base.length ||
    moved.some(
      ({ id, data }) =>
        JSON.stringify(data) !== JSON.stringify(originalData.get(id)),
    )
  )
    return false;

  const merged = documentRows(candidate.blocks()).blocks;
  if (blockOrder(merged) !== movedOrder) return false;
  const typedData = new Map(typed.map(({ id, data }) => [id, data]));
  const repairs: DocumentOperation[] = [];
  for (const { id, data } of merged) {
    const original = originalData.get(id);
    const wanted = typedData.get(id);
    if (!original || !wanted) return false;
    if (
      JSON.stringify(original) !== JSON.stringify(wanted) &&
      !sameTextBlock(original, wanted)
    )
      return false;
    if (JSON.stringify(data) === JSON.stringify(wanted)) continue;
    // A Yjs node reused during the move can receive text intended for a
    // different block. Both source edits prove the intended content by ID.
    if (!sameTextBlock(data, wanted)) return false;
    repairs.push({ data: wanted, id, type: "update" });
  }
  if (repairs.length) candidate.edit(repairs);
  return true;
}

async function reconcileConcurrentStructure(
  db: TRPCContext["db"],
  pageId: string,
  baseRevision: number,
  current: SharedDocument,
  currentBlocks: readonly DocumentBlock[],
  candidate: SharedDocument,
  update: Uint8Array,
) {
  const rejected = () =>
    conflict(
      "A concurrent edit changed the same block. Your draft is still available.",
    );
  const [row] = await db
    .select({ state: PageCollaborationCommit.previous_state })
    .from(PageCollaborationCommit)
    .where(
      and(
        eq(PageCollaborationCommit.page_id, pageId),
        eq(PageCollaborationCommit.revision, baseRevision + 1),
        isNotNull(PageCollaborationCommit.previous_state),
      ),
    )
    .limit(1);
  if (!row?.state) throw rejected();
  const base = await load(row.state);
  try {
    const rows = documentRows(base.blocks()).blocks;
    const identities = base.blockIdentities();
    const remote = changesSince(rows, identities, current, currentBlocks);
    base.applyUpdate(update);
    const localBlocks = base.blocks();
    const local = changesSince(rows, identities, base, localBlocks);
    if (
      [...remote.replaced].some((id) => local.touched.has(id)) ||
      [...local.replaced].some((id) => remote.touched.has(id))
    ) {
      const remoteRows = documentRows(currentBlocks).blocks;
      const localRows = documentRows(localBlocks).blocks;
      if (
        (!remote.replaced.size &&
          mergeMoveAndText(rows, localRows, remoteRows, candidate)) ||
        (!local.replaced.size &&
          mergeMoveAndText(rows, remoteRows, localRows, candidate))
      )
        return true;
      throw rejected();
    }
    return false;
  } catch {
    throw rejected();
  } finally {
    base.destroy();
  }
}

async function lockPage(
  db: TRPCContext["db"],
  pageId: string,
  userId: string,
  ownerOnly = false,
) {
  const access = ownerOnly
    ? ownedPage(pageId, userId)
    : editablePage(pageId, userId);
  const [owner] = await db
    .select({ id: Page.user_id })
    .from(Page)
    .where(access);
  if (!owner) throw new TRPCError({ code: "NOT_FOUND" });
  await lockExploreOwner(db, owner.id);
  const [page] = await db.select().from(Page).where(access).for("update");
  if (!page) throw new TRPCError({ code: "NOT_FOUND" });
  return page;
}

const action = z.discriminatedUnion("kind", [
  z.object({
    base: z.number().int().nonnegative(),
    kind: z.literal("human"),
    update: bytes,
  }),
  z.object({
    expected: z.string().max(100_000),
    kind: z.literal("agent"),
    target: z.uuid(),
  }),
  z.object({ commitId: z.uuid(), kind: z.literal("undo") }),
]);

/** Check late human edits against the state before a rewrite hid or replaced text. */
async function guardLateEdits(
  db: TRPCContext["db"],
  pageId: string,
  base: number,
  update: Uint8Array,
) {
  const guards = await db
    .select()
    .from(PageCollaborationCommit)
    .where(
      and(
        eq(PageCollaborationCommit.page_id, pageId),
        gt(PageCollaborationCommit.revision, base),
        isNotNull(PageCollaborationCommit.agent_baseline),
      ),
    )
    .limit(9);
  const overlaps = () =>
    conflict(
      "An agent changed text while this tab was editing. Your draft is still available.",
    );
  if (guards.length > 8) throw overlaps();
  for (const guard of guards) {
    const parsed = inverseSchema.safeParse(guard.inverse);
    if (
      !parsed.success ||
      parsed.data.operation.type !== "update" ||
      !guard.agent_baseline
    )
      throw overlaps();
    const id = parsed.data.operation.id;
    const beforeAgent = await load(guard.agent_baseline);
    try {
      const before = fingerprint(blockById(beforeAgent.blocks(), id));
      beforeAgent.applyUpdate(update);
      if (before !== fingerprint(blockById(beforeAgent.blocks(), id)))
        throw overlaps();
    } catch {
      // Missing dependencies prevent us from proving that the local edit is disjoint.
      throw overlaps();
    } finally {
      beforeAgent.destroy();
    }
  }
}

type CommitContext = Pick<TRPCContext, "db" | "session">;
type GeneratedEdit = {
  kind: "generated";
  revision: number;
  operations: readonly DocumentOperation[];
};
const batchInverse = z.object({
  operations: z.array(zDocumentOperation),
  revision: z.number(),
});
const runPending = -1;
const unchangedRun = { kind: "unchanged-agent" } as const;
function isUnchangedRun(value: unknown) {
  return Boolean(
    value &&
      typeof value === "object" &&
      "kind" in value &&
      value.kind === unchangedRun.kind,
  );
}

export async function beginCollaborativeWrite(
  ctx: CommitContext,
  pageId: string,
  id: string,
  revision: number,
) {
  if (!ctx.session) throw new TRPCError({ code: "UNAUTHORIZED" });
  const userId = ctx.session.user.id;
  return ctx.db.transaction(async (db) => {
    const page = await lockPage(db, pageId, userId);
    const [shared] = await db
      .select()
      .from(PageCollaboration)
      .where(eq(PageCollaboration.page_id, page.id));
    if (!page.collaboration_enabled || !shared)
      throw new TRPCError({ code: "NOT_FOUND" });
    if (revision !== shared.revision)
      throw conflict("The page changed. Try again using the saved version.");
    const [reserved] = await db
      .insert(PageCollaborationCommit)
      .values({
        id,
        page_id: page.id,
        revision: runPending,
      })
      .onConflictDoNothing()
      .returning({ id: PageCollaborationCommit.id });
    if (!reserved) throw conflict("This writing run has already been started.");
    const doc = await load(shared.state);
    try {
      return doc.blocks();
    } finally {
      doc.destroy();
    }
  });
}

export async function commitPageCollaboration(
  ctx: CommitContext,
  input: z.infer<typeof pageInput> & {
    id: string;
    action: z.infer<typeof action> | GeneratedEdit;
  },
  signal?: AbortSignal,
) {
  checkProtocol(input.protocol);
  if (!ctx.session) throw new TRPCError({ code: "UNAUTHORIZED" });
  const userId = ctx.session.user.id;
  return ctx.db.transaction(async (db) => {
    const page = await lockPage(db, input.pageId, userId);
    const [shared] = await db
      .select()
      .from(PageCollaboration)
      .where(eq(PageCollaboration.page_id, page.id));
    if (!page.collaboration_enabled || !shared)
      throw new TRPCError({ code: "NOT_FOUND" });
    const [previous] = await db
      .select()
      .from(PageCollaborationCommit)
      .where(
        and(
          eq(PageCollaborationCommit.page_id, page.id),
          eq(PageCollaborationCommit.id, input.id),
        ),
      );
    const edit = input.action;
    if (edit.kind === "agent" && env.NODE_ENV === "production")
      throw new TRPCError({ code: "NOT_FOUND" });
    if (edit.kind === "generated") {
      signal?.throwIfAborted();
      if (previous && previous.revision >= 0) {
        if (
          !batchInverse.safeParse(previous.inverse).success &&
          !isUnchangedRun(previous.inverse)
        )
          throw conflict("This commit ID belongs to a different edit.");
        return {
          changed: !isUnchangedRun(previous.inverse),
          revision: previous.revision,
        };
      }
      if (
        previous?.revision !== runPending ||
        shared.revision !== edit.revision
      )
        throw conflict(
          "The page changed while the agent was writing. Your writing was kept.",
        );
    } else if (previous) {
      if (previous.revision < 0)
        throw conflict("This commit ID belongs to a writing run.");
      return { changed: true, revision: previous.revision };
    }

    const candidate = await load(shared.state);
    try {
      const before = candidate.blocks();
      const identities = candidate.blockIdentities();
      let inverse:
        | z.infer<typeof inverseSchema>
        | z.infer<typeof batchInverse>
        | undefined;
      if (edit.kind === "human") {
        const update = Buffer.from(edit.update, "base64");
        if (edit.base > shared.revision)
          throw conflict("The tab is ahead of the saved document.");
        if (edit.base < shared.agent_revision)
          await guardLateEdits(db, page.id, edit.base, update);
        try {
          candidate.applyUpdate(update);
          candidate.blocks();
        } catch {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message:
              "This edit could not be merged. Your draft is still available.",
          });
        }
      } else if (edit.kind === "generated") {
        const generated = applyDocumentOperations(before, edit.operations);
        candidate.edit(
          generated.length
            ? edit.operations
            : [
                ...edit.operations,
                {
                  afterId: null,
                  block: parseBlock({ id: randomUUID(), type: "paragraph" }),
                  parentId: null,
                  type: "insert",
                },
              ],
        );
      } else {
        let operation: DocumentOperation | undefined;
        let expected: string | undefined;
        if (edit.kind === "undo") {
          const [original] = await db
            .select()
            .from(PageCollaborationCommit)
            .where(
              and(
                eq(PageCollaborationCommit.page_id, page.id),
                eq(PageCollaborationCommit.id, edit.commitId),
              ),
            );
          const batch = batchInverse.safeParse(original?.inverse);
          if (batch.success) {
            if (batch.data.revision !== shared.revision)
              throw conflict("The page changed after the agent wrote it.");
            candidate.edit(batch.data.operations);
            inverse = {
              operations: diffDocumentSnapshots(candidate.blocks(), before),
              revision: shared.revision + 1,
            };
          } else {
            const undo = inverseSchema.safeParse(original?.inverse);
            if (!undo.success) throw new TRPCError({ code: "NOT_FOUND" });
            ({ operation, expected } = undo.data);
          }
        } else {
          const target = blockById(before, edit.target);
          if (
            target?.type !== "paragraph" ||
            fingerprint(target) !== edit.expected
          )
            throw conflict(
              "The paragraph changed before the agent could write.",
            );
          const { id, children: _children, ...data } = target;
          operation = {
            data: { ...data, content: scriptedAgentRewrite },
            id,
            type: "update",
          };
          expected = edit.expected;
        }
        if (operation) {
          if (operation.type !== "update")
            throw new TRPCError({ code: "BAD_REQUEST" });
          const target = blockById(before, operation.id);
          if (!target || fingerprint(target) !== expected)
            throw conflict("The paragraph changed after the agent wrote it.");
          const { id, children: _children, ...original } = target;
          candidate.edit([operation]);
          inverse = {
            expected: fingerprint(blockById(candidate.blocks(), id)),
            operation: { data: original, id, type: "update" },
          };
        }
      }

      let after = candidate.blocks();
      // A move can replace a Yjs node. Keep a stale draft if we cannot prove
      // that a concurrent structural edit preserved its text.
      const previousRows = documentRows(before).blocks;
      const previousIds = new Set(previousRows.map((row) => row.id));
      const survivingRows = documentRows(after).blocks.filter((row) =>
        previousIds.has(row.id),
      );
      const structural =
        changesSince(previousRows, identities, candidate, after).replaced.size >
          0 ||
        previousRows.length !== survivingRows.length ||
        previousRows.some((row, index) => {
          const current = survivingRows[index];
          return (
            row.id !== current?.id ||
            row.parent_id !== current.parent_id ||
            row.data.type !== current.data.type ||
            (row.data.type === "table" &&
              JSON.stringify(row.data) !== JSON.stringify(current.data))
          );
        });
      if (
        edit.kind === "human" &&
        edit.base < shared.revision &&
        (structural || edit.base < shared.structure_revision)
      ) {
        const current = await load(shared.state);
        try {
          const repaired = await reconcileConcurrentStructure(
            db,
            page.id,
            edit.base,
            current,
            before,
            candidate,
            Buffer.from(edit.update, "base64"),
          );
          if (repaired) after = candidate.blocks();
        } finally {
          current.destroy();
        }
      }
      candidate.anchorEmptyText();
      const transactions = documentSaveTransactions(before, after);
      // The editor binding can consolidate Yjs text nodes after a merge
      // without changing any stored block. Persist that state and its receipt.
      if (transactions.length) {
        const saved = await saveTransactions(
          { ...ctx, db },
          {
            document_id: page.document_id,
            expected_updated_at: page.updated_at,
            transactions,
          },
          { collaboration: true, documentOwner: page.user_id },
        );
        const embedding = {
          dispatched_at: null,
          document_updated_at: saved.updatedAt,
          due_at: sql`now() + interval '30 seconds'`,
        };
        await db
          .insert(DocumentEmbeddingOutbox)
          .values({ ...embedding, document_id: saved.id })
          .onConflictDoUpdate({
            set: embedding,
            target: DocumentEmbeddingOutbox.document_id,
          });
      }
      const revision = shared.revision + 1;
      if (edit.kind === "generated") {
        if (transactions.length)
          inverse = {
            operations: diffDocumentSnapshots(after, before),
            revision,
          };
        await db
          .update(PageCollaborationCommit)
          .set({
            agent_baseline: inverse ? shared.state : null,
            inverse: inverse ?? unchangedRun,
            previous_state: inverse ? shared.state : null,
            revision: inverse ? revision : shared.revision,
          })
          .where(
            and(
              eq(PageCollaborationCommit.page_id, page.id),
              eq(PageCollaborationCommit.id, input.id),
            ),
          );
        signal?.throwIfAborted();
        if (!inverse) return { changed: false, revision: shared.revision };
      }
      await db
        .update(PageCollaboration)
        .set({
          revision,
          state: encode(candidate.snapshot()),
          ...(inverse ? { agent_revision: revision } : {}),
          ...(structural ? { structure_revision: revision } : {}),
        })
        .where(eq(PageCollaboration.page_id, page.id));
      if (edit.kind !== "generated")
        await db.insert(PageCollaborationCommit).values({
          agent_baseline: inverse ? shared.state : null,
          id: input.id,
          inverse,
          page_id: page.id,
          previous_state: shared.state,
          revision,
        });
      if (revision > structureHistoryLimit) {
        await db
          .update(PageCollaborationCommit)
          .set({ previous_state: null })
          .where(
            and(
              eq(PageCollaborationCommit.page_id, page.id),
              lte(
                PageCollaborationCommit.revision,
                revision - structureHistoryLimit,
              ),
              isNotNull(PageCollaborationCommit.previous_state),
            ),
          );
      }
      signal?.throwIfAborted();
      // PostgreSQL delivers this notification only if the write commits.
      await db.execute(
        sql`select pg_notify(${pageRevisionChannel}, ${page.id})`,
      );
      signal?.throwIfAborted();
      return { changed: true, revision };
    } finally {
      candidate.destroy();
    }
  });
}

export const pageCollaborationRouter = {
  agentResult: protectedProcedure
    .input(pageInput.extend({ id: z.uuid() }))
    .query(async ({ ctx, input }) => {
      checkProtocol(input.protocol);
      const [receipt] = await ctx.db
        .select({
          inverse: PageCollaborationCommit.inverse,
          revision: PageCollaborationCommit.revision,
        })
        .from(PageCollaborationCommit)
        .innerJoin(Page, eq(Page.id, PageCollaborationCommit.page_id))
        .where(
          and(
            editablePage(input.pageId, ctx.session.user.id),
            eq(PageCollaborationCommit.id, input.id),
          ),
        );
      return receipt && receipt.revision >= 0 && receipt.inverse
        ? {
            changed: !isUnchangedRun(receipt.inverse),
            revision: receipt.revision,
          }
        : null;
    }),
  commit: protectedProcedure
    .input(pageInput.extend({ action, id: z.uuid() }))
    .mutation(({ ctx, input }) => commitPageCollaboration(ctx, input)),
  enable: protectedProcedure
    .input(pageInput)
    .mutation(async ({ ctx, input }) => {
      checkProtocol(input.protocol);
      const userId = ctx.session.user.id;
      await ctx.db.transaction(async (db) => {
        const page = await lockPage(db, input.pageId, userId, true);
        if (page.collaboration_enabled) return;
        const rows = await db.query.Page.findFirst({
          where: ownedPage(page.id, userId),
          with: { block_edges: true, block_nodes: true },
        });
        if (!rows) throw new TRPCError({ code: "NOT_FOUND" });
        const before = documentBlocks(rows.block_nodes, rows.block_edges) ?? [];
        const blocks = before.length
          ? before
          : [parseBlock({ id: randomUUID(), type: "paragraph" })];
        const { createCollaborativeDocument } = await editorCollaboration();
        const shared = createCollaborativeDocument({ blocks });
        try {
          if (!before.length)
            await saveTransactions(
              { ...ctx, db },
              {
                document_id: page.document_id,
                expected_updated_at: page.updated_at,
                transactions: documentSaveTransactions(before, blocks),
              },
            );
          await db
            .insert(PageCollaboration)
            .values({ page_id: page.id, state: encode(shared.snapshot()) });
          await db
            .update(Page)
            .set({ collaboration_enabled: true })
            .where(ownedPage(page.id, userId));
        } finally {
          shared.destroy();
        }
      });
    }),
  setEditor: protectedProcedure
    .input(pageInput.extend({ email: z.email(), enabled: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      checkProtocol(input.protocol);
      const owner = ctx.session.user.id;
      await ctx.db.transaction(async (db) => {
        const page = await lockPage(db, input.pageId, owner, true);
        if (!page.collaboration_enabled)
          throw new TRPCError({ code: "NOT_FOUND" });
        const [editor] = await db
          .select({ id: user.id })
          .from(user)
          .where(eq(user.email, input.email));
        if (!editor || editor.id === owner)
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Enter another Journl user's email.",
          });
        if (input.enabled) {
          await db
            .insert(PageCollaborator)
            .values({ page_id: page.id, user_id: editor.id })
            .onConflictDoNothing();
        } else {
          await db
            .delete(PageCollaborator)
            .where(
              and(
                eq(PageCollaborator.page_id, page.id),
                eq(PageCollaborator.user_id, editor.id),
              ),
            );
          await db.execute(
            sql`select pg_notify(${pageRevisionChannel}, ${page.id})`,
          );
        }
      });
    }),

  sync: protectedProcedure
    .input(
      pageInput.extend({
        revision: z.number().int().min(-1),
        vector: bytes.optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      checkProtocol(input.protocol);
      const [shared] = await ctx.db
        .select({
          agentRevision: PageCollaboration.agent_revision,
          documentId: Page.document_id,
          needsEmbedding: sql<boolean>`coalesce(${DocumentEmbeddingOutbox.due_at} <= now() and (${DocumentEmbeddingOutbox.dispatched_at} is null or ${DocumentEmbeddingOutbox.dispatched_at} < now() - interval '15 minutes'), false)`,
          ownerId: Page.user_id,
          revision: PageCollaboration.revision,
          state: PageCollaboration.state,
        })
        .from(PageCollaboration)
        .innerJoin(Page, eq(Page.id, PageCollaboration.page_id))
        .leftJoin(
          DocumentEmbeddingOutbox,
          eq(DocumentEmbeddingOutbox.document_id, Page.document_id),
        )
        .where(editablePage(input.pageId, ctx.session.user.id));
      if (!shared) throw new TRPCError({ code: "NOT_FOUND" });
      if (shared.needsEmbedding && env.OPENAI_API_KEY !== "fixture")
        ctx.afterResponse?.(async () => {
          const { dispatchDocumentEmbedding } = await import(
            "~/workflows/document-embedding-outbox"
          );
          await dispatchDocumentEmbedding(shared.documentId, shared.ownerId);
        });
      if (input.revision > shared.revision)
        throw conflict(
          "The saved version is older than this tab. Keep a copy of your draft.",
        );
      const cursor = {
        agentRevision: shared.agentRevision,
        revision: shared.revision,
      };
      if (input.revision === shared.revision)
        return { ...cursor, update: null };
      if (!input.vector) return { ...cursor, update: shared.state };
      const doc = await load(shared.state);
      try {
        const delta = encode(
          doc.updateSince(Buffer.from(input.vector, "base64")),
        );
        return {
          ...cursor,
          update: delta.length < shared.state.length ? delta : shared.state,
        };
      } finally {
        doc.destroy();
      }
    }),
};
