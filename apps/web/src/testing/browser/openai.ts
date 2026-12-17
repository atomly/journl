import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const VECTOR_DIMENSIONS = 1536;

/**
 * Stand in for OpenAI, so the app under test needs no special cases.
 *
 * It accepts embeddings, which the app creates in the background after every
 * edit. It refuses everything else like an invalid API key would. Tests that
 * need a model response mock the app's own route.
 */
export async function startOpenAIStub() {
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const reply = (status: number, body: unknown) => {
        response.writeHead(status, { "Content-Type": "application/json" });
        response.end(JSON.stringify(body));
      };
      if (!request.url?.endsWith("/embeddings")) {
        reply(401, {
          error: {
            code: "invalid_api_key",
            message: "Browser tests do not call OpenAI.",
            type: "invalid_request_error",
          },
        });
        return;
      }
      const { input } = JSON.parse(Buffer.concat(chunks).toString());
      const values = Array.isArray(input) ? input : [input];
      reply(200, {
        data: values.map((_, index) => ({
          embedding: Array(VECTOR_DIMENSIONS).fill(0.01),
          index,
          object: "embedding",
        })),
        model: "text-embedding-3-small",
        object: "list",
        usage: { prompt_tokens: values.length, total_tokens: values.length },
      });
    });
  });
  await new Promise<void>((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve()),
  );
  const { port } = server.address() as AddressInfo;
  return {
    close: () => server.close(),
    url: `http://127.0.0.1:${port}/v1`,
  };
}
