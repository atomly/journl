import { browserFixture } from "~/testing/browser/data";
import {
  createPageFromSidebar,
  expect,
  test,
} from "~/testing/browser/fixtures";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

test("a callout from the / menu holds text and is saved", async ({ page }) => {
  await page.goto(`${home}/journal`);
  await createPageFromSidebar(page);
  const editor = page.getByRole("textbox", {
    exact: true,
    name: "Document editor",
  });
  await editor.click();
  await page.keyboard.type("/callout");
  await page.getByRole("option", { exact: true, name: "Callout" }).click();
  const callout = editor.locator('[data-better-editor-body="callout"]');
  await expect(callout).toHaveAttribute("data-placeholder", "Callout");
  await page.keyboard.type("Mind the step");
  await page.keyboard.press("Enter");
  await expect(editor.locator('[data-block-type="paragraph"]')).toHaveCount(1);
  await page.keyboard.type("After it");
  await expect(callout).toHaveText("Mind the step");
  await expect(page.locator("[data-save-status]")).toContainText("Saved");
  await page.reload();
  await expect(callout).toHaveText("Mind the step");
  await expect(editor.getByText("After it")).toBeVisible();
});

test("a callout is one box around the blocks inside it", async ({ page }) => {
  await page.goto(`${home}/journal`);
  await createPageFromSidebar(page);
  const editor = page.getByRole("textbox", {
    exact: true,
    name: "Document editor",
  });
  await editor.click();
  await page.keyboard.type("/callout");
  await page.getByRole("option", { exact: true, name: "Callout" }).click();
  await page.keyboard.type("Outer");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Inner");
  await page.keyboard.press("Tab");

  const callout = editor.locator('[data-block-type="callout"]');
  const inner = callout.getByText("Inner");
  await expect(inner).toBeVisible();
  const background = (text: string) =>
    callout.getByText(text).evaluate((body) => {
      for (let node = body; node.parentElement; node = node.parentElement) {
        const { backgroundColor } = getComputedStyle(node);
        if (!/^(transparent|rgba\(0, 0, 0, 0\))$/.test(backgroundColor))
          return {
            color: backgroundColor,
            top: node.getBoundingClientRect().y,
          };
      }
    });
  // The same element is behind both texts.
  expect(await background("Inner")).toEqual(await background("Outer"));

  // Enter after the first text goes below the box, and leaves the rest in it.
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("End");
  // The editor reads the new cursor at this event, which can come after Enter.
  await page.evaluate(() =>
    document.dispatchEvent(new Event("selectionchange")),
  );
  await page.keyboard.press("Enter");
  await page.keyboard.type("Below");
  await expect(callout).toHaveText("OuterInner");
  await expect(editor.getByText("Below")).toBeVisible();
});
