import { expect, test } from "~/testing/browser/fixtures";

test("keyboard resizing stays within bounds for each sidebar", async ({
  page,
}, info) => {
  test.skip(info.project.name === "mobile-webkit", "Desktop resize separators");
  await page.setViewportSize({ height: 1000, width: 1440 });
  await page.goto("/explore");
  await expect(page.locator("header[data-hidden]")).toContainText("Explore");
  await expect(
    page
      .locator("header[data-hidden]")
      .getByRole("button", { exact: true, name: "Entries" }),
  ).toHaveCount(0);
  const navigation = page.getByRole("separator", { name: "Resize navigation" });
  const assistant = page.getByRole("separator", { name: "Resize assistant" });
  await expect(navigation).toHaveAttribute("aria-valuenow", "216");
  await navigation.focus();
  await page.keyboard.press("End");
  await expect(navigation).toHaveAttribute("aria-valuenow", "320");
  await page.keyboard.press("ArrowLeft");
  await expect(navigation).toHaveAttribute("aria-valuenow", "312");
  await page.keyboard.press("Home");
  await expect(navigation).toHaveAttribute("aria-valuenow", "200");
  await expect(assistant).toHaveAttribute("aria-valuenow", "400");
  await assistant.focus();
  await page.keyboard.press("End");
  await expect(assistant).toHaveAttribute("aria-valuenow", "520");
  await page.keyboard.press("Home");
  await expect(assistant).toHaveAttribute("aria-valuenow", "360");
  await expect(navigation).toHaveAttribute("aria-valuenow", "200");
});

test("mobile navigation sheet restores focus", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile-webkit", "Mobile sheet");
  await page.setViewportSize({ height: 844, width: 390 });
  await page.goto("/journal");
  const trigger = page
    .getByRole("button", { exact: true, name: "Toggle Sidebar" })
    .first();
  await trigger.click();
  const sheet = page.getByRole("dialog", { name: "Notebook navigation" });
  await expect(sheet).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).not.toBeVisible();
  await expect(trigger).toBeFocused();
});

test("assistant controls update live width, restore focus and retain independent navigation", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop-chromium", "Desktop panel controls");
  await page.setViewportSize({ height: 1000, width: 1440 });
  await page.goto("/explore");
  const assistant = page.getByRole("separator", { name: "Resize assistant" });
  await page
    .getByRole("button", { exact: true, name: "Expand assistant" })
    .click();
  await expect(assistant).toHaveAttribute("aria-valuenow", "704");
  await page
    .getByRole("button", { exact: true, name: "Default assistant width" })
    .click();
  await expect(assistant).toHaveAttribute("aria-valuenow", "400");
  await page
    .getByRole("button", { exact: true, name: "Close assistant" })
    .click();
  await expect(
    page.getByRole("button", { exact: true, name: "Toggle Chat Sidebar" }),
  ).toBeFocused();
  await expect(
    page.getByRole("button", { exact: true, name: "Close assistant" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("separator", { name: "Resize navigation" }),
  ).toHaveAttribute("aria-valuenow", "216");
  await page
    .getByRole("button", { exact: true, name: "Toggle Chat Sidebar" })
    .click();
  await expect(assistant).toHaveAttribute("aria-valuenow", "400");
  await expect(
    page.locator('[data-side="left"][data-slot="sidebar"]'),
  ).toHaveAttribute("data-state", "expanded");
});

test("Journal date controls open the calendar and navigate to today", async ({
  page,
  isMobile,
}) => {
  if (!isMobile) await page.setViewportSize({ height: 1080, width: 1920 });
  await page.goto("/journal/2000-01-01");
  await expect(
    page.locator('.better-editor-tiptap[contenteditable="true"]').first(),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { exact: true, name: "Search notes" }),
  ).toBeInViewport();
  if (page.viewportSize()?.width !== 390)
    await expect(
      page.getByRole("link", { exact: true, name: "Journal" }),
    ).toHaveAttribute("aria-current", "page");
  if (!isMobile) {
    const header = page.locator("header[data-hidden]");
    const modes = header
      .locator('[data-slot="header-actions"]')
      .getByRole("group", { name: "Journal view" });
    await expect(modes.getByRole("button", { name: "Entries" })).toBeVisible();
    await expect(modes.getByRole("button", { name: "Timeline" })).toBeVisible();
    const date = header.getByRole("button", { name: "Browse journal dates" });
    await expect(date).toHaveText("Jan 1");
    await date.click();
    await expect(page.getByRole("grid")).toBeVisible();
    await expect(
      page.getByRole("button", { exact: true, name: "Today" }),
    ).toBeVisible();

    await page.setViewportSize({ height: 900, width: 620 });
    await expect(page.getByRole("grid")).toBeHidden();
  }
  await page
    .getByRole("button", { exact: true, name: "Journal route menu" })
    .click();
  const menu = page.getByRole("dialog", { name: "Journal" });
  await expect(menu).toBeVisible();
  const modes = menu.getByRole("group", { name: "Journal view" });
  await expect(modes.getByRole("button", { name: "Entries" })).toBeVisible();
  await page
    .getByRole("button", { exact: true, name: "Browse dates / history" })
    .click();
  await expect(page.getByRole("grid")).toBeVisible();
  await page.keyboard.press("Escape");
  await page
    .getByRole("button", { exact: true, name: "Journal route menu" })
    .click();
  await expect(
    page.getByRole("button", { exact: true, name: "Timeline" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { exact: true, name: "Today" }),
  ).toBeVisible();
  await page.getByRole("button", { exact: true, name: "Today" }).click();
  await expect(page).not.toHaveURL(/2000-01-01/);
  const back = page.getByRole("link", { name: "Back to Journal" });
  await expect(back).toBeVisible();
  await back.click();
  await expect(page).toHaveURL(/\/journal$/);
  await expect(back).toHaveCount(0);

  await page.goto("/explore");
  const exploreHeader = page.locator("header[data-hidden]");
  await expect(
    exploreHeader.getByText("Explore", { exact: true }),
  ).toBeVisible();
  await expect(
    exploreHeader.getByText("Threads and connections"),
  ).toBeVisible();
  await expect(
    exploreHeader.getByRole("button", { name: "Explore route menu" }),
  ).toHaveCount(0);
});

test("dirty page session and assistant draft survive panel changes", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "desktop-chromium",
    "Desktop panel composition",
  );
  await page.setViewportSize({ height: 1000, width: 1440 });
  await page.goto("/pages/00000000-0000-4000-8000-000000000025");
  await page.route("**/api/trpc/pages.saveTransactions**", (route) =>
    route.abort(),
  );
  const editor = page
    .locator('.better-editor-tiptap[contenteditable="true"]')
    .first();
  await editor.fill("Unsaved shell session remains mounted");
  const node = await editor.elementHandle();
  await page.getByPlaceholder("New page").fill("Unsaved shell title");
  await expect(page.locator("header[data-hidden]")).toContainText(
    "Unsaved shell title",
  );
  const message = page
    .getByRole("textbox", { exact: true, name: "Message" })
    .filter({ visible: true });
  await expect(message).toBeEnabled();
  await message.fill("Retained assistant draft");
  await page
    .getByRole("button", { exact: true, name: "Close assistant" })
    .click();
  await page
    .getByRole("button", { exact: true, name: "Toggle Sidebar" })
    .click();
  await page
    .getByRole("button", { exact: true, name: "Toggle Chat Sidebar" })
    .click();
  await expect(message).toHaveValue("Retained assistant draft");
  expect(await node?.evaluate((element) => element.isConnected)).toBe(true);
  await expect(editor).toContainText("Unsaved shell session remains mounted");
  await expect(
    page.getByRole("button", { name: "Review drafts" }),
  ).toBeVisible();
});

test("mobile assistant dismissal restores focus and retains draft and editor scroll", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "mobile-webkit", "Mobile assistant sheet");
  await page.goto("/journal/2000-01-01");
  const editor = page
    .locator('.better-editor-tiptap[contenteditable="true"]')
    .first();
  await expect(editor).toBeVisible();
  const retainedEditor = await editor.elementHandle();
  const scroller = page.locator("[data-app-container]");
  await scroller.evaluate((element) => {
    element.scrollTop = 600;
  });
  const scrollTop = await scroller.evaluate((element) => element.scrollTop);
  const trigger = page.getByRole("button", {
    exact: true,
    name: "Toggle Chat Drawer",
  });
  await trigger.click();
  const sheet = page.getByRole("dialog", { name: "Ask Journl" });
  await expect(sheet).toBeVisible();
  const message = sheet.getByRole("textbox", { exact: true, name: "Message" });
  await expect(message).toBeEnabled();
  await message.fill("Retained mobile assistant draft");
  await sheet
    .getByRole("button", { exact: true, name: "Close assistant" })
    .click();
  await expect(sheet).not.toBeVisible();
  await expect(trigger).toBeFocused();
  expect(await retainedEditor?.evaluate((element) => element.isConnected)).toBe(
    true,
  );
  expect(await scroller.evaluate((element) => element.scrollTop)).toBe(
    scrollTop,
  );
  await trigger.click();
  await expect(message).toHaveValue("Retained mobile assistant draft");
  await page.keyboard.press("Escape");
  await expect(sheet).not.toBeVisible();
  await expect(trigger).toBeFocused();
});

test("live pointer resize overlays before the center minimum and cancellation restores widths", async ({
  baseURL,
  page,
  context,
}, info) => {
  test.skip(info.project.name !== "desktop-chromium", "Desktop live resize");
  await page.setViewportSize({ height: 1000, width: 1440 });
  await context.addCookies([
    {
      name: "journl:preferences",
      url: baseURL,
      value: encodeURIComponent(
        JSON.stringify({
          appSidebarOpen: true,
          appSidebarWidthRem: 13.5,
          chatSidebarOpen: true,
          chatSidebarWidthRem: 32.5,
          journalTimelineView: "entries",
        }),
      ),
    },
  ]);
  await page.goto("/pages/00000000-0000-4000-8000-000000000025");
  const navigation = page.getByRole("separator", { name: "Resize navigation" });
  await expect(navigation).toHaveAttribute("aria-valuenow", "216");
  const handle = await navigation.boundingBox();
  if (!handle) throw new Error("Navigation resize handle unavailable");
  await page.mouse.move(
    handle.x + handle.width / 2,
    handle.y + handle.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    handle.x + handle.width / 2 + 100,
    handle.y + handle.height / 2,
    { steps: 5 },
  );
  await expect(page.locator("[data-app-container]")).toHaveAttribute(
    "inert",
    "",
  );
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(navigation).toHaveAttribute("aria-valuenow", "216");
  await expect(
    page.getByRole("separator", { name: "Resize assistant" }),
  ).toHaveAttribute("aria-valuenow", "520");
  await expect(page.locator("[data-app-container]")).not.toHaveAttribute(
    "inert",
    "",
  );
});
