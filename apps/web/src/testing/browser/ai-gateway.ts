import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const VECTOR_DIMENSIONS = 1536;

/**
 * Stand in for AI Gateway, so the app under test needs no special cases.
 *
 * It accepts embeddings, which the app creates in the background after every
 * edit. It refuses everything else like an invalid API key would. Tests that
 * need a model response mock the app's own route.
 */
export async function startAIGatewayStub() {
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const reply = (status: number, body: unknown) => {
        response.writeHead(status, { "Content-Type": "application/json" });
        response.end(JSON.stringify(body));
      };
      if (!request.url?.endsWith("/embedding-model")) {
        reply(401, {
          error: {
            message: "Browser tests do not call models.",
            type: "authentication_error",
          },
        });
        return;
      }
      const { values } = JSON.parse(Buffer.concat(chunks).toString());
      reply(200, {
        embeddings: values.map(() => Array(VECTOR_DIMENSIONS).fill(0.01)),
        usage: { tokens: values.length },
      });
    });
  });
  await new Promise<void>((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve()),
  );
  const { port } = server.address() as AddressInfo;
  return {
    close: () => server.close(),
    url: `http://127.0.0.1:${port}/v4/ai`,
  };
}
