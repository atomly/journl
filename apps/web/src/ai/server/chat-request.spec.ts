import { describe, expect, it } from "vitest";
import { testWorkspaceSelection } from "~/testing/workspace";
import { InvalidChatRequest, parseJournlChatRequest } from "./chat-request";

const request = {
  context: {
    activeEditors: ["page:my-page"],
    currentDate: "2026-11-05",
    highlightedText: ["A passage"],
    reasoning: "thinking",
    view: { id: "my-page", name: "page", title: "My page" },
  },
  messages: [
    {
      id: "m1",
      parts: [{ text: "Find my notes", type: "text" }],
      role: "user",
    },
  ],
  workspace: testWorkspaceSelection,
};

describe("chat request boundary", () => {
  it("retains SDK messages and consumer context while discarding execution overrides", async () => {
    const result = await parseJournlChatRequest({
      ...request,
      agentId: "other-agent",
      context: { ...request.context, user: { name: "Impersonated" } },
      maxSteps: 999,
      memory: { resource: "another-user", thread: "another-thread" },
    });
    expect(result).toEqual(request);
    expect(result.context).not.toHaveProperty("user");
  });

  it("accepts a model from the list", async () => {
    const model = "openai/gpt-6-luna";
    await expect(
      parseJournlChatRequest({ ...request, model }),
    ).resolves.toEqual({ ...request, model });
  });

  it("preserves completed client tool messages for automatic continuations", async () => {
    const message = {
      id: "m2",
      parts: [
        {
          input: { title: "New page" },
          output: { targetEditor: "page:new" },
          state: "output-available",
          toolCallId: "call1",
          type: "tool-createPage",
        },
      ],
      role: "assistant",
    };
    const result = await parseJournlChatRequest({
      ...request,
      messages: [...request.messages, message],
      trigger: "submit-message",
    });
    expect(result.messages.at(-1)).toEqual(message);
    expect(result.trigger).toBe("submit-message");
  });

  it.each([
    null,
    { ...request, messages: [] },
    { ...request, messages: [{ parts: "invalid", role: "user" }] },
    { ...request, context: { ...request.context, reasoning: "invalid" } },
    { ...request, context: { ...request.context, activeEditors: ["invalid"] } },
    { ...request, trigger: "unknown" },
    { ...request, workspace: undefined },
    { ...request, model: "openai/gpt-6-astra" },
  ])("rejects malformed input before creating a run", async (body) => {
    await expect(parseJournlChatRequest(body)).rejects.toBeInstanceOf(
      InvalidChatRequest,
    );
  });
});

it("accepts new input without replaying a stored Mastra error part", async () => {
  const { toAISdkMessages } = await import("@mastra/ai-sdk/ui");
  const history = toAISdkMessages(
    [
      {
        content: {
          format: 2,
          parts: [
            {
              error: {
                message: "A historical provider failure",
                name: "Error",
              },
              type: "error",
            },
          ],
        },
        createdAt: new Date(),
        id: "old-error",
        role: "assistant",
      },
    ],
    { version: "v7" },
  );
  await expect(
    parseJournlChatRequest({
      ...request,
      messages: [...history, ...request.messages],
    }),
  ).rejects.toBeInstanceOf(InvalidChatRequest);
  expect((await parseJournlChatRequest(request)).messages).toEqual(
    request.messages,
  );
});
