import { documentMarkdown } from "@acme/document";
import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { workspaceReader } from "./workspace-reader";

export const temporalJournalSearch = createTool({
  description: `Search journal entries between two dates.

Use for:
- date-range requests (for example: last week, last month, last quarter)
- explicit ranges between two dates
- single-day lookups by setting from and to to the same date

Compose with semantic search when topical filtering is also needed.`,
  execute: async ({ from, to }, context) => {
    const reader = await workspaceReader(context?.requestContext);
    if (!reader) return [];
    const results = await reader.api.journal.getBetween({
      from,
      readFrom: reader.readFrom,
      to,
    });

    return await Promise.all(
      results.map(async (result) => {
        const markdown = result.blocks
          ? await documentMarkdown(result.blocks)
          : "";
        return {
          content: markdown,
          date: result.date,
          id: result.id,
          link: `/w/${result.workspace_id}/journal/${result.date}`,
        };
      }),
    );
  },
  id: "temporal-journal-search",
  inputSchema: z.object({
    from: z
      .string()
      .describe(
        "The start date of the search in ISO 8601 format (YYYY-MM-DD for dates and YYYY-MM-DDThh:mm:ssTZD)",
      ),
    to: z
      .string()
      .describe(
        "The end date of the search in ISO 8601 format (YYYY-MM-DD for dates and YYYY-MM-DDThh:mm:ssTZD)",
      ),
  }),
  outputSchema: z.array(
    z.object({
      content: z.string(),
      date: z.string(),
      id: z.string(),
      link: z.string(),
    }),
  ),
});
