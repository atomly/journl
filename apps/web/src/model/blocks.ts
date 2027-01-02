import { and, asc, eq, inArray, sql } from "@acme/db";
import {
  BlockEdge,
  BlockNode,
  BlockSearchText,
  Document,
  DocumentReference,
  JournalEntry,
  JournalReservation,
  Page,
} from "@acme/db/schema";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { env } from "~/env";
import { markExploreDirty } from "~/explore/refresh";
import { isRecord } from "~/lib/is-record";
import {
  extractReferenceOccurrences,
  getTargetKey,
  zReferenceProps,
} from "~/references/reference-utils";
import type { Db } from "./db";

type BlockInsert = typeof BlockNode.$inferInsert;
type EdgeInsert = typeof BlockEdge.$inferInsert;

/** One change to the stored rows of a document. */
export type BlockTransaction =
  | { type: "edge_remove"; args: Pick<EdgeInsert, "from_id" | "to_id"> }
  | {
      type: "edge_insert";
      args: Pick<EdgeInsert, "from_id" | "to_id" | "type">;
    }
  | {
      type: "block_upsert";
      args: Required<Pick<BlockInsert, "id" | "parent_id" | "data">>;
    }
  | { type: "block_remove"; args: { id: string } };

function invalidContent() {
  return new TRPCError({
    code: "BAD_REQUEST",
    message: "The document contains an invalid content reference.",
  });
}

function authoredText(value: unknown): string {
  if (Array.isArray(value)) return value.map(authoredText).join(" ");
  if (!isRecord(value)) return "";
  if (value.type === "codeBlock") return "";
  if (
    value.type === "contentReference" ||
    value.type === "referenceCard" ||
    value.type === "contentEmbed"
  ) {
    const props = zReferenceProps.safeParse(value.props);
    return props.success ? props.data.label : "";
  }
  if (value.type === "text" && typeof value.text === "string") {
    return value.text;
  }
  return ["content", "rows", "cells"]
    .map((key) => authoredText(value[key]))
    .filter(Boolean)
    .join(" ");
}

async function rebuildReferenceProjection(
  db: Db,
  workspaceId: string,
  documentId: string,
  blocks: BlockNode[],
) {
  const [home] = await db
    .select({ accountId: Document.user_id })
    .from(Document)
    .where(
      and(eq(Document.id, documentId), eq(Document.workspace_id, workspaceId)),
    );
  if (!home) throw new TRPCError({ code: "NOT_FOUND" });
  const { accountId } = home;
  const previousReferences = await db
    .select({
      id: DocumentReference.id,
      occurrence_path: DocumentReference.occurrence_path,
      presentation: DocumentReference.presentation,
      source_block_id: DocumentReference.source_block_id,
      target_identity: DocumentReference.target_identity,
      target_key: DocumentReference.target_key,
    })
    .from(DocumentReference)
    .where(
      and(
        eq(DocumentReference.workspace_id, workspaceId),
        eq(DocumentReference.source_document_id, documentId),
      ),
    );
  const previousKeys = new Set(
    previousReferences.map(
      (reference) =>
        `${reference.source_block_id}|${reference.occurrence_path}|${reference.target_key}|${reference.presentation}`,
    ),
  );
  const previousIds = new Map(
    previousReferences.map((reference) => [
      `${reference.source_block_id}|${reference.occurrence_path}|${reference.target_key}|${reference.target_identity}`,
      reference.id,
    ]),
  );
  const occurrences: (typeof DocumentReference.$inferInsert)[] = [];
  const extractedBlocks = blocks.map((block) => {
    const parsedData = z.record(z.string(), z.unknown()).safeParse(block.data);
    if (!parsedData.success) throw invalidContent();
    validateReferenceProps(parsedData.data);
    return {
      block,
      occurrences: extractReferenceOccurrences(parsedData.data, {
        baseUrl: env.PUBLIC_WEB_URL,
      }),
    };
  });

  const routeTargets = new Map<string, string | null>();
  const targetDocumentIds = new Set<string>();
  for (const { occurrences: extracted } of extractedBlocks) {
    for (const occurrence of extracted) {
      if (occurrence.target?.kind === "document") {
        targetDocumentIds.add(occurrence.target.documentId);
      }
      if (!occurrence.route) continue;
      const routeKey = `${occurrence.route.workspaceId}:${occurrence.route.kind}:${occurrence.route.kind === "page" ? occurrence.route.entityId : occurrence.route.date}`;
      if (routeTargets.has(routeKey)) continue;
      let resolvedDocumentId: string | undefined;
      if (occurrence.route.kind === "page") {
        const [page] = await db
          .select({ documentId: Page.document_id })
          .from(Page)
          .where(
            and(
              eq(Page.id, occurrence.route.entityId),
              eq(Page.user_id, accountId),
            ),
          )
          .limit(1);
        if (page) {
          const [journalMapping] = await db
            .select({ id: JournalEntry.id })
            .from(JournalEntry)
            .where(
              and(
                eq(JournalEntry.document_id, page.documentId),
                eq(JournalEntry.user_id, accountId),
              ),
            )
            .limit(1);
          if (!journalMapping) resolvedDocumentId = page.documentId;
        }
      } else {
        const [entry] = await db
          .select({ documentId: JournalEntry.document_id })
          .from(JournalEntry)
          .where(
            and(
              eq(JournalEntry.date, occurrence.route.date),
              eq(JournalEntry.workspace_id, occurrence.route.workspaceId),
              eq(JournalEntry.user_id, accountId),
            ),
          )
          .limit(1);
        if (entry) {
          const [pageMapping] = await db
            .select({ id: Page.id })
            .from(Page)
            .where(
              and(
                eq(Page.document_id, entry.documentId),
                eq(Page.user_id, accountId),
              ),
            )
            .limit(1);
          if (!pageMapping) resolvedDocumentId = entry.documentId;
        }
      }
      if (resolvedDocumentId) {
        routeTargets.set(routeKey, resolvedDocumentId);
        targetDocumentIds.add(resolvedDocumentId);
      } else {
        routeTargets.set(routeKey, null);
      }
    }
  }

  // Lock every existing target document in UUID order before validating block
  // membership or writing projections. Deletes and block removals take an
  // UPDATE lock on their source document, so reciprocal references serialize
  // without acquiring target locks in content order.
  const lockedTargetIds =
    targetDocumentIds.size > 0
      ? new Set(
          (
            await db
              .select({ id: Document.id })
              .from(Document)
              .where(
                and(
                  eq(Document.user_id, accountId),
                  inArray(Document.id, [...targetDocumentIds]),
                ),
              )
              .orderBy(asc(Document.id))
              .for("key share")
          ).map((document) => document.id),
        )
      : new Set<string>();

  for (const { block, occurrences: extracted } of extractedBlocks) {
    for (const occurrence of extracted) {
      let target = occurrence.target;
      if (occurrence.route) {
        const routeKey = `${occurrence.route.workspaceId}:${occurrence.route.kind}:${occurrence.route.kind === "page" ? occurrence.route.entityId : occurrence.route.date}`;
        const resolvedDocumentId = routeTargets.get(routeKey) ?? undefined;
        target =
          resolvedDocumentId && lockedTargetIds.has(resolvedDocumentId)
            ? {
                documentId: resolvedDocumentId,
                kind: "document",
                ...(occurrence.route.blockId
                  ? { blockId: occurrence.route.blockId }
                  : {}),
              }
            : null;
      }
      if (!target) continue;
      const targetKey = getTargetKey(target);
      if (!targetKey) continue;
      const occurrencePath = `${occurrence.occurrencePath || "/content"}`.slice(
        0,
        256,
      );
      const wasCommitted = previousKeys.has(
        `${block.id}|${occurrencePath}|${targetKey}|${occurrence.presentation}`,
      );
      if (target.kind === "document") {
        if (!lockedTargetIds.has(target.documentId) && !wasCommitted)
          throw invalidContent();
        if (target.blockId) {
          const [ownedBlock] = await db
            .select({ id: BlockNode.id })
            .from(BlockNode)
            .where(
              and(
                eq(BlockNode.id, target.blockId),
                eq(BlockNode.document_id, target.documentId),
                eq(BlockNode.user_id, accountId),
              ),
            )
            .limit(1);
          if (!ownedBlock && occurrence.route) continue;
          if (!ownedBlock && !wasCommitted) throw invalidContent();
        }
      }
      occurrences.push({
        id: previousIds.get(
          `${block.id}|${occurrencePath}|${targetKey}|${occurrence.identity}`,
        ),
        occurrence_path: occurrencePath,
        presentation: occurrence.presentation,
        source_block_id: block.id,
        source_document_id: documentId,
        target_block_id:
          target.kind === "document" ? (target.blockId ?? null) : null,
        target_document_id:
          target.kind === "document" ? target.documentId : null,
        target_identity: occurrence.identity,
        target_key: targetKey,
        target_kind: target.kind,
        target_url: target.kind === "external" ? target.url : null,
        user_id: accountId,
        workspace_id: workspaceId,
      });
    }
  }

  await db
    .delete(DocumentReference)
    .where(
      and(
        eq(DocumentReference.workspace_id, workspaceId),
        eq(DocumentReference.source_document_id, documentId),
      ),
    );
  if (occurrences.length > 0) {
    await db.insert(DocumentReference).values(occurrences);
  }

  await db
    .delete(BlockSearchText)
    .where(
      and(
        eq(BlockSearchText.workspace_id, workspaceId),
        eq(BlockSearchText.document_id, documentId),
      ),
    );
  if (blocks.length > 0) {
    await db.insert(BlockSearchText).values(
      blocks.map((block) => ({
        block_id: block.id,
        document_id: documentId,
        search_text: authoredText(block.data).slice(0, 20_000),
        user_id: accountId,
        workspace_id: workspaceId,
      })),
    );
  }
  await markExploreDirty(db, workspaceId);
}

function validateReferenceProps(value: unknown) {
  if (Array.isArray(value)) {
    for (const item of value) validateReferenceProps(item);
    return;
  }
  if (!isRecord(value)) return;
  if (
    value.type === "contentReference" ||
    value.type === "referenceCard" ||
    value.type === "contentEmbed"
  ) {
    const props = zReferenceProps.safeParse(value.props);
    if (!props.success) throw invalidContent();
    if (value.type === "contentEmbed" && props.data.targetKind !== "document") {
      throw invalidContent();
    }
  }
  if (value.type === "codeBlock") return;
  for (const key of ["content", "rows", "cells"]) {
    if (key in value) validateReferenceProps(value[key]);
  }
}

/**
 * Give an empty journal date its entry, now that something was written.
 * Does nothing for a document that no date has reserved.
 */
async function createReservedEntry(
  tx: Db,
  document: Pick<Document, "id" | "workspace_id" | "user_id">,
) {
  const [reservation] = await tx
    .delete(JournalReservation)
    .where(eq(JournalReservation.document_id, document.id))
    .returning({ date: JournalReservation.date });
  if (!reservation) return;
  const [entry] = await tx
    .insert(JournalEntry)
    .values({
      date: reservation.date,
      document_id: document.id,
      user_id: document.user_id,
      workspace_id: document.workspace_id,
    })
    .returning();
  return entry;
}

function changesOf<Type extends BlockTransaction["type"]>(
  transactions: readonly BlockTransaction[],
  type: Type,
) {
  return transactions.filter(
    (change): change is Extract<BlockTransaction, { type: Type }> =>
      change.type === type,
  );
}

/**
 * Write block changes to a document's rows, then update everything derived from
 * them: references, search text, Explore, and the timestamps of the page or
 * journal entry that shows the document.
 *
 * It goes from one kind of change to the next: old edges, blocks, removed blocks,
 * new edges. So a block that stays can leave its parent before that is removed.
 *
 * The caller must run this in a transaction and must already have checked
 * access and locked the owner and the document, in that order.
 */
export async function saveBlocks(
  db: Db,
  source: Pick<Document, "id" | "workspace_id" | "user_id">,
  transactions: readonly BlockTransaction[],
) {
  const workspaceId = source.workspace_id;
  const accountId = source.user_id;
  const [page] = await db
    .select()
    .from(Page)
    .where(eq(Page.document_id, source.id));
  const [existing] = page
    ? []
    : await db
        .select()
        .from(JournalEntry)
        .where(eq(JournalEntry.document_id, source.id));
  const entry =
    existing ?? (page ? undefined : await createReservedEntry(db, source));

  const inDocument = and(
    eq(BlockNode.workspace_id, workspaceId),
    eq(BlockNode.document_id, source.id),
  );
  const owned = {
    document_id: source.id,
    user_id: accountId,
    workspace_id: workspaceId,
  };
  for (const { args } of changesOf(transactions, "edge_remove"))
    await db
      .delete(BlockEdge)
      .where(
        and(
          eq(BlockEdge.workspace_id, workspaceId),
          eq(BlockEdge.document_id, source.id),
          eq(BlockEdge.from_id, args.from_id),
          eq(BlockEdge.to_id, args.to_id),
        ),
      );

  // One statement for all, because a copied or pasted note has thousands.
  const upserts = changesOf(transactions, "block_upsert").map(
    ({ args }) => args,
  );
  if (upserts.length) {
    const ids = upserts.flatMap(({ id, parent_id }) => [id, parent_id ?? id]);
    const found = await db
      .select({
        documentId: BlockNode.document_id,
        id: BlockNode.id,
        workspaceId: BlockNode.workspace_id,
      })
      .from(BlockNode)
      .where(inArray(BlockNode.id, [...new Set(ids)]));
    const isHere = (block: (typeof found)[number]) =>
      block.documentId === source.id && block.workspaceId === workspaceId;
    const here = new Set(found.filter(isHere).map(({ id }) => id));
    const elsewhere = new Set(
      found.filter((block) => !isHere(block)).map(({ id }) => id),
    );
    for (const { id, parent_id } of upserts) {
      if (elsewhere.has(id)) throw new TRPCError({ code: "FORBIDDEN" });
      // A parent comes before its children.
      if (parent_id && !here.has(parent_id))
        throw new TRPCError({ code: "BAD_REQUEST" });
      here.add(id);
    }
    const upserted = await db
      .insert(BlockNode)
      .values(upserts.map((block) => ({ ...block, ...owned })))
      .onConflictDoUpdate({
        set: {
          data: sql`excluded.data`,
          parent_id: sql`excluded.parent_id`,
        },
        setWhere: inDocument,
        target: BlockNode.id,
      })
      .returning({ id: BlockNode.id });
    if (upserted.length !== upserts.length)
      throw new TRPCError({ code: "FORBIDDEN" });
  }

  const removed = changesOf(transactions, "block_remove").map(
    ({ args }) => args.id,
  );
  if (removed.length) {
    const current = await db
      .select({ id: BlockNode.id, parent_id: BlockNode.parent_id })
      .from(BlockNode)
      .where(inDocument);
    // The set grows while it is read, until every descendant is in it.
    const removedIds = new Set(removed);
    for (const id of removedIds)
      for (const block of current)
        if (block.parent_id === id) removedIds.add(block.id);
    await db
      .delete(DocumentReference)
      .where(
        and(
          eq(DocumentReference.workspace_id, workspaceId),
          eq(DocumentReference.target_document_id, source.id),
          eq(DocumentReference.target_identity, "route"),
          inArray(DocumentReference.target_block_id, [...removedIds]),
        ),
      );
    await db
      .delete(BlockNode)
      .where(and(inDocument, inArray(BlockNode.id, removed)));
  }

  const edges = changesOf(transactions, "edge_insert").map(({ args }) => args);
  if (edges.length) {
    const ends = new Set(
      edges.flatMap(({ from_id, to_id }) => [from_id, to_id]),
    );
    if (
      (await db.$count(
        BlockNode,
        and(inDocument, inArray(BlockNode.id, [...ends])),
      )) !== ends.size
    )
      throw new TRPCError({ code: "BAD_REQUEST" });
    await db
      .insert(BlockEdge)
      .values(edges.map((edge) => ({ ...edge, ...owned })));
  }

  // Versions only move forward, even if the clock does not.
  const [document] = await db
    .update(Document)
    .set({
      updated_at: sql`greatest(clock_timestamp(), ${Document.updated_at} + interval '1 microsecond', ${page?.updated_at ?? entry?.updated_at ?? null}::timestamptz + interval '1 microsecond')`,
    })
    .where(
      and(eq(Document.id, source.id), eq(Document.workspace_id, workspaceId)),
    )
    .returning({ id: Document.id, updatedAt: Document.updated_at });
  if (!document)
    throw new TRPCError({ code: "NOT_FOUND", message: "Document not found" });

  const blocks = await db.select().from(BlockNode).where(inDocument);
  await rebuildReferenceProjection(db, workspaceId, source.id, blocks);
  if (entry)
    await db
      .update(JournalEntry)
      .set({ updated_at: document.updatedAt })
      .where(eq(JournalEntry.id, entry.id));
  if (page) {
    const [saved] = await db
      .update(Page)
      .set({
        updated_at: document.updatedAt,
      })
      .where(eq(Page.id, page.id))
      .returning();
    if (!saved)
      throw new TRPCError({ code: "NOT_FOUND", message: "Page not found" });
  }
  return document;
}
