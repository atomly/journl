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

test("a failed answer can be asked for again, and a cancelled one stays away", {
  tag: "@computer",
}, async ({ page }) => {
  let sendLateAnswer = () => {};
  const cancelled = new Promise<void>((resolve) => {
    sendLateAnswer = resolve;
  });
  const answers = [
    (route: Route) => route.fulfill({ status: 500 }),
    (route: Route) => answer(route, "In spring"),
    async (route: Route) => {
      await cancelled;
      // The browser doesn't wait for this answer any more.
      await answer(route, "Too late").catch(() => {});
    },
    (route: Route) => answer(route, "Beside the shed"),
  ];
  await page.route("**/api/ai/journl-agent", (route) =>
    answers.shift()?.(route),
  );
  await page.goto(`${home}/pages`);
  const chat = page.getByRole("region", { exact: true, name: "Chat" });
  const ask = async (question: string) => {
    await chat.getByPlaceholder("Ask anything...").fill(question);
    await chat.getByRole("button", { name: "Send message" }).click();
  };

  await ask("When did I sow?");
  await chat.getByRole("button", { name: "Retry response" }).click();
  await expect(chat.getByText("In spring")).toHaveCount(1);
  await expect(chat.getByText("When did I sow?")).toHaveCount(1);

  await ask("What did I sow?");
  await chat.getByRole("button", { exact: true, name: "Cancel" }).click();
  sendLateAnswer();
  await ask("Where did I sow?");
  await expect(chat.getByText("Beside the shed")).toBeVisible();
  await expect(chat.getByText("Too late")).toHaveCount(0);
});
