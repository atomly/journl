// @vitest-environment jsdom

import { Chat } from "@ai-sdk/react";
import type { UIMessage } from "ai";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, expect, test, vi } from "vitest";
import { InvalidClientToolCall } from "~/ai/utils/create-client-tool";
import { testWorkspaceSelection } from "~/testing/workspace";
import { useWriteTool } from "./client";

const fixture = vi.hoisted(() => {
  const run = vi.fn();
  return {
    active: true,
    claimed: false,
    entry: { id: "page:one", session: { run } },
    run,
  };
});
vi.mock("~/hooks/use-journl-agent", () => ({
  useJournlAgent: () => ({
    claimWriteRun: () => {
      if (fixture.claimed) return false;
      fixture.claimed = true;
      return true;
    },
    getEditors: () =>
      fixture.active ? new Map([["page:one", fixture.entry]]) : new Map(),
    getEditTarget: () => fixture.entry,
    getModel: () => "openai/gpt-6-luna",
    getReasoning: () => "instant",
  }),
}));

beforeEach(() => {
  fixture.claimed = false;
  fixture.run.mockClear();
});

test("the real SDK queue completes one writing run and rejects repeated calls", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.run.mockResolvedValue({ message: "Applied", status: "applied" });
  let tool: ReturnType<typeof useWriteTool> | undefined;
  function MountTool() {
    tool = useWriteTool(testWorkspaceSelection);
    return null;
  }
  const host = document.createElement("div");
  const root = createRoot(host);
  await act(async () => root.render(<MountTool />));
  const chat = new Chat<UIMessage>({
    onToolCall: async ({ toolCall }) => {
      await tool?.execute(toolCall, chat);
    },
    transport: {
      reconnectToStream: async () => null,
      sendMessages: async () =>
        new ReadableStream({
          start(controller) {
            controller.enqueue({ messageId: "assistant", type: "start" });
            controller.enqueue({ type: "start-step" });
            for (const toolCallId of ["write-one", "write-two"])
              controller.enqueue({
                input: {},
                toolCallId,
                toolName: "write",
                type: "tool-input-available",
              });
            controller.enqueue({ type: "finish-step" });
            controller.enqueue({ finishReason: "tool-calls", type: "finish" });
            controller.close();
          },
        }),
    },
  });
  try {
    await chat.sendMessage({ text: "Rewrite this paragraph" });
    expect(chat.status).toBe("ready");
    expect(chat.lastMessage?.parts).toContainEqual(
      expect.objectContaining({
        output: {
          message: "Applied",
          status: "applied",
          targetEditor: "page:one",
        },
        state: "output-available",
        toolCallId: "write-one",
        type: "tool-write",
      }),
    );
    expect(fixture.run).toHaveBeenCalledExactlyOnceWith({
      conversation: [],
      instruction: "Rewrite this paragraph",
      model: "openai/gpt-6-luna",
      reasoningEffort: "low",
      workspace: testWorkspaceSelection,
    });
    expect(chat.lastMessage?.parts).toContainEqual(
      expect.objectContaining({
        output: expect.objectContaining({
          message: expect.stringContaining("already used its writing run"),
          status: "error",
        }),
        state: "output-available",
        toolCallId: "write-two",
        type: "tool-write",
      }),
    );
  } finally {
    await chat.stop();
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});

test("a stale captured target is rejected instead of writing in the newly active document", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.active = false;
  fixture.run.mockClear();
  let tool: ReturnType<typeof useWriteTool> | undefined;
  function Mount() {
    tool = useWriteTool(testWorkspaceSelection);
    return null;
  }
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(<Mount />));
  const chat = new Chat<UIMessage>({});
  const output = vi.spyOn(chat, "addToolOutput").mockResolvedValue();
  try {
    await tool?.execute(
      {
        input: {},
        toolCallId: "stale",
        toolName: "write",
      },
      chat,
    );
    expect(fixture.run).not.toHaveBeenCalled();
    expect(output).toHaveBeenCalledWith(
      expect.objectContaining({
        output: expect.objectContaining({ status: "error" }),
      }),
    );
  } finally {
    fixture.active = true;
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});

test("obsolete model-controlled targeting is rejected before starting an edit", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.run.mockClear();
  let tool: ReturnType<typeof useWriteTool> | undefined;
  function Mount() {
    tool = useWriteTool(testWorkspaceSelection);
    return null;
  }
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(<Mount />));
  try {
    expect(() =>
      tool?.execute(
        {
          input: {
            agentPrompt: "Add lorem ipsum",
            reasoningEffort: "minimal",
            targetEditor: "page:old-target",
          },
          toolCallId: "reported-failure",
          toolName: "write",
        },
        new Chat<UIMessage>({}),
      ),
    ).toThrow(InvalidClientToolCall);
    expect(fixture.run).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
