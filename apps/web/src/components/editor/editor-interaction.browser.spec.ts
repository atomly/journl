import { browserFixture } from "~/testing/browser/data";
import { expect, journalEditor, test } from "~/testing/browser/fixtures";
import {
  blockHandle,
  colorOf,
  expectHandleBeside,
  expectShaded,
  lines,
  pageEditor,
  placeCaretAtEnd,
  saveStatus,
} from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

test("code language picker produces visible colors and survives save/reload", async ({
  page,
}, info) => {
  const date = `${1988 + info.repeatEachIndex}-08-${info.project.name === "desktop-chromium" ? "26" : "29"}`;
  await page.goto(`${home}/journal/${date}`);
  const editor = journalEditor(page, date);
  await editor.pressSequentially("```javascript ");
  await editor.pressSequentially("console.log('hello world');");
  await editor.press("Enter");
  await editor.pressSequentially("const foo = 'bar';");
  const language = editor.getByRole("combobox", { name: "Code language" });
  await expect(language).toContainText("javascript");
  // Colored words are apart from the rest of the code.
  const keyword = editor.locator("pre").getByText("const", { exact: true });
  await expect(keyword).toHaveText("const");
  expect(await colorOf(keyword)).not.toBe(
    await colorOf(editor.locator("pre code")),
  );
  await language.click();
  await page.getByRole("option", { exact: true, name: "Plain text" }).click();
  await expect(keyword).toHaveCount(0);
  await language.click();
  await page.getByRole("option", { exact: true, name: "javascript" }).click();
  await expect(keyword).toHaveText("const");
  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  await expect(language).toContainText("javascript");
  await expect(keyword).toHaveText("const");
});

test("the handle moves a block, and selects a reference with its color", async ({
  page,
  context,
}, info) => {
  test.skip(
    info.project.name !== "desktop-chromium",
    "Desktop drag and clipboard acceptance",
  );
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(`${home}/journal`);
  await page.getByRole("button", { exact: true, name: "New page" }).click();
  await expect(page).toHaveURL(/\/pages\//);
  await page.keyboard.press("Escape");
  const editor = pageEditor(page);
  await editor.click();
  await editor.pressSequentially("First");
  await editor.press("Enter");
  await editor.pressSequentially("Second");
  await editor.press("Enter");
  await editor.pressSequentially("Third");
  const rows = lines(editor);
  await rows.first().hover();
  const handle = blockHandle(page);
  await expectHandleBeside(rows.first());
  await handle.dragTo(rows.last(), { targetPosition: { x: 40, y: 22 } });
  await expect(rows.first()).not.toHaveText("First");
  await expect(saveStatus(page)).toContainText("Saved");
  const targetUrl = page.url();
  await page.getByRole("button", { exact: true, name: "New page" }).click();
  await expect(page).not.toHaveURL(targetUrl);
  await page.keyboard.press("Escape");
  await editor.click();
  await page.evaluate((url) => navigator.clipboard.writeText(url), targetUrl);
  await editor.press("ControlOrMeta+v");
  const card = editor.getByRole("article");
  await expect(card).toBeVisible();
  await placeCaretAtEnd(lines(editor).last());
  await card.hover();
  await expectHandleBeside(card);
  const selected = editor.locator("[data-selected]");
  await expect(selected).toHaveCount(0);
  await handle.click();
  await expectShaded(card);
  // Escape closes the menu. A reference has no text for the cursor, so it stays
  // selected until the cursor goes somewhere else.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expectShaded(card);
  await placeCaretAtEnd(lines(editor).last());
  await expect(selected).toHaveCount(0);
  await card.getByRole("button", { name: "Reference actions" }).click();
  await page
    .getByRole("menu", { exact: true, name: "Reference actions" })
    .getByRole("menuitem", { exact: true, name: "Embedded content" })
    .click();
  const embed = editor.locator("section");
  await expect(embed).toBeVisible();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await placeCaretAtEnd(lines(editor).last());
  await embed.hover();
  await expectHandleBeside(embed);
  await expect(selected).toHaveCount(0);
  await handle.click();
  await expectShaded(embed);
});
