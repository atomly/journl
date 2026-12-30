import type { Locator } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import { block, openNote } from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import {
  blockHandle,
  expectHandleBeside,
  lines,
  tableScroller,
} from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.paginationOwner}`;

test.use({ journalPagination: true });

const paragraphs = (count: number, name = "Line") =>
  Array.from({ length: count }, (_, index) =>
    block("paragraph", `${name} ${index + 1}`),
  );

/** Show the controls of a line or cell. */
const point = (target: Locator, isMobile: boolean) =>
  isMobile ? target.tap() : target.hover({ position: { x: 4, y: 12 } });

/**
 * Scroll the page, and look in the same moment, before any code of the page can
 * run. That is what a person sees during a swipe: Safari draws it without
 * waiting for code.
 *
 * @returns How far the control moved away from its content at most, in pixels.
 */
async function drift(control: Locator, content: Locator) {
  const element = await content.elementHandle();
  if (!element) throw new Error("The content is not on the page");
  return control.evaluate((control, content) => {
    let scroller = content.parentElement;
    while (
      scroller &&
      !(
        /auto|scroll/.test(getComputedStyle(scroller).overflowY) &&
        scroller.scrollHeight > scroller.clientHeight
      )
    )
      scroller = scroller.parentElement;
    if (!scroller) throw new Error("The page does not scroll");
    const apart = () =>
      control.getBoundingClientRect().top - content.getBoundingClientRect().top;
    const [start, place] = [apart(), content.getBoundingClientRect().top];
    const moves = [40, 90, -30].map((distance) => {
      scroller.scrollTop += distance;
      return Math.abs(apart() - start);
    });
    if (Math.abs(content.getBoundingClientRect().top - place) < 50)
      throw new Error("The page did not move");
    return Math.max(...moves);
  }, element);
}

test("the handle stays beside its line while the page scrolls", async ({
  page,
  isMobile,
}) => {
  const editor = await openNote(page, paragraphs(60));
  const line = editor.getByText("Line 9", { exact: true });
  await point(line, isMobile);
  await expectHandleBeside(line);
  expect(await drift(blockHandle(page), line)).toBeLessThan(1);
});

test("the handle of a code block stays while the page or the code scrolls", async ({
  page,
  isMobile,
}) => {
  const editor = await openNote(page, [
    ...paragraphs(4),
    block("paragraph", "Parent", {
      children: [
        block("codeBlock", `const words = "${"long ".repeat(80)}";`, {
          props: { language: "javascript" },
        }),
      ],
    }),
    ...paragraphs(50, "After"),
  ]);
  const code = editor.locator("pre");
  await point(code, isMobile);
  const handle = blockHandle(page);
  const picker = editor.getByRole("combobox", { name: "Code language" });
  await expectHandleBeside(picker);
  await code.evaluate((element) => {
    for (const part of [element, ...element.querySelectorAll("*")])
      part.scrollLeft = 200;
  });
  await expectHandleBeside(picker);
  expect(await drift(handle, code)).toBeLessThan(1);
});

test("the controls of a wide table stay beside it while the page scrolls", async ({
  page,
  isMobile,
}) => {
  const columns = Array.from({ length: 14 }, (_, index) => ({
    content: `Column ${index + 1}`,
    type: "tableCell" as const,
  }));
  const editor = await openNote(page, [
    ...paragraphs(4),
    block("table", {
      rows: [
        { cells: columns },
        {
          cells: columns.map((cell, index) => ({
            ...cell,
            content: `Value ${index + 1}`,
          })),
        },
      ],
      type: "tableContent",
    }),
    ...paragraphs(50, "After"),
  ]);
  const table = editor.locator("table");
  const value = editor.getByText("Value 1", { exact: true });
  await point(value, isMobile);
  // Sideways, the table scrolls below the handle.
  const before = await blockHandle(page).boundingBox();
  await (await tableScroller(table)).evaluate((element) => {
    element.scrollLeft = 200;
  });
  await expect
    .poll(async () => (await blockHandle(page).boundingBox())?.x)
    .toBe(before?.x);
  for (const name of [
    "Block actions",
    "Row actions",
    "Column actions",
    "Add row",
  ]) {
    // WebKit leaves a mouse where a test taps. It is over another block after
    // the page scrolled.
    await point(value, isMobile);
    const control = page.getByRole("button", { exact: true, name });
    await expect(control, name).toBeVisible();
    expect(await drift(control, table), name).toBeLessThan(1);
  }
});

test("the handle stays beside its line in the journal's list of days", async ({
  page,
  isMobile,
}) => {
  await page.goto(`${home}/journal/2020-01-31`);
  const line = lines(
    page
      .locator('[data-journal-day="2020-01-31"]')
      .getByRole("textbox", { name: "Document editor" }),
  ).first();
  await point(line, isMobile);
  await expectHandleBeside(line);
  if (!isMobile) {
    const grip = await blockHandle(page).boundingBox();
    const text = await line.boundingBox();
    if (!grip || !text) throw new Error("Missing handle");
    // Both buttons fit in the narrow margin of a day.
    expect(grip.x + grip.width).toBeLessThanOrEqual(text.x);
  }
  expect(await drift(blockHandle(page), line)).toBeLessThan(1);
});
