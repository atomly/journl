import type { DocumentOperation } from "@acme/document";
import type { Page } from "@playwright/test";
import { createUIMessageStream, createUIMessageStreamResponse } from "ai";
import { z } from "zod";

const zRequest = z.object({ blocks: z.array(z.object({ id: z.string() })) });
const zChat = z.object({
  messages: z.array(
    z.object({
      parts: z.array(
        z.object({ state: z.string().optional(), type: z.string() }),
      ),
    }),
  ),
});

/** Let the assistant answer every message by writing in the open note. */
export async function assistantWrites(page: Page) {
  await page.route("**/api/ai/journl-agent", async (route) => {
    const { messages } = zChat.parse(route.request().postDataJSON());
    const written = messages
      .at(-1)
      ?.parts.some(
        ({ state, type }) =>
          type === "tool-write" && state?.startsWith("output-"),
      );
    const response = createUIMessageStreamResponse({
      stream: createUIMessageStream({
        execute: ({ writer }) => {
          writer.write({ messageId: crypto.randomUUID(), type: "start" });
          writer.write({ type: "start-step" });
          if (written) {
            // Without words of its own, the chat asks for the answer again.
            const id = crypto.randomUUID();
            writer.write({ id, type: "text-start" });
            writer.write({ delta: "Done.", id, type: "text-delta" });
            writer.write({ id, type: "text-end" });
          } else
            writer.write({
              input: {},
              toolCallId: crypto.randomUUID(),
              toolName: "write",
              type: "tool-input-available",
            });
          writer.write({ type: "finish-step" });
          writer.write({
            finishReason: written ? "stop" : "tool-calls",
            type: "finish",
          });
        },
      }),
    });
    await route.fulfill({
      body: await response.text(),
      headers: Object.fromEntries(response.headers),
    });
  });
}

/**
 * Answer for the model that writes. The test sees each request, and decides
 * when and how it ends.
 */
export async function modelAnswers(page: Page) {
  const waiting: ((request: Awaiting) => void)[] = [];
  const asked: Awaiting[] = [];
  await page.route("**/api/ai/document-writer", (route) => {
    const { blocks } = zRequest.parse(route.request().postDataJSON());
    const request: Awaiting = {
      /** Send these events of the stream at once, and end it. */
      answer: (...events) =>
        route.fulfill({
          body: events
            .map((event) => `data: ${JSON.stringify(event)}\n\n`)
            .join(""),
          headers: {
            "content-type": "text/event-stream",
            "x-vercel-ai-ui-message-stream": "v1",
          },
        }),
      id: blocks[0]?.id ?? "",
    };
    const next = waiting.shift();
    if (next) next(request);
    else asked.push(request);
  });
  return {
    /** How many requests nobody has looked at yet. */
    count: () => asked.length,
    next: () =>
      new Promise<Awaiting>((resolve) => {
        const request = asked.shift();
        if (request) resolve(request);
        else waiting.push(resolve);
      }),
  };
}

type Awaiting = {
  answer: (...events: object[]) => Promise<void>;
  /** The first block that the assistant may change. */
  id: string;
};

/** The events of an edit that succeeds. */
export const edited = (...operations: DocumentOperation[]) => [
  { data: { operations, status: "generated" }, type: "data-document-edit" },
  { finishReason: "stop", type: "finish" },
];
