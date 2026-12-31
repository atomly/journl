import { browserFixture } from "~/testing/browser/data";
import { createNote } from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import { pageEditor } from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

test("keyboard resizing stays within bounds for each sidebar", async ({
  page,
}, info) => {
  test.skip(info.project.name === "mobile-webkit", "Desktop resize separators");
  await page.setViewportSize({ height: 1000, width: 1440 });
  await page.goto(`${home}/explore`);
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

test("assistant controls update live width, restore focus and retain independent navigation", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop-chromium", "Desktop panel controls");
  await page.setViewportSize({ height: 1000, width: 1440 });
  await page.goto(`${home}/explore`);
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
        }),
      ),
    },
  ]);
  await page.goto(`${home}/pages/00000000-0000-4000-8000-000000000025`);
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

test("closing the assistant keeps the question and the note", async ({
  isMobile,
  page,
}) => {
  const note = await createNote(page, "Seeds");
  await page.goto(note.url);
  const editor = pageEditor(page);
  await editor.fill("Basil");
  const open = page.getByRole("button", {
    exact: true,
    name: isMobile ? "Toggle Chat Drawer" : "Toggle Chat Sidebar",
  });
  if (isMobile) await open.click();
  const question = page
    .getByRole("textbox", { exact: true, name: "Message" })
    .filter({ visible: true });
  await question.fill("When do I sow this?");
  await page
    .getByRole("button", { exact: true, name: "Close assistant" })
    .click();
  await expect(open).toBeFocused();
  await expect(editor).toHaveText("Basil");
  await open.click();
  await expect(question).toHaveValue("When do I sow this?");
});
