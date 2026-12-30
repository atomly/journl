import type { Page } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import {
  createPageFromSidebar,
  expect,
  test,
  typeParagraphs,
} from "~/testing/browser/fixtures";
import { blockHandle, expectOutline, lines } from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.paginationOwner}`;

test.use({ journalPagination: true });

async function newEditor(page: Page) {
  await page.goto(`${home}/journal`);
  await createPageFromSidebar(page);
  return page.getByRole("textbox", { exact: true, name: "Document editor" });
}

test("nested code handles align with the language picker", async ({
  page,
}, info) => {
  const editor = await newEditor(page);
  await typeParagraphs(editor, ["Parent", ""]);
  await editor.press("Tab");
  await expectOutline(editor, ["Parent", "  "]);
  await editor.pressSequentially("```javascript ");
  await editor.pressSequentially("console.log('nested');");
  const code = editor.locator("pre");
  await expect(code).toHaveText("console.log('nested');");
  const [parent, nested] = [lines(editor).first(), code];
  await expect
    .poll(
      async () =>
        ((await nested.boundingBox())?.x ?? 0) -
        ((await parent.boundingBox())?.x ?? 0),
    )
    .toBeGreaterThan(16);
  if (info.project.name === "mobile-webkit") await code.tap();
  else await code.hover();
  const handle = blockHandle(page);
  await expect(handle).toBeVisible();
  // With a mouse, the handle is as tall as the block. For a finger, it is level
  // with the first line.
  const mobile = info.project.name === "mobile-webkit";
  await expect
    .poll(async () => {
      const control = await handle.boundingBox();
      const frame = await code.locator("..").boundingBox();
      if (!mobile)
        return control && frame
          ? Math.abs(control.y - frame.y)
          : Number.POSITIVE_INFINITY;
      const center = await editor
        .getByRole("combobox", { name: "Code language" })
        .evaluate((element) => {
          const rect = element.getBoundingClientRect();
          return rect.top + rect.height / 2;
        });
      return control
        ? Math.abs(control.y + control.height / 2 - center)
        : Number.POSITIVE_INFINITY;
    })
    .toBeLessThan(2);
  await expect(
    editor.getByRole("combobox", { name: "Code language" }),
  ).toBeVisible();
});
