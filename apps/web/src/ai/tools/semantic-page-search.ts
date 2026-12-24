import { createTool } from "@mastra/core/tools";
import z from "zod";
import { workspaceReader } from "./workspace-reader";

export const semanticPageSearch = createTool({
  description: `Semantic search over pages.

Use when the user asks to:
- find notes on a topic
- summarize or synthesize material
- pull related notes across pages

Returns multiple relevant results from different pages that should be analyzed and synthesized.`,
  execute: async ({ limit, query, threshold }, context) => {
    const reader = await workspaceReader(context?.requestContext);
    if (!reader) return [];
    const result = await reader.api.pages.getRelevantPages({
      limit,
      query,
      readFrom: reader.readFrom,
      threshold,
    });

    return result.map((result) => ({
      content: result.chunk_markdown_text,
      document_id: result.document_id,
      link: `/w/${result.workspace_id}/pages/${result.page_id}`,
      page_id: result.page_id,
      page_title: result.page_title,
      similarity: result.similarity,
    }));
  },
  id: "semantic-page-search",
  inputSchema: z.object({
    limit: z.number().describe("The number of results to return").default(5),
    query: z.string().describe("The query to search the pages for"),
    threshold: z
      .number()
      .describe("The similarity threshold to return results")
      .default(0.1),
  }),
  outputSchema: z.array(
    z.object({
      content: z.string(),
      document_id: z.string().uuid(),
      link: z.string(),
      page_id: z.string(),
      page_title: z.string(),
      similarity: z.number(),
    }),
  ),
});
