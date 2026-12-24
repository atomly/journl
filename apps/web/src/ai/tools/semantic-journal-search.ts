import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { workspacePath } from "~/workspaces/paths";
import { workspaceReader } from "./workspace-reader";

export const semanticJournalSearch = createTool({
  description: `Semantic search over journal entries (daily notes).

Use when the user asks to:
- find when they talked about something
- spot patterns in a theme
- retrieve moments tied to a specific topic or emotion`,
  execute: async ({ limit, query, threshold }, context) => {
    const api = await workspaceReader(context?.requestContext);
    if (!api) return [];
    const results = await api.journal.getRelevantEntries({
      limit: limit,
      query: query,
      threshold: threshold,
    });

    return results.map((result) => ({
      content: result.chunk_markdown_text,
      date: result.date,
      document_id: result.document_id,
      link: workspacePath(`/journal/${result.date}`, result.workspace_id),
      similarity: result.similarity,
    }));
  },
  id: "semantic-journal-search",
  inputSchema: z.object({
    limit: z.number().describe("The number of results to return").default(5),
    query: z.string().describe("The query to search the journal for"),
    threshold: z
      .number()
      .describe("The similarity threshold to return results")
      .default(0.1),
  }),
  outputSchema: z.array(
    z.object({
      content: z.string(),
      date: z.string(),
      document_id: z.string().uuid(),
      link: z.string(),
      similarity: z.number(),
    }),
  ),
});
