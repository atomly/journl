"use client";

import { useRouter } from "next/navigation";
import { useJournal } from "~/app/(app)/journal/_components/journal-provider";
import { useJournlAgent } from "~/hooks/use-journl-agent";
import { workspaceIdFromPath, workspacePath } from "~/workspaces/paths";
import { createClientTool } from "../../utils/create-client-tool";
import { zNavigateJournalEntryInput } from "./schema";

export function useNavigateJournalEntryTool(
  workspaceId = "",
  isCurrent = () => true,
) {
  const router = useRouter();
  const { openDay, visit } = useJournal();
  const { whenEditorReady, prepareEdits } = useJournlAgent();
  const tool = createClientTool({
    execute: async (toolCall, chat) => {
      const entry = workspacePath(
        `/journal/${toolCall.input.date}`,
        workspaceId,
      );
      // The open journal can go to any of its days, also the one in the address.
      if (visit && workspaceIdFromPath(visit.path) === workspaceId)
        openDay(toolCall.input.date);
      else router.push(entry);
      try {
        await whenEditorReady(`journal-entry:${toolCall.input.date}`);
      } catch {
        void chat.addToolOutput({
          output: {
            message:
              "The target journal entry editor is not ready. Open it and retry.",
            status: "error",
          },
          tool: toolCall.toolName,
          toolCallId: toolCall.toolCallId,
        });
        return;
      }
      if (!isCurrent()) return;
      if (!prepareEdits(`journal-entry:${toolCall.input.date}`))
        throw new Error("The destination changed before writing became ready.");
      void chat.addToolOutput({
        output: {
          link: entry,
          message: "Navigating to the requested journal entry.",
        },
        tool: toolCall.toolName,
        toolCallId: toolCall.toolCallId,
      });
    },
    inputSchema: zNavigateJournalEntryInput,
    name: "navigateJournalEntry",
  });
  return tool;
}
