import { and, eq, sql } from "@acme/db";
import { db } from "@acme/db/client";
import {
  Document,
  DocumentEmbedding,
  DocumentEmbeddingOutbox,
  type zInsertDocumentEmbedding,
} from "@acme/db/schema";
import { USAGE_UNITS } from "@acme/db/usage";
import { documentBlocks, documentMarkdown } from "@acme/document";
import { type ChunkParams, MDocument } from "@mastra/rag";
import { embedMany } from "ai";
import removeMarkdown from "remove-markdown";
import { FatalError, sleep } from "workflow";
import { start } from "workflow/api";
import { z } from "zod/v4";

import { models } from "~/ai/models";
import { startModelUsage } from "./model-usage";
import { createTransaction } from "./utils/transaction";

const EMBEDDING_DEBOUNCE_DELAY = "30s";

const CHUNK_PARAMS: ChunkParams = {
  strategy: "semantic-markdown",
};

const REMOVE_MARKDOWN_PARAMS: Parameters<typeof removeMarkdown>[1] = {
  gfm: true,
  listUnicodeChar: "",
  stripListLeaders: true,
  useImgAltText: true,
};

const zDocumentEmbeddingInput = z.object({ documentId: z.uuid() });

type DocumentEmbeddingInput = z.infer<typeof zDocumentEmbeddingInput>;

/** Start the workflow. Callers go through `dispatchDocumentEmbedding`. */
export async function startDocumentEmbedding(input: DocumentEmbeddingInput) {
  await start(runDocumentEmbedding, [input]);
}

type DocumentEmbeddingResult = {
  documentId: string;
  reason?: string;
  status: "completed" | "skipped";
};

/**
 * Refresh the embeddings of one document after its author stops typing.
 *
 * Live editing saves several times a second, so one run covers a whole writing
 * session. It waits until the document has been quiet for a while, embeds it,
 * and ends only when no newer edit arrived in the meantime.
 */
export async function runDocumentEmbedding(
  input: DocumentEmbeddingInput,
): Promise<DocumentEmbeddingResult> {
  "use workflow";

  const { documentId } = await validateDocumentEmbeddingInput(input);

  while (true) {
    await sleep(EMBEDDING_DEBOUNCE_DELAY);

    const pending = await checkPendingEmbedding(documentId);
    if (pending === "none")
      return {
        documentId,
        reason: "Nothing left to embed",
        status: "skipped",
      };
    if (pending === "editing") continue;

    try {
      const result = await embedDocument(documentId);
      if (result.finished)
        return { documentId, reason: result.reason, status: "completed" };
    } catch (error) {
      throw new FatalError(
        error instanceof Error ? error.message : "Unknown error",
      );
    }
  }
}

async function validateDocumentEmbeddingInput(
  input: DocumentEmbeddingInput,
): Promise<DocumentEmbeddingInput> {
  "use step";

  return zDocumentEmbeddingInput.parse(input);
}

/**
 * See whether the document is ready to embed. Also records that this run is
 * alive, so recovery does not start a second one.
 */
async function checkPendingEmbedding(
  documentId: string,
): Promise<"none" | "editing" | "ready"> {
  "use step";

  const [row] = await db
    .update(DocumentEmbeddingOutbox)
    .set({ dispatched_at: sql`now()` })
    .where(eq(DocumentEmbeddingOutbox.document_id, documentId))
    .returning({
      quiet: sql<boolean>`${DocumentEmbeddingOutbox.due_at} <= now()`,
    });
  if (!row) return "none";
  return row.quiet ? "ready" : "editing";
}

/** Embed the saved version and remove its outbox row. Not finished if it changed meanwhile. */
async function embedDocument(
  documentId: string,
): Promise<{ finished: boolean; reason?: string }> {
  "use step";

  const document = await getDocumentEmbeddingRecord(documentId);
  if (!document) return { finished: true, reason: "Document not found" };

  const blocks = documentBlocks(document.block_nodes, document.block_edges);
  const markdown = blocks ? await documentMarkdown(blocks) : "";

  if (!removeMarkdown(markdown, REMOVE_MARKDOWN_PARAMS)) {
    return {
      finished: await replaceEmbeddings(document, []),
      reason: "The markdown is empty.",
    };
  }

  const mDocument = MDocument.fromMarkdown(markdown);
  const chunks = await mDocument.chunk(CHUNK_PARAMS);

  if (chunks.length === 0) {
    return {
      finished: await replaceEmbeddings(document, []),
      reason: "No chunks were produced from markdown.",
    };
  }

  const { embeddings, usage } = await embedMany({
    maxRetries: 5,
    model: models.embedding,
    values: chunks.map((chunk) => chunk.text),
  });

  await startModelUsage({
    metrics: [{ quantity: usage.tokens, unit: USAGE_UNITS.TOKENS }],
    modelId: models.embedding.modelId,
    modelProvider: models.embedding.provider,
    userId: document.user_id,
  });

  const insertions: z.infer<typeof zInsertDocumentEmbedding>[] = [];

  for (const [index, embedding] of embeddings.entries()) {
    const chunk = chunks.at(index);

    if (!chunk) {
      continue;
    }

    const chunkText = chunk.text;
    const rawText = removeMarkdown(chunkText, REMOVE_MARKDOWN_PARAMS);

    if (!chunkText || !rawText) {
      continue;
    }

    insertions.push({
      chunk_id: index,
      chunk_markdown_text: chunkText,
      chunk_raw_text: rawText,
      document_id: document.id,
      metadata: {
        documentTitle: chunk.metadata.documentTitle,
        excerptKeywords: chunk.metadata.excerptKeywords,
        sectionSummary: chunk.metadata.sectionSummary,
      },
      model: models.embedding.modelId,
      user_id: document.user_id,
      vector: embedding,
      workspace_id: document.workspace_id,
    });
  }

  if (insertions.length === 0) {
    return {
      finished: await replaceEmbeddings(document, []),
      reason: "No insertions were made because the document was empty.",
    };
  }

  return { finished: await replaceEmbeddings(document, insertions) };
}
embedDocument.maxRetries = 0;

/**
 * Store embeddings and complete the outbox row together.
 *
 * @returns False, with nothing changed, if the document was edited after it was read.
 */
async function replaceEmbeddings(
  document: DocumentEmbeddingRecord,
  insertions: z.infer<typeof zInsertDocumentEmbedding>[],
) {
  return await createTransaction(async (tx) => {
    const [current] = await tx
      .select({ updatedAt: Document.updated_at })
      .from(Document)
      .where(
        and(
          eq(Document.id, document.id),
          eq(Document.user_id, document.user_id),
          eq(Document.workspace_id, document.workspace_id),
        ),
      )
      .for("update");
    if (current?.updatedAt !== document.updated_at) return false;
    await tx
      .delete(DocumentEmbedding)
      .where(eq(DocumentEmbedding.document_id, document.id));
    if (insertions.length)
      await tx.insert(DocumentEmbedding).values(insertions);
    await tx
      .delete(DocumentEmbeddingOutbox)
      .where(eq(DocumentEmbeddingOutbox.document_id, document.id));
    return true;
  });
}

async function getDocumentEmbeddingRecord(documentId: string) {
  return await db.query.Document.findFirst({
    where: { id: documentId },
    with: {
      block_edges: true,
      block_nodes: true,
    },
  });
}

type DocumentEmbeddingRecord = NonNullable<
  Awaited<ReturnType<typeof getDocumentEmbeddingRecord>>
>;
