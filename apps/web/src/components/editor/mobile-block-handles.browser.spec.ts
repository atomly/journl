import type { Locator } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import {
  createPageFromSidebar,
  expect,
  test,
  typeParagraphs,
} from "~/testing/browser/fixtures";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.paginationOwner}`;

test.use({ journalPagination: true });
async function touch(
  handle: Locator,
  type: "touchstart" | "touchmove" | "touchend",
  x: number,
  y: number,
) {
  await handle.evaluate(
    (element, { type, x, y }) => {
      const point = {
        clientX: x,
        clientY: y,
        identifier: 1,
        pageX: x + scrollX,
        pageY: y + scrollY,
        target: element,
      };
      const event = new TouchEvent(type, { bubbles: true, cancelable: true });
      Object.defineProperties(event, {
        changedTouches: { value: [point] },
        targetTouches: { value: type === "touchend" ? [] : [point] },
        touches: { value: type === "touchend" ? [] : [point] },
      });
      element.dispatchEvent(event);
    },
    { type, x, y },
  );
}
test("mobile block handles follow taps and move nested blocks with stable identity", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "mobile-webkit",
    "Touch handle acceptance runs on mobile WebKit",
  );
  await page.goto(`${home}/journal`);
  await expect(page.locator("a a")).toHaveCount(0);
  await createPageFromSidebar(page);
  const editor = page.locator(".better-editor-tiptap");
  await typeParagraphs(editor, ["Alpha", "Beta", "Gamma"]);
  const beta = editor
    .locator('[data-better-editor-body="paragraph"]')
    .filter({ hasText: /^Beta$/ });
  await beta.tap();
  const handle = page.getByRole("button", {
    exact: true,
    name: "Block actions",
  });
  await expect(handle).toBeVisible();
  const size = await handle.boundingBox();
  if (!size) throw new Error("Missing touch handle");
  expect(size.width).toBeGreaterThanOrEqual(44);
  expect(size.height).toBeGreaterThanOrEqual(44);
  const allIds = await editor
    .locator("[data-block-id]")
    .evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("data-block-id")).sort(),
    );
  const id = await beta.evaluate(
    (el) => el.closest<HTMLElement>("[data-block-id]")?.dataset.blockId,
  );
  await handle.tap();
  await page.getByRole("menuitem", { exact: true, name: "Indent" }).click();
  await expect(editor.locator("[data-better-editor-children]")).toContainText(
    "Beta",
  );
  await beta.tap();
  await expect
    .poll(async () => {
      const menu = await page.locator("[data-tiptap-side-menu]").boundingBox();
      const first = await editor
        .locator('[data-better-editor-body="paragraph"]')
        .first()
        .boundingBox();
      return menu && first
        ? menu.x + menu.width - first.x
        : Number.POSITIVE_INFINITY;
    })
    .toBeLessThanOrEqual(0);
  const start = await handle.boundingBox();
  const end = await editor
    .locator('[data-better-editor-body="paragraph"]')
    .filter({ hasText: /^Gamma$/ })
    .boundingBox();
  if (!start || !end) throw new Error("Missing drag geometry");
  await touch(
    handle,
    "touchstart",
    start.x + start.width / 2,
    start.y + start.height / 2,
  );
  await touch(
    handle,
    "touchmove",
    start.x + start.width / 2 + 8,
    start.y + start.height / 2 + 8,
  );
  await touch(handle, "touchmove", end.x + 16, end.y + end.height - 2);
  await expect(
    page.locator(".better-editor-block-drop-indicator"),
  ).toBeVisible();
  await touch(handle, "touchend", end.x + 16, end.y + end.height - 2);
  await expect(editor.locator(":scope > [data-block-id]")).toHaveCount(3);
  expect(
    await editor
      .locator("[data-block-id]")
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("data-block-id")).sort(),
      ),
  ).toEqual(allIds);
  await expect(
    editor.locator('[data-better-editor-body="paragraph"]'),
  ).toHaveText(["Alpha", "Gamma", "Beta"]);
  await expect(editor.locator(":scope > [data-block-id]").last()).toContainText(
    "Beta",
  );
  expect(
    await editor
      .locator(":scope > [data-block-id]")
      .last()
      .getAttribute("data-block-id"),
  ).toBe(id);
  await beta.tap();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(editor.locator("[data-better-editor-children]")).toContainText(
    "Beta",
  );
  await expect(page.locator("[data-save-status]")).toContainText("Saved", {
    timeout: 60000,
  });
  await page.reload();
  await expect(editor.locator("[data-better-editor-children]")).toContainText(
    "Beta",
  );
});

test("deleting a block from the keyboard while its menu is open keeps the other handles", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "mobile-webkit",
    "On desktop the open menu takes the keyboard",
  );
  await page.goto(`${home}/explore`);
  await createPageFromSidebar(page);
  const editor = page.locator(".better-editor-tiptap");
  await typeParagraphs(editor, ["Alpha", "Beta", "Gamma"]);
  const paragraphs = editor.locator('[data-better-editor-body="paragraph"]');
  const handle = page.getByRole("button", {
    exact: true,
    name: "Block actions",
  });
  await paragraphs.filter({ hasText: "Beta" }).tap();
  await handle.tap();
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Backspace");
  await expect(paragraphs).toHaveText(["Alpha", "Gamma"]);
  for (const text of ["Alpha", "Gamma"]) {
    await paragraphs.filter({ hasText: text }).tap();
    await expect(handle).toBeVisible();
  }
});
