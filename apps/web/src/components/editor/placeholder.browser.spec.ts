import type { Locator } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import {
  createPageFromSidebar,
  expect,
  test,
} from "~/testing/browser/fixtures";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

test("an empty block says what to write in it", async ({ page, isMobile }) => {
  await page.goto(`${home}/journal`);
  await createPageFromSidebar(page);
  const editor = page.getByRole("textbox", {
    exact: true,
    name: "Document editor",
  });
  const hint = editor.locator("[data-placeholder]");
  const text = () =>
    hint.evaluateAll((bodies) =>
      bodies
        .map((body) => getComputedStyle(body, "::after").content)
        .filter((content) => content !== "none"),
    );
  const paragraph = '"Type text or / for commands"';
  // A new note shows it before anyone clicks.
  await page.getByPlaceholder("New page").focus();
  await expect.poll(text).toEqual([paragraph]);

  await editor.click();
  await page.keyboard.type("First");
  await expect.poll(text).toEqual([]);
  await page.keyboard.press("Enter");
  await expect.poll(text).toEqual([paragraph]);
  await page.keyboard.type("## ");
  await expect.poll(text).toEqual(['"Heading 2"']);

  // Only an empty block under the mouse shows it without the cursor.
  await page.getByPlaceholder("New page").focus();
  await expect.poll(text).toEqual([]);
  if (isMobile) return;
  await editor.locator("h2").hover();
  await expect.poll(text).toEqual(['"Heading 2"']);
  await editor.getByText("First").hover();
  await expect.poll(text).toEqual([]);
});

/** The hints that are on screen, wherever they come from. */
const visibleHints = (entry: Locator) =>
  entry
    .locator("[data-better-editor-body]")
    .evaluateAll((bodies) =>
      bodies.flatMap((body) =>
        ["::before", "::after"]
          .map((part) => getComputedStyle(body, part).content)
          .filter((content) => content.startsWith('"') && content !== '""'),
      ),
    );

test("an empty day says one thing, and keeps saying it", async ({
  page,
}, info) => {
  // It writes in the day, so a repeat and a retry each need an empty one.
  const offset = info.repeatEachIndex * 5 + info.retry;
  const date = new Date(Date.UTC(2097, 0, 1 + offset))
    .toISOString()
    .slice(0, 10);
  await page.goto(`${home}/journal/${date}`);
  const entry = page.locator(`[data-journal-day="${date}"]`);
  const editor = entry.getByRole("textbox", { name: "Document editor" });
  await expect(editor).toBeVisible();
  const day = ['"Write something for this day"'];
  // The hint is there with the editor, and not a moment later.
  expect(await visibleHints(entry)).toEqual(day);
  await editor.click();
  expect(await visibleHints(entry)).toEqual(day);
  await page.keyboard.type("First");
  await expect.poll(() => visibleHints(entry)).toEqual([]);
  await page.keyboard.press("Enter");
  await expect
    .poll(() => visibleHints(entry))
    .toEqual(['"Type text or / for commands"']);
});

test("the hint of an empty day is in the first frame of its editor", async ({
  page,
}) => {
  // Look at every frame, and keep what the editor shows in its first one.
  await page.addInitScript(() => {
    const look = () => {
      const body = document.querySelector(
        '[data-journal-day="2098-03-15"] [data-better-editor-body]',
      );
      if (!body) return requestAnimationFrame(look);
      document.documentElement.dataset.firstHint = getComputedStyle(
        body,
        "::after",
      ).content;
    };
    requestAnimationFrame(look);
  });
  await page.goto(`${home}/journal/2098-03-15`);
  await expect(page.locator("html")).toHaveAttribute(
    "data-first-hint",
    '"Write something for this day"',
  );
});
