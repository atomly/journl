import { randomUUID } from "node:crypto";
import { and, eq } from "@acme/db";
import { Page, PageCollaboration } from "@acme/db/schema";
import { documentBlocks, parseBlock } from "@acme/document";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { collaborationProtocol } from "~/components/editor/collaboration-protocol";
import { documentSaveTransactions } from "~/components/editor/document-save-adapter";
import { canEnablePageCollaboration } from "~/env";
import { lockExploreOwner } from "~/explore/refresh";
import { saveTransactions } from "../shared/block-transaction";
import { protectedProcedure, type TRPCContext } from "../trpc";

const pageInput = z.object({ pageId: z.uuid(), protocol: z.number().int() });
const bytes = z.base64().max(1_400_000);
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

// The regular page and tRPC routers also load in the RSC runtime. Only load the
// Yjs binding when an authenticated collaboration procedure needs it.
const editorCollaboration = () =>
  import("@acme/better-editor/engine/collaboration");

async function load(state: string) {
  const { createCollaborativeDocument } = await editorCollaboration();
  return createCollaborativeDocument({ update: Buffer.from(state, "base64") });
}

const encode = (update: Uint8Array) => Buffer.from(update).toString("base64");

async function lockPage(db: TRPCContext["db"], pageId: string, userId: string) {
  await lockExploreOwner(db, userId);
  const [page] = await db
    .select()
    .from(Page)
    .where(ownedPage(pageId, userId))
    .for("update");
  if (!page) throw new TRPCError({ code: "NOT_FOUND" });
  return page;
}

export const pageCollaborationRouter = {
  enable: protectedProcedure
    .input(pageInput)
    .mutation(async ({ ctx, input }) => {
      if (!canEnablePageCollaboration())
        throw new TRPCError({ code: "NOT_FOUND" });
      checkProtocol(input.protocol);
      const userId = ctx.session.user.id;
      await ctx.db.transaction(async (db) => {
        const page = await lockPage(db, input.pageId, userId);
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
          revision: PageCollaboration.revision,
          state: PageCollaboration.state,
        })
        .from(PageCollaboration)
        .innerJoin(Page, eq(Page.id, PageCollaboration.page_id))
        .where(ownedPage(input.pageId, ctx.session.user.id));
      if (!shared) throw new TRPCError({ code: "NOT_FOUND" });
      if (input.revision > shared.revision)
        throw conflict(
          "The saved version is older than this tab. Keep a copy of your draft.",
        );
      if (input.revision === shared.revision)
        return { revision: shared.revision, update: null };
      if (!input.vector)
        return { revision: shared.revision, update: shared.state };
      const doc = await load(shared.state);
      try {
        const delta = encode(
          doc.updateSince(Buffer.from(input.vector, "base64")),
        );
        return {
          revision: shared.revision,
          update: delta.length < shared.state.length ? delta : shared.state,
        };
      } finally {
        doc.destroy();
      }
    }),
};
