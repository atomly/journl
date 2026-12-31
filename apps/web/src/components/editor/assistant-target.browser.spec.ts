import type { Page } from "@playwright/test";
import { z } from "zod";
import { journalTitle } from "~/lib/journal-date";
import { assistantWrites, modelAnswers } from "~/testing/browser/assistant";
import { browserFixture } from "~/testing/browser/data";
import { block, openNote } from "~/testing/browser/document-writer";
import {
  expect,
  expectSaved,
  journalEditor,
  test,
} from "~/testing/browser/fixtures";
import { lines, selectLines } from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

/** What the assistant is told about the screen. */
const zMessage = z.object({
  context: z.object({
    currentEditor: z.object({
      empty: z.boolean(),
      textPreview: z.string(),
    }),
    highlightedText: z.array(z.string()),
    view: z.object({ date: z.string().optional(), name: z.string() }),
  }),
});

test.beforeEach(({ isMobile }) => {
  test.skip(isMobile, "The assistant covers the note on a phone");
});

/** Ask the assistant, and return what it was told. It then starts to write. */
async function ask(page: Page, words: string) {
  const composer = page
    .getByPlaceholder("Ask anything...")
    .filter({ visible: true });
  if (!(await composer.isVisible()))
    await page
      .getByRole("button", { exact: true, name: "Toggle Chat Sidebar" })
      .click();
  await composer.fill(words);
  const asked = page.waitForRequest("**/api/ai/journl-agent");
  await composer.press("Enter");
  return zMessage.parse((await asked).postDataJSON()).context;
}

test("the assistant hears what a page says and which words are selected", async ({
  page,
}) => {
  await assistantWrites(page);
  await modelAnswers(page);
  const editor = await openNote(page, [
    block("paragraph", "The first line"),
    block("paragraph", "The second line"),
  ]);
  await selectLines(lines(editor).last());
  const context = await ask(page, "Improve this");
  expect(context.highlightedText).toEqual(["The second line"]);
  expect(context.currentEditor).toEqual({
    empty: false,
    textPreview: "The first line\nThe second line",
  });
  await expect(page.getByRole("region", { name: "AI writing" })).toBeVisible();
});

test(
  "the assistant writes in the day with the cursor, and in another day once that is opened",
  { tag: "@computer" },
  async ({ page }, info) => {
    const year = 1960 + info.repeatEachIndex;
    const [earlier, later] = [`${year}-04-01`, `${year}-04-02`];
    await assistantWrites(page);
    await modelAnswers(page);
    for (const date of [earlier, later]) {
      await page.goto(`${home}/journal/${date}`);
      await journalEditor(page, date).fill(`Written on ${date}`);
      await expectSaved(page);
    }
    const day = (date: string) =>
      page.getByRole("region", { exact: true, name: journalTitle(date) });
    const writingIn = (date: string) =>
      day(date).getByRole("region", { name: "AI writing" });
    const stop = page.getByRole("button", {
      exact: true,
      name: "Stop AI writing",
    });

    // The address names the later day, and the cursor is in the earlier one.
    await page.goto(`${home}/journal/${later}`);
    await expect(journalEditor(page, later)).toBeEditable();
    await selectLines(lines(journalEditor(page, earlier)).first());
    const first = await ask(page, "Improve this");
    expect(first.view).toMatchObject({ date: earlier, name: "journal-entry" });
    expect(first.highlightedText).toEqual([`Written on ${earlier}`]);
    await expect(writingIn(earlier)).toBeVisible();
    await expect(writingIn(later)).toHaveCount(0);
    await stop.click();
    await expect(journalEditor(page, earlier)).toBeEditable();

    // Opening a day is enough. The reader has not put the cursor in it, and the
    // day that had it is still on the screen.
    await day(earlier)
      .getByRole("link", { exact: true, name: journalTitle(earlier) })
      .click();
    await expect(page).toHaveURL(new RegExp(`/journal/${earlier}$`));
    await selectLines(lines(journalEditor(page, earlier)).first());
    await day(later)
      .getByRole("link", { exact: true, name: journalTitle(later) })
      .click();
    await expect(page).toHaveURL(new RegExp(`/journal/${later}$`));
    const second = await ask(page, "Improve this day");
    expect(second.view).toMatchObject({ date: later, name: "journal-entry" });
    expect(second.highlightedText).toEqual([]);
    await expect(writingIn(later)).toBeVisible();
    await expect(writingIn(earlier)).toHaveCount(0);
    await expect(journalEditor(page, earlier)).toHaveText(
      `Written on ${earlier}`,
    );
    await stop.click();
  },
);
