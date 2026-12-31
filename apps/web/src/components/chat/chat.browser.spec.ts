import type { Route } from "@playwright/test";
import { createUIMessageStream, createUIMessageStreamResponse } from "ai";
import { browserFixture } from "~/testing/browser/data";
import { expect, test } from "~/testing/browser/fixtures";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

/** Answer a question, without a real model. */
async function answer(route: Route, text: string) {
  const response = createUIMessageStreamResponse({
    stream: createUIMessageStream({
      execute: ({ writer }) => {
        writer.write({ id: "answer", type: "text-start" });
        writer.write({ delta: text, id: "answer", type: "text-delta" });
        writer.write({ id: "answer", type: "text-end" });
      },
    }),
  });
  await route.fulfill({
    body: await response.text(),
    contentType: "text/event-stream",
    headers: { "x-vercel-ai-ui-message-stream": "v1" },
  });
}

test("a question gets an answer from the chosen model, with links into the app", async ({
  page,
  isMobile,
}) => {
  const asked: string[] = [];
  await page.route("**/api/ai/journl-agent", async (route) => {
    asked.push(route.request().postDataJSON().model);
    await answer(route, "Look at [your journal](/journal).");
  });
  await page.goto(`${home}/pages`);
  if (isMobile)
    await page.getByRole("button", { name: "Toggle Chat Drawer" }).click();
  const chat = page
    .getByRole("region", { exact: true, name: "Chat" })
    .filter({ visible: true });
  await chat.getByRole("button", { name: /^Model: / }).click();
  await page
    .getByRole("menuitemradio", { exact: true, name: "GPT-6 Luna" })
    .click();
  await chat.getByPlaceholder("Ask anything...").fill("Where do I write?");
  await chat.getByRole("button", { name: "Send message" }).click();
  await expect(chat.getByText("Where do I write?")).toBeVisible();
  await chat.getByRole("link", { name: "your journal" }).click();
  await expect(page).toHaveURL(/\/journal$/);
  expect(asked).toEqual(["openai/gpt-6-luna"]);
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
    // The browser has canceled the request by then.
    await answer(route, "## Useful answer").catch(() => {});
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
    await answer(route, "## Useful answer");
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
