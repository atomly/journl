import { browserFixture } from "~/testing/browser/data";
import {
  expect,
  journalEditor,
  requests,
  test,
} from "~/testing/browser/fixtures";
import { pageEditor, pageText, saveStatus } from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

test("mobile navigation sheet restores focus", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile-webkit", "Mobile sheet");
  await page.setViewportSize({ height: 844, width: 390 });
  await page.goto(`${home}/journal`);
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

test("Journal date controls open the calendar and navigate to today", async ({
  page,
  isMobile,
}) => {
  if (!isMobile) await page.setViewportSize({ height: 1080, width: 1920 });
  await page.goto(`${home}/journal/2000-01-01`);
  await expect(pageEditor(page).first()).toBeVisible();
  await expect(
    page.getByRole("button", { exact: true, name: "Search notes" }),
  ).toBeInViewport();
  const header = page.locator("header[data-hidden]");
  const calendar = page.getByRole("grid");
  if (isMobile) {
    await header
      .getByRole("button", { name: "January 1, 2000, open calendar" })
      .click();
    await expect(calendar).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(calendar).toBeHidden();
  } else {
    await expect(
      page.getByRole("link", { exact: true, name: "Journal" }),
    ).toHaveAttribute("aria-current", "page");
    await expect(header).toContainText("January 1, 2000");
    // Next to Ask Journl the calendar opens from the header.
    const button = header.getByRole("button", {
      exact: true,
      name: "Calendar",
    });
    await expect(calendar).toBeHidden();
    await button.click();
    await expect(calendar).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(calendar).toBeHidden();
    await expect(button).toBeFocused();
    await page
      .getByRole("button", { exact: true, name: "Close assistant" })
      .click();
    await expect(calendar).toBeVisible();
    await expect(button).toHaveCount(0);
    await page.setViewportSize({ height: 900, width: 900 });
    await expect(calendar).toBeHidden();
    await expect(button).toBeVisible();
  }
  await header.getByRole("button", { exact: true, name: "Today" }).click();
  await expect(page).toHaveURL(/\/journal$/);
  await expect(page.locator("[data-journal-day]").first()).toContainText(
    "· Today",
  );

  await page.goto(`${home}/explore`);
  const exploreHeader = page.locator("header[data-hidden]");
  await expect(
    exploreHeader.getByText("Explore", { exact: true }),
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
  await page.goto(`${home}/pages/00000000-0000-4000-8000-000000000025`);
  await page.route(requests.saves, (route) => route.abort());
  const editor = pageText(page);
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
  await expect(saveStatus(page)).toContainText("Offline");
});

test("mobile assistant dismissal restores focus and retains draft and editor scroll", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "mobile-webkit", "Mobile assistant sheet");
  await page.goto(`${home}/journal/2000-01-01`);
  const editor = journalEditor(page, "2000-01-01");
  await expect(editor).toBeEditable();
  const retainedEditor = await editor.elementHandle();
  const scroller = page.locator("[data-app-container]");
  await scroller.evaluate((element) => {
    // The journal holds the opened day in place until someone scrolls.
    element.dispatchEvent(new WheelEvent("wheel", { bubbles: true }));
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
