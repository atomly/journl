import type { Locator } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import { block, openNote } from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import {
  blockHandle,
  expectHandleBeside,
  lines,
  placeCaret,
  settle,
} from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.paginationOwner}`;

test.use({ journalPagination: true });

/** The words that empty lines show now, with the number of the line. */
const hints = (editor: Locator) =>
  lines(editor).evaluateAll((all) =>
    all.flatMap((line, index) => {
      const { content } = getComputedStyle(line, "::after");
      return content === "none" ? [] : [`${index} ${content}`];
    }),
  );

const writeHere = '"Type text or / for commands"';

test("the hint and the handle show at the same line", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "A finger can't rest on a line");
  const editor = await openNote(page, [
    block("paragraph", "Alpha"),
    block("paragraph", ""),
    block("paragraph", "Beta"),
    block("paragraph", ""),
  ]);
  const line = lines(editor);
  await placeCaret(line.nth(1));
  await expect.poll(() => hints(editor)).toEqual([`1 ${writeHere}`]);

  // The line of the cursor keeps its hint while the mouse is elsewhere.
  await line.nth(3).hover();
  await expectHandleBeside(line.nth(3));
  await expect
    .poll(() => hints(editor))
    .toEqual([`1 ${writeHere}`, `3 ${writeHere}`]);

  // On the way to the handle, the line is still the one that is meant.
  await blockHandle(page).hover();
  await expectHandleBeside(line.nth(3));
  await expect
    .poll(() => hints(editor))
    .toEqual([`1 ${writeHere}`, `3 ${writeHere}`]);

  await line.first().hover();
  await expectHandleBeside(line.first());
  await expect.poll(() => hints(editor)).toEqual([`1 ${writeHere}`]);

  // The cursor takes the handle along, and the mouse stays where it is.
  await page.keyboard.press("ArrowDown");
  await expectHandleBeside(line.nth(2));
});

test("only one of two days shows a handle", async ({ page, isMobile }) => {
  await page.goto(`${home}/journal/2020-01-31`);
  const day = (date: string) =>
    lines(
      page
        .locator(`[data-journal-day="${date}"]`)
        .getByRole("textbox", { name: "Document editor" }),
    ).first();
  const point = (line: Locator) => (isMobile ? line.tap() : line.hover());
  for (const date of ["2020-01-31", "2020-01-30", "2020-01-31"]) {
    await point(day(date));
    await expectHandleBeside(day(date));
    await expect(blockHandle(page)).toHaveCount(1);
  }
  // The cursor in one day, and then the mouse over the other.
  await placeCaret(day("2020-01-31"));
  await point(day("2020-01-30"));
  await expectHandleBeside(day("2020-01-30"));
  await expect(blockHandle(page)).toHaveCount(1);
});

test("no day shows a handle before somebody points at one", async ({
  page,
  isMobile,
}) => {
  await page.goto(`${home}/journal/2020-01-31`);
  const days = page.getByRole("textbox", { name: "Document editor" });
  await expect(days.nth(5)).toBeEditable();
  await settle(page);
  await expect(blockHandle(page)).toHaveCount(0);
  const line = lines(days.nth(2)).first();
  await (isMobile ? line.tap() : line.hover());
  await expectHandleBeside(line);
  await expect(blockHandle(page)).toHaveCount(1);
});

test("a menu keeps its block while the mouse is over others", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "A phone has no mouse");
  const editor = await openNote(page, [
    block("paragraph", "Alpha"),
    block("paragraph", "Beta"),
    block("paragraph", ""),
  ]);
  const line = lines(editor);
  await line.nth(1).hover();
  await expectHandleBeside(line.nth(1));
  await blockHandle(page).click();
  await expect(page.getByRole("menu")).toBeVisible();
  await line.first().hover({ force: true });
  await line.nth(2).hover({ force: true });
  await expectHandleBeside(line.nth(1));
  await page
    .getByRole("menuitem", { exact: true, name: "Duplicate block" })
    .click();
  await expect(line).toHaveText(["Alpha", "Beta", "Beta", ""]);
});

test.describe("a tablet", () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    viewport: { height: 768, width: 1440 },
  });

  test("a finger gets large handles that stay, a mouse small ones, and no text moves", async ({
    page,
  }) => {
    const editor = await openNote(page, [
      block("heading", "Title", { props: { level: 2 } }),
      block("paragraph", "Alpha"),
      block("bulletListItem", "Item", {
        children: [block("bulletListItem", "Nested item")],
      }),
      block("codeBlock", "const a = 1;", {
        props: { language: "typescript" },
      }),
    ]);
    // At the width of a tablet, the assistant would cover the note.
    await page
      .getByRole("button", { exact: true, name: "Close assistant" })
      .click();
    await page.setViewportSize({ height: 768, width: 1024 });
    await expect(editor).toBeEditable();
    const alpha = editor.getByText("Alpha", { exact: true });
    const add = page.getByRole("button", { exact: true, name: "Add block" });
    const size = async () => (await blockHandle(page).boundingBox())?.width;
    const places = () =>
      lines(editor).evaluateAll((all) =>
        all.map((line) => {
          const { height, left, top, width } = line.getBoundingClientRect();
          return { height, left, top, width };
        }),
      );

    await alpha.tap();
    await expectHandleBeside(alpha);
    expect(await size()).toBe(10);
    await expect(add).toHaveCount(0);
    const before = await places();
    await page.keyboard.type("!");
    await expect(alpha.or(editor.getByText("Alpha!"))).toBeVisible();
    await expect(blockHandle(page)).toBeVisible();

    // The same tablet with a mouse.
    const title = editor.getByText("Title", { exact: true });
    await title.hover();
    await expectHandleBeside(title);
    expect(await size()).toBe(12);
    await expect(add).toBeVisible();
    expect(await places()).toEqual(before);
    await title.click({ button: "right" });
    await expect(
      page.getByRole("menuitem", { exact: true, name: "Duplicate block" }),
    ).toBeVisible();
    // The menu gets the focus a moment after it shows. Until then, the note
    // gets the keys.
    await expect(page.locator('[role="menu"]:focus-within')).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await page.keyboard.type("!");
    await expect(blockHandle(page)).toHaveCount(0);

    await editor.getByText("Nested item").tap();
    await expectHandleBeside(editor.getByText("Nested item"));
    expect(await size()).toBe(10);
    await expect(add).toHaveCount(0);
    expect(await places()).toEqual(before);
  });
});
