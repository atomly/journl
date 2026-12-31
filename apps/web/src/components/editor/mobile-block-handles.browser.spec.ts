import type { Locator } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import { block, openNote, savedIds } from "~/testing/browser/document-writer";
import {
  createPageFromSidebar,
  expect,
  test,
  typeParagraphs,
} from "~/testing/browser/fixtures";
import {
  blockBar,
  blockHandle,
  expectDropLine,
  expectHandleBeside,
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
  await expectHandleBeside(beta);
  // Its dots have the margin of a phone for a finger.
  const size = await handle.locator("span").boundingBox();
  if (!size) throw new Error("Missing touch handle");
  expect(size.width).toBeGreaterThanOrEqual(20);
  expect(size.height).toBeGreaterThanOrEqual(44);
  await expect.poll(async () => (await savedIds(page)).length).toBe(3);
  const [alphaId, betaId, gammaId] = await savedIds(page);
  const indented = ["Alpha", "  Beta", "Gamma"];
  await handle.tap();
  await blockBar(page)
    .getByRole("button", { exact: true, name: "Indent" })
    .tap();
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

test("deleting a block from its bar keeps the other handles", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "mobile-webkit", "Only a phone has the bar");
  await page.goto(`${home}/explore`);
  await createPageFromSidebar(page);
  const editor = pageEditor(page);
  await typeParagraphs(editor, ["Alpha", "Beta", "Gamma"]);
  const paragraphs = lines(editor);
  const handle = blockHandle(page);
  const beta = paragraphs.filter({ hasText: "Beta" });
  await beta.tap();
  await expectHandleBeside(beta);
  await handle.tap();
  await blockBar(page)
    .getByRole("button", { exact: true, name: "Delete block" })
    .tap();
  await expect(paragraphs).toHaveText(["Alpha", "Gamma"]);
  for (const text of ["Alpha", "Gamma"]) {
    await paragraphs.filter({ hasText: text }).tap();
    await expect(handle).toBeVisible();
  }
});

test("a finger on the handle of an empty block opens its bar and drags it", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "mobile-webkit",
    "Only a phone has a finger on the handle",
  );
  const editor = await openNote(page, [
    block("paragraph", "Above"),
    block("paragraph"),
    block("paragraph", "Below"),
  ]);
  const empty = lines(editor).nth(1);
  await empty.tap();
  await expect(editor).toBeFocused();
  const handle = blockHandle(page);
  await expectHandleBeside(empty);
  // The caret is beside the handle. An iPhone would move the caret with this
  // finger, unless the page prevents it. No test browser does that.
  await page.evaluate(() =>
    document.addEventListener("touchstart", (event) => {
      document.body.dataset.kept = String(event.defaultPrevented);
    }),
  );
  await handle.tap();
  await expect(page.locator("body")).toHaveAttribute("data-kept", "true");
  const bar = blockBar(page);
  await expect(bar).toBeVisible();
  await handle.tap();
  await expect(bar).toHaveCount(0);

  const start = await handle.boundingBox();
  const end = await lines(editor).last().boundingBox();
  if (!start || !end) throw new Error("Missing drag geometry");
  const x = start.x + start.width / 2;
  const y = start.y + start.height / 2;
  await touch(handle, "touchstart", x, y);
  await touch(handle, "touchmove", x + 8, y + 8);
  await touch(handle, "touchmove", end.x + 16, end.y + end.height - 2);
  await expectDropLine(page);
  await touch(handle, "touchend", end.x + 16, end.y + end.height - 2);
  await expect(lines(editor)).toHaveText(["Above", "Below", ""]);
  // A finger on the text still places the caret.
  await lines(editor).first().tap();
  await expect(page.locator("body")).toHaveAttribute("data-kept", "false");
});
