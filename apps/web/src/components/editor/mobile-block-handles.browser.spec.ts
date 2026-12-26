import type { Locator } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import { savedIds } from "~/testing/browser/document-writer";
import {
  createPageFromSidebar,
  expect,
  test,
  typeParagraphs,
} from "~/testing/browser/fixtures";
import {
  blockHandle,
  expectDropLine,
  expectOutline,
  lines,
  pageEditor,
  saveStatus,
} from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.paginationOwner}`;

test.use({ journalPagination: true });

/** What a finger sends: a pointer event, and then a touch event. */
const pointerEvents = {
  touchend: "pointerup",
  touchmove: "pointermove",
  touchstart: "pointerdown",
};
async function touch(
  handle: Locator,
  type: keyof typeof pointerEvents,
  x: number,
  y: number,
) {
  await handle.evaluate(
    (element, { pointer, type, x, y }) => {
      element.dispatchEvent(
        new PointerEvent(pointer, {
          bubbles: true,
          cancelable: true,
          clientX: x,
          clientY: y,
          isPrimary: true,
          pointerId: 1,
          pointerType: "touch",
        }),
      );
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
    { pointer: pointerEvents[type], type, x, y },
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
  const editor = pageEditor(page);
  await typeParagraphs(editor, ["Alpha", "Beta", "Gamma"]);
  const beta = editor.getByText("Beta", { exact: true });
  await beta.tap();
  const handle = blockHandle(page);
  await expect(handle).toBeVisible();
  const size = await handle.boundingBox();
  if (!size) throw new Error("Missing touch handle");
  expect(size.width).toBeGreaterThanOrEqual(44);
  expect(size.height).toBeGreaterThanOrEqual(44);
  await expect.poll(async () => (await savedIds(page)).length).toBe(3);
  const [alphaId, betaId, gammaId] = await savedIds(page);
  const indented = ["Alpha", "  Beta", "Gamma"];
  await handle.tap();
  await page.getByRole("menuitem", { exact: true, name: "Indent" }).click();
  await expectOutline(editor, indented);
  await beta.tap();
  await expect
    .poll(async () => {
      const menu = await handle.boundingBox();
      const first = await lines(editor).first().boundingBox();
      return menu && first
        ? menu.x + menu.width - first.x
        : Number.POSITIVE_INFINITY;
    })
    .toBeLessThanOrEqual(0);
  const start = await handle.boundingBox();
  const end = await editor.getByText("Gamma", { exact: true }).boundingBox();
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
  await expectDropLine(page);
  await touch(handle, "touchend", end.x + 16, end.y + end.height - 2);
  await expectOutline(editor, ["Alpha", "Gamma", "Beta"]);
  await expect.poll(() => savedIds(page)).toEqual([alphaId, gammaId, betaId]);
  await beta.tap();
  await page.keyboard.press("ControlOrMeta+z");
  await expectOutline(editor, indented);
  await expect(saveStatus(page)).toContainText("Saved", {
    timeout: 60000,
  });
  await page.reload();
  await expectOutline(editor, indented);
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
  const editor = pageEditor(page);
  await typeParagraphs(editor, ["Alpha", "Beta", "Gamma"]);
  const paragraphs = lines(editor);
  const handle = blockHandle(page);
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
