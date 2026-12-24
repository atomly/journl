import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { embed, generateText } from "ai";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

type Call = { body: unknown; model: unknown; path?: string; token?: string };

/** A local gateway that records what the app sends. */
const calls: Call[] = [];
const server = createServer(async (request, response) => {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk);
  calls.push({
    body: JSON.parse(Buffer.concat(chunks).toString()),
    model:
      header(request, "ai-language-model-id") ?? header(request, "ai-model-id"),
    path: request.url,
    token: request.headers.authorization,
  });
  response.writeHead(200, { "Content-Type": "application/json" });
  response.end(
    JSON.stringify(
      request.url?.endsWith("/embedding-model")
        ? { embeddings: [[0.1, 0.2]], usage: { tokens: 2 } }
        : {
            content: [{ text: "Hello", type: "text" }],
            finishReason: { raw: "stop", unified: "stop" },
            usage: { inputTokens: { total: 1 }, outputTokens: { total: 1 } },
            warnings: [],
          },
    ),
  );
});

function header(request: IncomingMessage, name: string) {
  return request.headers[name];
}

beforeEach(async () => {
  calls.length = 0;
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  vi.stubEnv("CI", "1");
  vi.stubEnv("AI_GATEWAY_API_KEY", "test-key");
  vi.stubEnv("AI_GATEWAY_URL", `http://127.0.0.1:${port}/v4/ai`);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.resetModules();
  await new Promise((resolve) => server.close(resolve));
});

test("each task uses the model in its setting, and the rest keep theirs", async () => {
  vi.stubEnv("AI_CHECKER_MODEL", "anthropic/claude-haiku-4.5");
  const { models } = await import("./models");
  await generateText({ model: models.checker, prompt: "Hi" });
  await generateText({ model: models.research, prompt: "Hi" });
  expect(calls.map(({ model }) => model)).toEqual([
    "anthropic/claude-haiku-4.5",
    "openai/gpt-5-nano",
  ]);
  expect(calls[0]?.token).toBe("Bearer test-key");
});

test("chat uses the chosen model and never answers with another", async () => {
  const { models } = await import("./models");
  await generateText({ model: models.chat(), prompt: "Hi" });
  await generateText({
    model: models.chat("openai/gpt-6-luna"),
    prompt: "Hi",
  });
  expect(calls.map(({ model }) => model)).toEqual([
    "openai/gpt-5-mini",
    "openai/gpt-6-luna",
  ]);
  for (const { body } of calls)
    expect(body).not.toHaveProperty("providerOptions.gateway.models");
});

test("lookup names a fallback model and keeps the options of the call", async () => {
  const { models } = await import("./models");
  await generateText({
    model: models.lookup,
    prompt: "Hi",
    providerOptions: { openai: { reasoningEffort: "low", store: false } },
  });
  expect(calls[0]).toMatchObject({
    body: {
      providerOptions: {
        gateway: { models: ["openai/gpt-5-mini"] },
        openai: { reasoningEffort: "low", store: false },
      },
    },
    model: "openai/gpt-5-nano",
  });
});

test("embeddings keep the model that stored vectors came from", async () => {
  const { models } = await import("./models");
  await embed({ model: models.embedding, value: "Hi" });
  expect(calls[0]).toMatchObject({
    model: "openai/text-embedding-3-small",
    path: "/v4/ai/embedding-model",
  });
});

test("OpenAI's web search reaches the gateway as a provider tool", async () => {
  const { models, webSearch } = await import("./models");
  await generateText({
    model: models.research,
    prompt: "Hi",
    tools: { webSearch },
  });
  expect(calls[0]?.body).toMatchObject({
    tools: [{ id: "openai.web_search", type: "provider" }],
  });
});
