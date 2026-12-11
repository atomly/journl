import { randomUUID } from "node:crypto";
import { createCollaborativeDocument } from "@acme/better-editor/engine/collaboration";
import type { DocumentOperation } from "@acme/document";
import { createUIMessageStream, createUIMessageStreamResponse } from "ai";
import { expect, test } from "~/testing/browser/fixtures";

test("chat creates and writes a page, edits it unfocused, then opens it and writes again", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "desktop-chromium",
    "Desktop page/editor navigation acceptance",
  );
  let pageId: string | undefined;
  let writes = 0;
  type ToolPart = {
    type: string;
    state?: string;
    toolCallId?: string;
    output?: { page?: { id: string }; status?: string };
  };
  // Model the server-owned turn across latest-message tool continuations.
  const turns = new Map<string, { text: string; parts: ToolPart[] }>();
  const bulletId = randomUUID();
  const contexts: {
    activeEditors: string[];
    view: { name: string; id?: string };
  }[] = [];
  await page.route("**/api/ai/journl-agent", async (route) => {
    const body = route.request().postDataJSON();
    contexts.push(body.context);
    expect(body.messages).toHaveLength(1);
    const input = body.messages[0];
    if (input.role === "user")
      turns.set(body.threadId, {
        parts: [],
        text:
          input.parts.find((part: { type: string }) => part.type === "text")
            ?.text ?? "",
      });
    const turn = turns.get(body.threadId);
    if (!turn) throw new Error("Missing server-side mock turn");
    if (input.role === "assistant") {
      for (const part of input.parts as ToolPart[]) {
        if (!part.toolCallId) continue;
        turn.parts = [
          ...turn.parts.filter(
            (previous) => previous.toolCallId !== part.toolCallId,
          ),
          part,
        ];
      }
    }
    const { text, parts } = turn;
    const created = parts.find(
      (part: { type: string; state?: string }) =>
        part.type === "tool-createPage" && part.state === "output-available",
    );
    const opened = parts.find(
      (part: { type: string; state?: string }) =>
        part.type === "tool-navigatePage" && part.state === "output-available",
    );
    const written = parts.find(
      (part: { type: string; state?: string }) =>
        part.type === "tool-write" && part.state === "output-available",
    );
    if (created?.output?.page?.id) pageId = created.output.page.id;
    const response = createUIMessageStreamResponse({
      stream: createUIMessageStream({
        execute: ({ writer }) => {
          writer.write({ messageId: randomUUID(), type: "start" });
          writer.write({ type: "start-step" });
          if (text === "Create a page and write a recipe" && !created)
            writer.write({
              input: { title: "AI page lifecycle" },
              toolCallId: "create",
              toolName: "createPage",
              type: "tool-input-available",
            });
          else if (text === "Open the recipe and update it" && !opened)
            writer.write({
              input: { id: pageId },
              toolCallId: "open",
              toolName: "navigatePage",
              type: "tool-input-available",
            });
          else if (!written) {
            expect(pageId).toBeDefined();
            expect(body.context.activeEditors).toEqual([`page:${pageId}`]);
            expect(body.context.view).toMatchObject({
              id: pageId,
              name: "page",
            });
            writer.write({
              input: {},
              toolCallId: `write-${writes}`,
              toolName: "write",
              type: "tool-input-available",
            });
          } else {
            expect(written.output?.status).toBe("applied");
            writer.write({ id: "done", type: "text-start" });
            writer.write({ delta: "Done.", id: "done", type: "text-delta" });
            writer.write({ id: "done", type: "text-end" });
          }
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
  await page.route("**/api/ai/document-writer", async (route) => {
    const request = route.request().postDataJSON();
    writes++;
    expect(request.targetEditor).toBe(`page:${pageId}`);
    expect(request.blocks).toEqual([]);
    const { protocol, revision, runId } = request.collaboration;
    // Stand in for the writer service. Publish its edit through the real session
    // transport so the chat tab must receive the new content from the server.
    const sync = await page.request.get("/api/trpc/pageCollaboration.sync", {
      params: {
        input: JSON.stringify({ json: { pageId, protocol, revision: -1 } }),
      },
    });
    expect(sync.ok(), await sync.text()).toBe(true);
    const baseline = (await sync.json()).result.data.json;
    expect(baseline.revision).toBe(revision);
    const replica = createCollaborativeDocument({
      update: Buffer.from(baseline.update, "base64"),
    });
    const id = replica.blocks()[0]?.id;
    if (!id) throw new Error("Missing initial block");
    const operations: DocumentOperation[] = [
      {
        data: {
          content: `Recipe revision ${writes}`,
          props: { level: 2 },
          type: "heading",
        },
        id,
        type: "update",
      },
    ];
    if (writes === 1)
      operations.push({
        afterId: id,
        block: {
          content: "Chipotle steak",
          id: bulletId,
          type: "bulletListItem",
        },
        parentId: null,
        type: "insert",
      });
    const update = replica.edit(operations);
    replica.destroy();
    if (!update) throw new Error("Missing writer update");
    const saved = await page.request.post(
      "/api/trpc/pageCollaboration.commit",
      {
        data: {
          json: {
            action: {
              base: revision,
              kind: "human",
              update: Buffer.from(update).toString("base64"),
            },
            id: runId,
            pageId,
            protocol,
          },
        },
      },
    );
    expect(saved.ok(), await saved.text()).toBe(true);
    const receipt = (await saved.json()).result.data.json;
    const response = createUIMessageStreamResponse({
      stream: createUIMessageStream({
        execute: ({ writer }) => {
          writer.write({ type: "start" });
          writer.write({
            data: {
              changed: true,
              revision: receipt.revision,
              status: "committed",
            },
            type: "data-document-edit",
          });
          writer.write({ finishReason: "stop", type: "finish" });
        },
      }),
    });
    await route.fulfill({
      body: await response.text(),
      headers: Object.fromEntries(response.headers),
    });
  });
  const openChat = async () => {
    const toggle = page.getByRole("button", {
      exact: true,
      name: "Toggle Chat Sidebar",
    });
    if (await toggle.isVisible()) await toggle.click();
  };
  const ask = async (text: string) => {
    const composer = page
      .getByPlaceholder("Ask anything...")
      .filter({ visible: true });
    await composer.fill(text);
    await composer.press("Enter");
  };
  await page.goto("/journal/1987-02-08");
  await openChat();
  await ask("Create a page and write a recipe");
  await expect(page).toHaveURL(/\/pages\/[^/]+$/);
  const content = page
    .locator(
      '.journl-document-editor .better-editor-tiptap[contenteditable="true"]',
    )
    .first();
  await expect(
    content.locator('[data-better-editor-body="heading"]'),
  ).toHaveText("Recipe revision 1");
  await expect(page.locator("[data-save-status]")).toContainText("Saved", {
    timeout: 60_000,
  });
  await ask("Update the current page");
  await expect(
    content.locator('[data-better-editor-body="heading"]'),
  ).toHaveText("Recipe revision 2");
  await expect(content.locator(`[data-block-id="${bulletId}"]`)).toContainText(
    "Chipotle steak",
  );
  await expect(page.locator("[data-save-status]")).toContainText("Saved", {
    timeout: 60_000,
  });
  await page.goto("/journal/1987-02-09");
  await openChat();
  await ask("Open the recipe and update it");
  await expect(
    content.locator('[data-better-editor-body="heading"]'),
  ).toHaveText("Recipe revision 3");
  await expect(page.locator("[data-save-status]")).toContainText("Saved", {
    timeout: 60_000,
  });
  await page.reload();
  await expect(
    content.locator('[data-better-editor-body="heading"]'),
  ).toHaveText("Recipe revision 3");
  expect(writes).toBe(3);
  expect(
    contexts.some(
      (context) =>
        context.view.id === pageId &&
        context.activeEditors[0] === `page:${pageId}`,
    ),
  ).toBe(true);
});
