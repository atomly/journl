import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { parseBlock } from "@acme/document";
import { afterAll, beforeEach, expect, test, vi } from "vitest";

/**
 * Runs the real agents against a stand-in gateway. Mastra treats direct OpenAI
 * models specially, so these check what still works when the gateway is between.
 */
const mocks = vi.hoisted(() => ({
  env: {
    AI_CHECKER_MODEL: "openai/gpt-5-mini",
    AI_GATEWAY_API_KEY: "test-key",
    AI_GATEWAY_URL: "",
    AI_RESEARCH_MODEL: "openai/gpt-5-mini",
  },
  usage: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("~/env", () => ({ env: mocks.env }));
vi.mock("~/workflows/model-usage", () => ({ startModelUsage: mocks.usage }));

let request: Record<string, unknown>;
let parts: unknown[] = [];
const server = createServer(async (incoming, response) => {
  const chunks: Buffer[] = [];
  for await (const chunk of incoming) chunks.push(chunk);
  request = JSON.parse(Buffer.concat(chunks).toString());
  response.writeHead(200, { "Content-Type": "text/event-stream" });
  for (const part of parts) response.write(`data: ${JSON.stringify(part)}\n\n`);
  response.end("data: [DONE]\n\n");
});

const text = (value: string) => [
  { id: "t", type: "text-start" },
  { delta: value, id: "t", type: "text-delta" },
  { id: "t", type: "text-end" },
];
const finish = {
  finishReason: { raw: "stop", unified: "stop" },
  type: "finish",
  usage: {
    inputTokens: { cacheRead: 0, cacheWrite: 0, noCache: 10, total: 10 },
    outputTokens: { reasoning: 3, text: 17, total: 20 },
  },
};

await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address() as AddressInfo;
mocks.env.AI_GATEWAY_URL = `http://127.0.0.1:${port}/v4/ai`;

// The agents read the gateway's address when they load, so they load after the
// server has one. Loading them here, and not in a test, keeps the seconds that
// it takes on a busy computer out of a test's time limit.
const { checkDocumentEdit } = await import("./document-writer-check");
const { researchPublicWeb } = await import("./public-research");

afterAll(() => new Promise((resolve) => server.close(resolve)));
beforeEach(() => mocks.usage.mockClear());

test("research returns sources and counts OpenAI's searches", async () => {
  parts = [
    { type: "stream-start", warnings: [] },
    {
      input: "{}",
      providerExecuted: true,
      toolCallId: "search",
      toolName: "webSearch",
      type: "tool-call",
    },
    {
      result: { action: { query: "shade plants", type: "search" } },
      toolCallId: "search",
      toolName: "webSearch",
      type: "tool-result",
    },
    {
      id: "s",
      sourceType: "url",
      title: "Shade plants",
      type: "source",
      url: "https://example.com/shade",
    },
    ...text("Ferns like shade."),
    finish,
  ];
  await expect(researchPublicWeb("shade plants", "owner")).resolves.toEqual({
    findings: "Ferns like shade.",
    sources: [{ title: "Shade plants", url: "https://example.com/shade" }],
  });
  expect(request).toMatchObject({
    providerOptions: { openai: { maxToolCalls: 3, store: false } },
    tools: [{ id: "openai.web_search", type: "provider" }],
  });
  expect(mocks.usage).toHaveBeenCalledWith(
    expect.objectContaining({
      metrics: expect.arrayContaining([
        { quantity: 10, unit: "input_tokens" },
        { quantity: 1, unit: "web_search_calls" },
      ]),
      modelId: "openai/gpt-5-mini",
      modelProvider: "gateway",
    }),
  );
});

test("the edit checker still asks for strict JSON", async () => {
  parts = [
    { type: "stream-start", warnings: [] },
    ...text('{"unmetRequirements":["Expected two rows."]}'),
    finish,
  ];
  const block = parseBlock({ content: [], id: "a", type: "paragraph" });
  await expect(
    checkDocumentEdit({
      after: [block],
      onUsage: vi.fn(),
      request: {
        blocks: [block],
        instruction: "Add two rows",
        scope: { type: "document" },
      } as unknown as Parameters<typeof checkDocumentEdit>[0]["request"],
      signal: new AbortController().signal,
      userId: "owner",
    }),
  ).resolves.toEqual(["Expected two rows."]);
  expect(request).toMatchObject({
    providerOptions: { openai: { strictJsonSchema: true } },
    responseFormat: {
      schema: {
        additionalProperties: false,
        required: ["unmetRequirements"],
      },
      type: "json",
    },
  });
});
