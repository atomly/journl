import { cosineDistance, eq, sql } from "@acme/db";
import { DocumentEmbedding } from "@acme/db/schema";
import { embed } from "ai";
import { models } from "./models";

/**
 * Embed a search query to compare with the stored vectors.
 *
 * Every search must filter on `sameModel`. Vectors from different models can't
 * be compared, and their similarity would look like a real one.
 */
export async function embedQuery(query: string) {
  const { embedding } = await embed({ model: models.embedding, value: query });
  return {
    sameModel: eq(DocumentEmbedding.model, models.embedding.modelId),
    similarity: sql<number>`1 - (${cosineDistance(DocumentEmbedding.vector, embedding)})`,
  };
}
