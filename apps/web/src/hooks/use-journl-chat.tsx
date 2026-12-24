import { Chat } from "@ai-sdk/react";
import {
  type ChatInit,
  DefaultChatTransport,
  type HttpChatTransportInitOptions,
  lastAssistantMessageIsCompleteWithToolCalls,
  type UIMessage,
} from "ai";
import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { getChatRootThreadId } from "~/ai/chat-thread";
import type { JournlAgentContext } from "~/ai/mastra/agents/journl-agent-context";
import { useCreatePageTool } from "~/ai/tools/create-page/client";
import { useNavigateJournalEntryTool } from "~/ai/tools/navigate-journal-entry/client";
import { useNavigatePageTool } from "~/ai/tools/navigate-page/client";
import { useWriteTool } from "~/ai/tools/write/client";
import {
  type ClientTool,
  InvalidClientToolCall,
} from "~/ai/utils/create-client-tool";
import {
  editorContext,
  includesActiveWorkspace,
  type WorkspaceSelection,
} from "~/ai/workspace-scope";
import { env } from "~/env";
import { useWorkspaces } from "~/workspaces/use-workspaces";
import { useWorkspaceId } from "~/workspaces/workspace-scope";
import { useChatBranches } from "./use-chat-branches";
import { useJournlAgent } from "./use-journl-agent";

const JournlChatContext = createContext<{
  chat: Chat<UIMessage>;
  workspace: WorkspaceSelection;
  setReadFrom: (sources: WorkspaceSelection["readFrom"]) => void;
  conversations: ReturnType<typeof useChatBranches>;
} | null>(null);

type JournlChatProviderProps<Message extends UIMessage = UIMessage> = {
  children: React.ReactNode;
  owner: string;
} & Pick<ChatInit<Message>, "messages"> & {
    transport: Pick<HttpChatTransportInitOptions<Message>, "api">;
  };

export function JournlChatProvider({
  children,
  owner,
  transport,
  messages,
}: JournlChatProviderProps) {
  const {
    getSelections: getAllSelections,
    getEditors,
    getEditTarget,
    getView,
    getModel,
    getReasoning,
    prepareEdits,
    beginEditRequest,
    cancelEdits,
  } = useJournlAgent();

  const activeId = useWorkspaceId();
  const [readFrom, setReadFrom] =
    useState<WorkspaceSelection["readFrom"]>("all");
  const { list } = useWorkspaces();
  // Without a choice there is no picker. A deleted workspace can't be read.
  if (readFrom !== "all") {
    const kept = readFrom.filter((id) => list.some((item) => item.id === id));
    if (list.length < 2) setReadFrom("all");
    else if (kept.length !== readFrom.length) setReadFrom(kept);
  }
  const workspace = useMemo(
    () => ({ activeId, readFrom }),
    [activeId, readFrom],
  );
  const currentWorkspace = useRef(workspace);
  const requestWorkspace = useRef<WorkspaceSelection | null>(null);
  const isCurrent = () =>
    currentWorkspace.current === workspace &&
    requestWorkspace.current === workspace;
  const createPage = useCreatePageTool(workspace.activeId, isCurrent);
  const navigateJournalEntry = useNavigateJournalEntryTool(
    workspace.activeId,
    isCurrent,
  );
  const navigatePage = useNavigatePageTool(workspace.activeId, isCurrent);
  const write = useWriteTool(workspace);
  const tools = useRef(new Map<string, ClientTool<string, Chat<UIMessage>>>());
  const thread = useRef(getChatRootThreadId(owner));
  const [chat] = useState(() => {
    const instance = new Chat({
      messages,
      onToolCall: async ({ toolCall }) => {
        if (env.NODE_ENV === "development") {
          console.debug("[onToolCall]", toolCall);
        }
        // Check if it's a dynamic tool first for proper type narrowing
        if (toolCall.dynamic) {
          return;
        }
        const tool = tools.current.get(toolCall.toolName);
        if (!tool) {
          return;
        }
        try {
          if (
            requestWorkspace.current !== currentWorkspace.current ||
            !includesActiveWorkspace(currentWorkspace.current)
          ) {
            void instance.addToolOutput({
              errorText:
                "This action requires the original workspace to be active and selected.",
              state: "output-error",
              tool: toolCall.toolName,
              toolCallId: toolCall.toolCallId,
            });
            return;
          }
          await tool.execute(toolCall, instance);
        } catch (error) {
          // Keep invalid arguments and failed client actions in the native tool
          // lifecycle. Do not await a queued update inside onToolCall.
          void instance.addToolOutput({
            errorText:
              error instanceof InvalidClientToolCall
                ? error.message
                : "This action could not complete. Please retry.",
            state: "output-error",
            tool: toolCall.toolName,
            toolCallId: toolCall.toolCallId,
          });
        }
      },
      sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
      transport: new DefaultChatTransport({
        ...transport,
        prepareSendMessagesRequest: ({ id, messages, trigger, messageId }) => {
          const selection = currentWorkspace.current;
          const allowed = includesActiveWorkspace(selection);
          if (messages.at(-1)?.role === "user") {
            requestWorkspace.current = selection;
            beginEditRequest();
            if (allowed) prepareEdits();
          } else if (requestWorkspace.current !== selection) {
            throw new Error(
              "The workspace changed. Please send your request again.",
            );
          }
          const selections = allowed ? getAllSelections() : [];
          const view = getView();
          const current = allowed ? getEditTarget() : undefined;
          const doc = current?.editor.state.doc;
          const previewEnd = Math.min(doc?.content.size ?? 0, 4000);

          return {
            body: {
              context: editorContext(
                {
                  activeEditors: Array.from(getEditors().keys()),
                  currentDate: new Date().toLocaleString(),
                  currentEditor:
                    current && doc
                      ? {
                          empty: current.editor.isEmpty,
                          id: current.id,
                          textPreview: doc
                            .textBetween(0, previewEnd, "\n")
                            .slice(0, 4000),
                          truncated: doc.content.size > previewEnd,
                        }
                      : undefined,
                  highlightedText: selections.map(
                    (selection) => selection.text,
                  ),
                  reasoning: getReasoning(),
                  view,
                } satisfies Omit<JournlAgentContext, "user">,
                allowed,
              ),
              messageId,
              // Mastra owns canonical history. Send only new input or the
              // current assistant tool continuation, never restored history.
              messages: messages.slice(-1),
              model: getModel(),
              threadId: thread.current,
              trigger,
              workspace: selection,
            },
            headers: {
              "X-Session-ID": id,
            },
          };
        },
      }),
    });
    const stop = instance.stop;
    instance.stop = async () => {
      cancelEdits();
      await stop();
    };
    return instance;
  });

  // The SDK chat outlives a workspace-specific tRPC client. Bind tools to
  // the latest committed render and never resume an old action against it.
  useLayoutEffect(() => {
    if (currentWorkspace.current !== workspace) {
      requestWorkspace.current = null;
      currentWorkspace.current = workspace;
      if (chat.status === "submitted" || chat.status === "streaming")
        void chat.stop();
    }
    for (const tool of [createPage, navigateJournalEntry, navigatePage, write])
      tools.current.set(tool.name, tool);
  }, [chat, workspace, createPage, navigateJournalEntry, navigatePage, write]);
  const conversations = useChatBranches(chat, owner, thread, currentWorkspace);

  return (
    <JournlChatContext.Provider
      value={{
        chat,
        conversations,
        setReadFrom,
        workspace,
      }}
    >
      {children}
    </JournlChatContext.Provider>
  );
}

export function useJournlChat() {
  const context = useContext(JournlChatContext);
  if (!context) {
    throw new Error("JournlChatContext not found");
  }
  return context;
}
