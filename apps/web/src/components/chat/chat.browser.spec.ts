import { createUIMessageStream, createUIMessageStreamResponse } from "ai";
import { browserFixture } from "~/testing/browser/data";
import { expect, observePageErrors, test } from "~/testing/browser/fixtures";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

async function responseBody() {
  return createUIMessageStreamResponse({
    stream: createUIMessageStream({
      execute: ({ writer }) => {
        writer.write({ messageId: "ui-elements-response", type: "start" });
        writer.write({ id: "reasoning", type: "reasoning-start" });
        writer.write({
          delta: "I checked the requested note.",
          id: "reasoning",
          type: "reasoning-delta",
        });
        writer.write({ id: "reasoning", type: "reasoning-end" });
        writer.write({
          dynamic: true,
          input: { query: "example" },
          providerExecuted: true,
          toolCallId: "search",
          toolName: "webSearch",
          type: "tool-input-available",
        });
        writer.write({
          dynamic: true,
          output: { message: "Found one source" },
          providerExecuted: true,
          toolCallId: "search",
          type: "tool-output-available",
        });
        writer.write({ id: "answer", type: "text-start" });
        writer.write({
          delta:
            "## Useful answer\n\n- First item\n- Second item\n\n[Open journal](/journal)\n\n```typescript\nconst answer = 42;\n```",
          id: "answer",
          type: "text-delta",
        });
        writer.write({ id: "answer", type: "text-end" });
        writer.write({
          sourceId: "source",
          title: "Source reference",
          type: "source-url",
          url: "https://example.invalid/reference",
        });
        writer.write({ finishReason: "stop", type: "finish" });
      },
    }),
  }).text();
}

test("AI Elements render messages, reasoning, tools, markdown and sources in desktop and mobile chat", async ({
  page,
  context,
}, info) => {
  const errors = await observePageErrors(page);
  const requested: [model: string, reasoning: string][] = [];
  await page.route("**/api/ai/journl-agent", async (route) => {
    const { context, model } = route.request().postDataJSON();
    requested.push([model, context.reasoning]);
    await route.fulfill({
      body: await responseBody(),
      contentType: "text/event-stream",
      headers: { "x-vercel-ai-ui-message-stream": "v1" },
    });
  });
  if (info.project.name === "desktop-chromium")
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(`${home}/journal/1987-03-06`);
  const mobile = info.project.name === "mobile-webkit";
  const toggle = page.getByRole("button", {
    exact: true,
    name: mobile ? "Toggle Chat Drawer" : "Toggle Chat Sidebar",
  });
  if (await toggle.isVisible()) await toggle.click();
  const panel = page
    .getByRole("region", { exact: true, name: "Chat" })
    .filter({ visible: true });
  const composer = panel.getByPlaceholder("Ask anything...");
  await composer.fill("Find a useful answer");
  await panel
    .getByRole("button", { exact: true, name: "Send message" })
    .click();
  await expect(panel.locator('[data-chat-role="user"]').last()).toContainText(
    "Find a useful answer",
  );
  const response = panel.locator('[data-chat-role="assistant"]').last();
  await expect(
    response.getByRole("heading", { exact: true, name: "Useful answer" }),
  ).toBeVisible();
  await expect(response.getByRole("listitem")).toHaveCount(2);
  const activity = response.getByRole("button", {
    exact: true,
    name: "Activity · 1 action Complete",
  });
  await expect(activity).toHaveAttribute("aria-expanded", "false");
  await expect(
    response.getByRole("button", { exact: true, name: "Thought" }),
  ).toBeHidden();
  await activity.click();
  await expect(
    response.getByRole("button", { exact: true, name: "Thought" }),
  ).toBeVisible();
  await response.getByRole("button", { exact: true, name: "Thought" }).click();
  await expect(response).toContainText("I checked the requested note.");
  await response
    .getByRole("button", { exact: true, name: "Search web Complete" })
    .click();
  await expect(response).toContainText("Found one source");
  const sources = response.getByRole("button", {
    exact: true,
    name: "Activity · 1 source Complete",
  });
  await expect(sources).toHaveAttribute("aria-expanded", "false");
  await sources.click();
  await expect(
    response.getByRole("link", { name: /Source reference/ }),
  ).toHaveAttribute("href", "https://example.invalid/reference");
  await expect(response.locator('[data-slot="code-block"]')).toContainText(
    "const answer = 42;",
  );
  if (!mobile) {
    await response.locator('[data-slot="code-block-copy-button"]').click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      "const answer = 42;",
    );
    await response
      .getByRole("button", { exact: true, name: "Copy response" })
      .click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
      "## Useful answer",
    );
  }
  const model = panel.getByRole("button", { name: /^Model: / });
  await expect(model).toHaveAccessibleName("Model: GPT-5 Mini");
  await model.click();
  await page
    .getByRole("menuitemradio", { exact: true, name: "GPT-6 Luna" })
    .click();
  await expect(model).toHaveAccessibleName("Model: GPT-6 Luna");
  await model.click();
  await page
    .getByRole("menuitemradio", { exact: true, name: "Thinking" })
    .click();
  await expect(model).toHaveAccessibleName("Model: GPT-6 Luna, thinking");
  await composer.fill("Ask the other model");
  await panel
    .getByRole("button", { exact: true, name: "Send message" })
    .click();
  await expect
    .poll(() => requested)
    .toEqual([
      ["openai/gpt-5-mini", "instant"],
      ["openai/gpt-6-luna", "thinking"],
    ]);
  await expect(
    panel.getByRole("button", { exact: true, name: "Send message" }),
  ).toBeVisible();
  await response
    .getByRole("link", { exact: true, name: "Open journal" })
    .click();
  await expect(page).toHaveURL(/\/journal$/);
  if (mobile) await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("chat cancellation stops the native request and leaves the composer usable", async ({
  page,
}, info) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/ai/journl-agent", async (route) => {
    await gate;
    await route
      .fulfill({
        body: await responseBody(),
        contentType: "text/event-stream",
        headers: { "x-vercel-ai-ui-message-stream": "v1" },
      })
      .catch(() => {});
  });
  try {
    await page.goto(`${home}/journal/1987-03-07`);
    const mobile = info.project.name === "mobile-webkit";
    const toggle = page.getByRole("button", {
      exact: true,
      name: mobile ? "Toggle Chat Drawer" : "Toggle Chat Sidebar",
    });
    if (await toggle.isVisible()) await toggle.click();
    const panel = page
      .getByRole("region", { exact: true, name: "Chat" })
      .filter({ visible: true });
    const composer = panel.getByPlaceholder("Ask anything...");
    if (mobile) await expect(composer).toHaveCSS("font-size", "16px");
    await composer.fill("A request to cancel");
    const send = panel.getByRole("button", {
      exact: true,
      name: "Send message",
    });
    if (mobile) await send.tap();
    else await send.click();
    await panel.getByRole("button", { exact: true, name: "Cancel" }).click();
    await expect(
      panel.getByRole("button", { exact: true, name: "Send message" }),
    ).toBeVisible();
    release();
    await composer.fill("Next request");
    await expect(composer).toHaveValue("Next request");
    await expect(
      panel.getByRole("heading", { exact: true, name: "Useful answer" }),
    ).toHaveCount(0);
  } finally {
    release();
  }
});

test("a failed assistant response can be retried without losing the prompt", async ({
  page,
  isMobile,
}) => {
  let requests = 0;
  await page.route("**/api/ai/journl-agent", async (route) => {
    requests++;
    if (requests === 1) {
      await route.abort("failed");
      return;
    }
    await route.fulfill({
      body: await responseBody(),
      contentType: "text/event-stream",
      headers: { "x-vercel-ai-ui-message-stream": "v1" },
    });
  });
  await page.goto(`${home}/journal/1987-03-07`);
  const toggle = page.getByRole("button", {
    exact: true,
    name: isMobile ? "Toggle Chat Drawer" : "Toggle Chat Sidebar",
  });
  if (await toggle.isVisible()) await toggle.click();
  const panel = page
    .getByRole("region", { exact: true, name: "Chat" })
    .filter({ visible: true });
  const draft = panel.getByRole("textbox", { name: "Message" });
  await draft.fill("Find a useful note");
  await panel.getByRole("button", { name: "Send message" }).click();
  const failure = panel.getByRole("alert");
  await expect(failure).toContainText("Could not complete the response");
  await failure.getByRole("button", { name: "Retry response" }).click();
  await expect(
    panel.getByRole("heading", { name: "Useful answer" }),
  ).toBeVisible();
  await expect(failure).toHaveCount(0);
  await expect(
    panel.getByText("Find a useful note", { exact: true }),
  ).toHaveCount(1);
});
