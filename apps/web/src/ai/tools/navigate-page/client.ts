"use client";

import { useRouter } from "next/navigation";
import { useJournlAgent } from "~/hooks/use-journl-agent";
import { workspacePath } from "~/workspaces/paths";
import { createClientTool } from "../../utils/create-client-tool";
import { zNavigatePageInput } from "./schema";

export function useNavigatePageTool(workspaceId = "", isCurrent = () => true) {
  const router = useRouter();
  const { whenEditorReady, prepareEdits } = useJournlAgent();
  const tool = createClientTool({
    execute: async (toolCall, chat) => {
      const page = workspacePath(`/pages/${toolCall.input.id}`, workspaceId);
      router.push(page);
      try {
        await whenEditorReady(`page:${toolCall.input.id}`);
      } catch {
        void chat.addToolOutput({
          output: {
            message: "The target page editor is not ready. Open it and retry.",
            status: "error",
          },
          tool: toolCall.toolName,
          toolCallId: toolCall.toolCallId,
        });
        return;
      }
      if (!isCurrent()) return;
      if (!prepareEdits(`page:${toolCall.input.id}`))
        throw new Error("The destination changed before writing became ready.");
      void chat.addToolOutput({
        output: {
          link: page,
          message: "Navigating to the requested page.",
        },
        tool: toolCall.toolName,
        toolCallId: toolCall.toolCallId,
      });
    },
    inputSchema: zNavigatePageInput,
    name: "navigatePage",
  });
  return tool;
}
