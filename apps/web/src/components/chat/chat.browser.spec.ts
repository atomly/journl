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
  const composer = chat.getByPlaceholder("Ask anything...");
  // An iPhone zooms in on smaller letters.
  if (isMobile) await expect(composer).toHaveCSS("font-size", "16px");
  await composer.fill("Where do I write?");
  await chat.getByRole("button", { name: "Send message" }).click();
  await expect(chat.getByText("Where do I write?")).toBeVisible();
  await chat.getByRole("link", { name: "your journal" }).click();
  await expect(page).toHaveURL(/\/journal$/);
  expect(asked).toEqual(["openai/gpt-6-luna"]);
});
