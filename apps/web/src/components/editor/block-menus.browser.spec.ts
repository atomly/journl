import type { Page } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import {
  createPageFromSidebar,
  expect,
  test,
} from "~/testing/browser/fixtures";
import { settle } from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

async function openPage(page: Page) {
  await page.goto(`${home}/journal`);
  await createPageFromSidebar(page);
  const editor = page.getByRole("textbox", {
    exact: true,
    name: "Document editor",
  });
  await expect(editor).toBeEditable();
  await editor.click();
  return editor;
}

test("the / menu groups its commands and leads to a note link", async ({
  page,
}) => {
  const editor = await openPage(page);
  const menu = page.getByRole("listbox", { name: "Block commands" });
  const option = (name: string) =>
    menu.getByRole("option", { exact: true, name });
  await page.keyboard.type("/");
  for (const group of ["Text", "Lists", "Toggles", "Links", "Structure"])
    await expect(menu.getByRole("group", { name: group })).toBeVisible();
  // The small headings wait until something is typed.
  await expect(option("Heading 3")).toHaveCount(1);
  await expect(option("Heading 4")).toHaveCount(0);
  await expect(option("Toggle heading 4")).toHaveCount(0);
  await page.keyboard.type("heading");
  await expect(option("Heading 6")).toHaveCount(1);
  await expect(option("Toggle heading 6")).toHaveCount(1);
  for (const _ of "heading") await page.keyboard.press("Backspace");
  await page.keyboard.type("link");
  await option("Link to a note").click();
  await expect(menu).toBeHidden();
  await expect(
    page.getByRole("listbox", { name: "Link to a note" }),
  ).toBeVisible();
  await expect(editor).toHaveText("@");
});

test("the block menu changes the type and color of every selected block", async ({
  page,
  isMobile,
}) => {
  test.skip(Boolean(isMobile), "Selects with a mouse");
  const editor = await openPage(page);
  await page.keyboard.type("First");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Second");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Third");

  const area = await editor.boundingBox();
  const first = await editor.getByText("First").boundingBox();
  const second = await editor.getByText("Second").boundingBox();
  if (!area || !first || !second) throw new Error("The text is not on screen");
  await page.mouse.move(area.x + area.width - 8, first.y + 10);
  await page.mouse.down();
  await page.mouse.move(second.x + 20, second.y + 10, { steps: 6 });
  await page.mouse.up();
  await expect(editor.locator("[data-block-selected]")).toHaveCount(2);

  /** A menu is still on screen while it closes, next to the one that opens. */
  const allClosed = () => expect(page.getByRole("menu")).toHaveCount(0);
  const openMenu = async () => {
    await editor.getByText("Second").hover();
    await page.getByRole("button", { name: "Block actions" }).click();
  };
  await openMenu();
  await expect(
    page.getByRole("menuitem", { name: "Delete blocks" }),
  ).toBeVisible();
  await page.getByRole("menuitem", { name: "Turn into" }).click();
  const type = (menu: string, name: string) =>
    page
      .getByRole("menu", { name: menu })
      .getByRole("menuitemradio", { exact: true, name });
  await expect(type("Turn into", "Text")).toBeChecked();
  await type("Turn into", "Heading 2").click();
  await allClosed();
  await expect(editor.locator("h2")).toHaveText(["First", "Second"]);

  // The toolbar has the same list, and shows what is selected.
  const toolbar = page.getByRole("button", { name: "Block type" });
  await expect(toolbar).toHaveText("Heading 2");
  await toolbar.click();
  await expect(type("Block type", "Heading 2")).toBeChecked();
  await type("Block type", "Quote").click();
  await allClosed();
  await expect(editor.locator('[data-better-editor-body="quote"]')).toHaveText([
    "First",
    "Second",
  ]);
  await expect(toolbar).toHaveText("Quote");

  await openMenu();
  await page.getByRole("menuitem", { exact: true, name: "Color" }).click();
  await page
    .getByRole("menu", { name: "Color" })
    .getByRole("menuitem", { name: "Highlight blue" })
    .click();
  await allClosed();
  await expect(
    editor.locator('[data-block-type="quote"] [style*="background-blue"]'),
  ).toHaveCount(2);
});

test("aligning selected text leaves out a divider between it", async ({
  page,
  isMobile,
}) => {
  test.skip(Boolean(isMobile), "The toolbar opens for a selection by keyboard");
  const editor = await openPage(page);
  await page.keyboard.type("Above");
  await page.keyboard.press("Enter");
  await page.keyboard.type("---");
  await expect(editor.locator("hr")).toBeVisible();
  await page.keyboard.type("Below");
  await page.keyboard.press("ControlOrMeta+a");
  await settle(page);
  await page
    .getByRole("button", { exact: true, name: "Text alignment" })
    .click();
  await page.getByRole("menuitem", { exact: true, name: "Center" }).click();
  await expect(editor.getByText("Above")).toHaveCSS("text-align", "center");
  await expect(editor.getByText("Below")).toHaveCSS("text-align", "center");
  await expect(editor.locator("hr")).toBeVisible();
});
