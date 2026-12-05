import { expect, test } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";

test("a second tab catches up in place and receives a guarded agent edit", async ({
  page,
  context,
}, info) => {
  const origin = new URL(info.project.use.baseURL ?? "http://127.0.0.1:3100")
    .origin;
  const signIn = await page.request.post("/api/auth/sign-in/email", {
    data: { email: browserFixture.email, password: browserFixture.password },
    headers: { Origin: origin },
  });
  expect(signIn.ok(), await signIn.text()).toBe(true);
  const created = await page.request.post("/api/trpc/pages.create", {
    data: { json: { title: "Collaborative editor acceptance" } },
  });
  expect(created.ok(), await created.text()).toBe(true);
  const {
    result: {
      data: {
        json: { id },
      },
    },
  } = await created.json();
  await page.goto(`/pages/${id}`);
  await page.getByRole("button", { name: "Enable collaboration" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: /^Live$/ }),
  ).toBeVisible();
  const first = page.getByRole("textbox", { name: "Document editor" });
  await expect(first).toBeEditable();
  await first.focus();
  await page.keyboard.insertText("Original paragraph");
  await expect(
    page.getByRole("button", { name: "Run scripted agent" }),
  ).toBeEnabled();

  const tab = await context.newPage();
  await tab.goto(`/pages/${id}`);
  const second = tab.getByRole("textbox", { name: "Document editor" });
  await expect(second).toBeEditable();
  const original = await second.innerText();

  // Isolate one tab's transport rather than dropping the shared browser context offline.
  await tab.route("**/api/trpc/pageCollaboration.sync?*", (route) =>
    route.abort(),
  );
  await expect(
    tab.getByRole("status").filter({ hasText: "Offline" }),
  ).toBeVisible();
  await expect(
    tab.getByRole("document", { name: "Document content" }),
  ).toHaveAttribute("contenteditable", "false");

  await first.locator("p").first().click();
  await page.keyboard.press("End");
  await page.keyboard.insertText(" from the other tab");
  await expect(first).toContainText("from the other tab");
  await expect(
    page.getByRole("button", { name: "Run scripted agent" }),
  ).toBeEnabled();

  let navigations = 0;
  tab.on("framenavigated", (frame) => {
    if (frame === tab.mainFrame()) navigations++;
  });
  await tab.unroute("**/api/trpc/pageCollaboration.sync?*");
  await tab.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(second).toBeEditable();
  await expect(second).toContainText("from the other tab");
  expect(navigations).toBe(0);

  await page.getByRole("button", { name: "Run scripted agent" }).click();
  await expect(second).toHaveText("Rewritten by the scripted agent.");
  await page.getByRole("button", { name: "Undo agent edit" }).click();
  await expect(second).toContainText(`${original.trim()} from the other tab`);
  await expect(first).toContainText("from the other tab");
  await first.focus();
  // WebKit's End key is platform-dependent. Place the DOM caret at the end.
  await first
    .locator("p")
    .first()
    .evaluate((paragraph) => {
      window.getSelection()?.collapse(paragraph, paragraph.childNodes.length);
    });
  const commitRoute = "**/api/trpc/pageCollaboration.commit*";
  const syncRoute = "**/api/trpc/pageCollaboration.sync?*";
  let startSync!: () => void;
  let resumeSync!: () => void;
  const syncStarted = new Promise<void>((resolve) => {
    startSync = resolve;
  });
  const syncReleased = new Promise<void>((resolve) => {
    resumeSync = resolve;
  });
  let paragraphSaved = false;
  await page.route(commitRoute, async (route) => {
    const response = await route.fetch();
    paragraphSaved = response.ok();
    await route.fulfill({ response });
  });
  await page.route(syncRoute, async (route) => {
    if (paragraphSaved) {
      startSync();
      await syncReleased;
    }
    await route.continue();
  });
  try {
    await page.keyboard.press("Enter");
    await syncStarted;
    await page.keyboard.insertText("Typed before sync");
  } finally {
    resumeSync();
  }
  await expect(second).toContainText("Typed before sync");
  await page.unroute(commitRoute);
  await page.unroute(syncRoute);
  await page.keyboard.press("Enter");
  await expect(first.locator("p").last()).toHaveText("");
  await page.keyboard.type("/heading 2");
  await expect(
    page.getByRole("option", { exact: true, name: "Heading 2" }),
  ).toBeVisible();
  await page.keyboard.press("Enter");
  await page.keyboard.insertText("Shared heading");
  await expect(second.getByRole("heading", { level: 2 })).toHaveText(
    "Shared heading",
  );

  const saved = await page.request.get("/api/trpc/pages.getById", {
    params: { input: JSON.stringify({ json: { id } }) },
  });
  expect(saved.ok(), await saved.text()).toBe(true);
  const {
    result: {
      data: {
        json: { blocks },
      },
    },
  } = await saved.json();
  expect(blocks).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        content: [expect.objectContaining({ text: "Shared heading" })],
        type: "heading",
      }),
    ]),
  );

  await tab.reload();
  await expect(second).toContainText("from the other tab");
  await expect(second.getByRole("heading", { level: 2 })).toHaveText(
    "Shared heading",
  );
  await tab.close();
});
