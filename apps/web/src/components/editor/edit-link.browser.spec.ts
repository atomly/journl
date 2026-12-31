import type { Locator, Page } from "@playwright/test";
import {
  block,
  documentOf,
  openNote,
  words,
  writeToDocument,
} from "~/testing/browser/document-writer";
import { expect, expectSaved, test } from "~/testing/browser/fixtures";
import {
  expectOutline,
  lines,
  pageEditor,
  placeCaret,
  selectLines,
  settle,
} from "~/testing/browser/writing";

test.use({ journalPagination: true });

const SEEDS = "https://example.com/seeds";
const POTS = "https://example.com/pots";

const link = (text: string | ReturnType<typeof words>[], href = SEEDS) => ({
  content: typeof text === "string" ? [words(text)] : text,
  href,
  type: "link" as const,
});
const sentence = [words("Read "), link("the seed list"), words(" today")];

const popup = (page: Page) => page.getByRole("dialog", { name: "Link" });
const address = (page: Page) =>
  popup(page).getByRole("textbox", { name: "Link URL" });
const linkText = (page: Page) =>
  popup(page).getByRole("textbox", { name: "Link text" });
const toolbar = (page: Page) =>
  page.getByRole("toolbar", { name: "Editor controls" });

/** Open the form with the cursor in the link of this line. */
async function editLink(line: Locator, isMobile: boolean) {
  const page = line.page();
  await line.getByRole("link").first().click();
  await settle(page);
  if (isMobile)
    await toolbar(page).getByRole("button", { name: "Edit link" }).click();
  else await popup(page).getByRole("button", { name: "Edit" }).click();
  await expect(address(page)).toBeFocused();
  // The card is gone.
  await expect(popup(page)).toHaveCount(1);
}

test("a click on a link shows a card with its address", async ({
  isMobile,
  page,
}) => {
  test.skip(isMobile, "On a phone the toolbar has the actions of a link");
  const long = `${SEEDS}/for-the-balcony-and-the-garden/in-the-spring`;
  const editor = await openNote(page, [
    block("paragraph", [words("Read "), link("the seed list", long)]),
  ]);
  const line = lines(editor).first();
  await line.getByRole("link").click();
  const open = popup(page).getByRole("link");
  await expect(open).toHaveText(long.replace("https://", ""));
  await expect(open).toHaveAttribute("href", long);
  await expect(open).toHaveAttribute("target", "_blank");
  await expect(toolbar(page)).toHaveCount(0);
  await expect(editor).toBeFocused();

  await page.evaluate(() => {
    navigator.clipboard.writeText = async (text) => {
      document.title = text;
    };
  });
  await popup(page).getByRole("button", { name: "Copy link" }).click();
  await expect(
    popup(page).getByRole("button", { name: "Copied" }),
  ).toBeVisible();
  await expect(page).toHaveTitle(long);

  await page.keyboard.press("Escape");
  await expect(popup(page)).toHaveCount(0);
  await line.getByRole("link").click();
  await expect(popup(page)).toBeVisible();
  // It must not cover the line below while someone writes.
  await page.keyboard.insertText("!");
  await expect(popup(page)).toHaveCount(0);
  await expect(line).toContainText("!");
});

test("a double click opens the website, without a card in the way", async ({
  context,
  isMobile,
  page,
}) => {
  test.skip(isMobile, "A phone has no double click");
  await context.route(`${SEEDS}**`, (route) =>
    route.fulfill({ body: "Seeds" }),
  );
  const editor = await openNote(page, [block("paragraph", sentence)]);
  const opened = context.waitForEvent("page");
  await editor.getByRole("link").dblclick();
  await expect.poll(async () => (await opened).url()).toBe(SEEDS);
  await expect(popup(page)).toHaveCount(0);
});

/** Enough lines between a link and the next text, which its form would cover. */
const linesUnderForm = () =>
  Array.from({ length: 10 }, (_, index) =>
    block("paragraph", `Line ${index + 1}`),
  );

test("the link button is beside “Display as” while only a link is selected", async ({
  isMobile,
  page,
}) => {
  test.skip(isMobile, "On a phone the actions of a link come first");
  const editor = await openNote(page, [
    block("paragraph", [link("the seed list")]),
    ...linesUnderForm(),
    block("paragraph", "Plain words"),
  ]);
  const button = toolbar(page).getByRole("button", { name: "Edit link" });
  await selectLines(lines(editor).first());
  await expect(popup(page)).toHaveCount(0);
  const names = await toolbar(page)
    .getByRole("button")
    .evaluateAll((all) =>
      all.map((one) => one.getAttribute("aria-label") ?? one.textContent),
    );
  expect(names.slice(-3)).toEqual(["Display as", "Edit link", "More actions"]);
  await button.click();
  await expect(address(page)).toHaveValue(SEEDS);
  await expect(linkText(page)).toHaveValue("the seed list");
  // The form gets the focus a moment after it shows. Until then, the note
  // gets the keys.
  await expect(address(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await selectLines(lines(editor).last());
  await expect(toolbar(page)).toBeVisible();
  await expect(button).toHaveCount(0);
});

test("a click in the text counts while the form is still closing", async ({
  isMobile,
  page,
}) => {
  test.skip(isMobile, "Clicks with a mouse");
  const editor = await openNote(page, [
    block("paragraph", [link("the seed list")]),
    ...linesUnderForm(),
    block("paragraph", "Plain words"),
  ]);
  await selectLines(lines(editor).first());
  await page.keyboard.press("ControlOrMeta+k");
  await expect(address(page)).toBeFocused();
  await popup(page).evaluate(async (form) => {
    await Promise.all(form.getAnimations().map(({ finished }) => finished));
  });
  await settle(page);
  await page.keyboard.press("Escape");
  await expect(popup(page)).toHaveAttribute("data-closed");
  // The form is gone just before the editor hears where the click put the
  // cursor. That is a moment in 100 ms, so the form waits for it here.
  await popup(page).evaluate((form) => {
    // One that ended just before the pause is not in the list later.
    const closing = form.getAnimations();
    for (const animation of closing) animation.pause();
    const end = () => {
      if (!document.activeElement?.closest("[contenteditable=true]")) return;
      window.removeEventListener("selectionchange", end, true);
      for (const animation of closing) animation.finish();
    };
    window.addEventListener("selectionchange", end, true);
  });
  await lines(editor)
    .last()
    .click({ position: { x: 30, y: 12 } });
  await expect(popup(page)).toHaveCount(0);
  await settle(page);
  await page.keyboard.insertText("!");
  await expect(lines(editor).last()).toHaveText(/^Pl.*!.*rds$/);
  await expect(lines(editor).first()).toHaveText("the seed list");
});

test("on a phone, the actions of a link come first in the toolbar", async ({
  isMobile,
  page,
}) => {
  test.skip(!isMobile, "A computer shows a card");
  const editor = await openNote(page, [block("paragraph", sentence)]);
  const line = lines(editor).first();
  const buttons = toolbar(page).getByRole("button");
  await placeCaret(line, 2);
  await expect(buttons.first()).not.toHaveText("Edit link");
  await placeCaret(line, "Read the".length);
  await expect(buttons.first()).toHaveText("Edit link");
  await expect(popup(page)).toHaveCount(0);
  await toolbar(page).getByRole("button", { name: "Remove link" }).click();
  await expect(editor.getByRole("link")).toHaveCount(0);
  await expect(line).toHaveText("Read the seed list today");
  await expect(editor).toBeFocused();
  await toolbar(page).getByRole("button", { name: "Undo" }).click();
  await expect(editor.getByRole("link")).toHaveAttribute("href", SEEDS);
});

test("what someone types in the form is in the text at once", async ({
  isMobile,
  page,
}) => {
  const editor = await openNote(page, [block("paragraph", sentence)]);
  const line = lines(editor).first();
  const anchor = editor.getByRole("link");
  await editLink(line, isMobile);
  await address(page).fill("example.com/pots");
  await expect(anchor).toHaveAttribute("href", POTS);
  await expect(address(page)).toHaveValue("example.com/pots");
  await linkText(page).click();
  // Leaving the field shows the whole address.
  await expect(address(page)).toHaveValue(POTS);
  await linkText(page).fill("");
  await linkText(page).pressSequentially("the blue pots");
  await expect(line).toHaveText("Read the blue pots today");
  await expect(popup(page)).toBeVisible();
  await linkText(page).press("Enter");
  await expect(popup(page)).toHaveCount(0);
  await expect(editor).toBeFocused();
  await expect(line).toHaveText("Read the blue pots today");

  await expectSaved(page);
  await page.reload();
  await expect(line).toHaveText("Read the blue pots today");
  await expect(anchor).toHaveText("the blue pots");
  await expect(anchor).toHaveAttribute("href", POTS);
});

test("the form says what is wrong, but not while someone types", async ({
  isMobile,
  page,
}) => {
  const editor = await openNote(page, [block("paragraph", sentence)]);
  const line = lines(editor).first();
  const anchor = editor.getByRole("link");
  await editLink(line, isMobile);
  const problem = popup(page).getByRole("alert");
  for (const wrong of [
    "example",
    "javascript:alert(1)",
    "https://",
    "a b.com",
  ]) {
    await address(page).fill(wrong);
    expect(await problem.count()).toBe(0);
    await linkText(page).focus();
    await expect(problem).toHaveText("Enter an address like example.com.");
    await expect(address(page)).toHaveAttribute("aria-invalid", "true");
    await expect(address(page)).toHaveAccessibleDescription(
      "Enter an address like example.com.",
    );
    await expect(anchor).toHaveAttribute("href", SEEDS);
  }
  // Without leaving the field, a pause is enough.
  await address(page).fill("pots");
  expect(await problem.count()).toBe(0);
  await expect(problem).toHaveCount(1);
  await address(page).fill("example.com/pots");
  await expect(problem).toHaveCount(0);
  await expect(address(page)).toHaveAttribute("aria-invalid", "false");
  await expect(anchor).toHaveAttribute("href", POTS);

  await address(page).fill("");
  await linkText(page).fill("");
  await expect(problem).toHaveText([
    "Enter an address, or choose “Remove link”.",
    "Enter the words to show for this link.",
  ]);
  await page.keyboard.press("Escape");
  await expect(popup(page)).toHaveCount(0);
  await expectSaved(page);
  await page.reload();
  await expect(line).toHaveText("Read the seed list today");
  await expect(anchor).toHaveAttribute("href", POTS);
});

test("the form stays on its side of the link when a message makes it higher", async ({
  isMobile,
  page,
}) => {
  // On a phone, the form is too wide to start where this link does.
  const editor = await openNote(page, [
    block("paragraph", [words("Order it from "), link("the seed list")]),
  ]);
  const line = lines(editor).first();
  await editLink(line, isMobile);
  const top = async () => (await popup(page).boundingBox())?.y ?? 0;
  const { height = 0 } = (await popup(page).boundingBox()) ?? {};
  const text = await line.getByRole("link").boundingBox();
  expect(await top()).toBeGreaterThanOrEqual(
    (text?.y ?? 0) + (text?.height ?? 0) - 1,
  );
  // Just enough room for the form as it is.
  await page.setViewportSize({
    height: Math.ceil((await top()) + height + 12),
    width: page.viewportSize()?.width ?? 0,
  });
  await settle(page);
  const before = await top();
  await address(page).fill("example");
  await linkText(page).focus();
  await expect(popup(page).getByRole("alert")).toBeVisible();
  await settle(page);
  expect(before - (await top())).toBeLessThan(60);
});

test("the form opens above the link when there is no room below", async ({
  isMobile,
  page,
}) => {
  const editor = await openNote(page, [
    ...["One", "Two", "Three", "Four"].map((text) => block("paragraph", text)),
    block("paragraph", sentence),
  ]);
  const line = lines(editor).last();
  const box = await line.boundingBox();
  await page.setViewportSize({
    height: Math.ceil((box?.y ?? 0) + 120),
    width: page.viewportSize()?.width ?? 0,
  });
  await editLink(line, isMobile);
  const gap = async () => {
    const form = await popup(page).boundingBox();
    const words = await line.getByRole("link").boundingBox();
    if (!form || !words) throw new Error("Nothing to compare");
    expect(form.y).toBeGreaterThanOrEqual(0);
    return words.y - form.y - form.height;
  };
  await expect.poll(gap).toBeGreaterThanOrEqual(0);
  await address(page).fill("example");
  await linkText(page).fill("the seeds");
  await expect(popup(page).getByRole("alert")).toBeVisible();
  // So the words can be seen while they change.
  await expect.poll(gap).toBeGreaterThanOrEqual(0);
  await expect(line).toHaveText("Read the seeds today");
});

test("the field that someone types in stays visible above a phone's keyboard", async ({
  isMobile,
  page,
}) => {
  const editor = await openNote(page, [block("paragraph", sentence)]);
  await editLink(lines(editor).first(), isMobile);
  // What a keyboard leaves of a phone.
  await page.setViewportSize({
    height: 330,
    width: page.viewportSize()?.width ?? 0,
  });
  const visible = async (field: Locator) => {
    await expect(field).toBeFocused();
    await expect(field).toBeInViewport({ ratio: 1 });
  };
  await address(page).fill("example");
  await visible(address(page));
  await linkText(page).click();
  await linkText(page).fill("");
  await visible(linkText(page));
  await expect(popup(page).getByRole("alert")).toHaveCount(2);
  await visible(linkText(page));
  await linkText(page).pressSequentially("the seeds");
  await visible(linkText(page));
  await expect(popup(page).getByRole("alert")).toHaveCount(1);
  await expect(popup(page)).toBeInViewport({ ratio: 1 });
});

test("one undo takes back everything that one visit to the form changed", async ({
  isMobile,
  page,
}) => {
  const editor = await openNote(page, [block("paragraph", sentence)]);
  const line = lines(editor).first();
  const anchor = editor.getByRole("link");
  await placeCaret(line);
  await page.keyboard.insertText(" or later");
  await editLink(line, isMobile);
  await address(page).fill(POTS);
  await page.waitForTimeout(700); // Longer than what one undo groups together.
  await linkText(page).fill("");
  await linkText(page).pressSequentially("the pots");
  await expect(line).toHaveText("Read the pots today or later");
  // A click outside keeps it too.
  await placeCaret(line);
  await expect(popup(page)).toHaveCount(0);
  if (isMobile) await page.getByRole("button", { name: "Undo" }).click();
  else await page.keyboard.press("ControlOrMeta+z");
  await expect(line).toHaveText("Read the seed list today or later");
  await expect(anchor).toHaveAttribute("href", SEEDS);
  await expectSaved(page);
  await page.reload();
  await expect(line).toHaveText("Read the seed list today or later");
  await expect(anchor).toHaveAttribute("href", SEEDS);
});

test("“Remove link” keeps the words", async ({ isMobile, page }) => {
  const editor = await openNote(page, [block("paragraph", sentence)]);
  const line = lines(editor).first();
  await editLink(line, isMobile);
  await popup(page).getByRole("button", { name: "Remove link" }).click();
  await expect(popup(page)).toHaveCount(0);
  await expect(editor).toBeFocused();
  await expect(editor.getByRole("link")).toHaveCount(0);
  await expectSaved(page);
  await page.reload();
  await expect(line).toHaveText("Read the seed list today");
  await expect(editor.getByRole("link")).toHaveCount(0);
});

test("words keep the formatting that all of them had", async ({
  isMobile,
  page,
}) => {
  const editor = await openNote(page, [
    block("paragraph", [
      link([words("the "), words("seed", { bold: true }), words(" list")]),
    ]),
    block("paragraph", [link([words("the pots", { bold: true })])]),
  ]);
  for (const [index, bold] of [
    [0, 0],
    [1, 1],
  ] as const) {
    const line = lines(editor).nth(index);
    await editLink(line, isMobile);
    // A new address leaves the formatting alone.
    await address(page).fill(POTS);
    await expect(line.locator("strong")).toHaveCount(1);
    await linkText(page).fill("our garden");
    await expect(line).toHaveText("our garden");
    await expect(line.locator("strong")).toHaveCount(bold);
    await expect(line.getByRole("link")).toHaveText("our garden");
    await linkText(page).press("Enter");
    await expect(popup(page)).toHaveCount(0);
  }
  await expectSaved(page);
  await page.reload();
  await expect(lines(editor)).toHaveText(["our garden", "our garden"]);
  await expect(editor.locator("strong")).toHaveText("our garden");
});

test("Mod+K makes a link of plain words as soon as the address is valid", async ({
  page,
}) => {
  const editor = await openNote(page, [block("paragraph", "Seed list")]);
  const line = lines(editor).first();
  const anchor = editor.getByRole("link");
  await selectLines(line);
  await page.keyboard.press("ControlOrMeta+k");
  await address(page).pressSequentially("exam");
  await linkText(page).fill("The seed list");
  await page.keyboard.press("Escape");
  await expect(popup(page)).toHaveCount(0);
  await expect(line).toHaveText("Seed list");
  await expect(anchor).toHaveCount(0);

  await page.keyboard.press("ControlOrMeta+k");
  await expect(address(page)).toHaveValue("");
  await linkText(page).fill("The seed list");
  await expect(line).toHaveText("Seed list");
  await address(page).fill("example.com/seeds");
  await expect(anchor).toHaveText("The seed list");
  await expect(anchor).toHaveAttribute("href", SEEDS);
  await expect(popup(page).getByRole("button")).toHaveCount(0);
  await address(page).press("Enter");
  await expectSaved(page);
  await page.reload();
  await expect(line).toHaveText("The seed list");
  await expect(anchor).toHaveAttribute("href", SEEDS);
});

test("Mod+K without words writes the address as a link", async ({ page }) => {
  const editor = await openNote(page, [block("paragraph", "Read ")]);
  const line = lines(editor).first();
  await placeCaret(line);
  await page.keyboard.press("ControlOrMeta+k");
  await address(page).pressSequentially("example.com/seeds");
  await expect(line).toHaveText("Read example.com/seeds");
  await linkText(page).fill("the list");
  await address(page).fill("example.com/pots");
  await expect(line).toHaveText("Read the list");
  await expect(editor.getByRole("link")).toHaveAttribute("href", POTS);
  await address(page).press("Enter");
  await expectSaved(page);
  await page.reload();
  await expect(line).toHaveText("Read the list");
  await expect(editor.getByRole("link")).toHaveText("the list");
});

test("an empty address takes back a link that this visit made", async ({
  page,
}) => {
  const editor = await openNote(page, [
    block("paragraph", "Read "),
    block("paragraph", [
      words("Seed", { bold: true }),
      words(" list "),
      link("today", POTS),
    ]),
  ]);
  const [first, second] = [lines(editor).nth(0), lines(editor).nth(1)];
  await placeCaret(first);
  await page.keyboard.press("ControlOrMeta+k");
  await address(page).pressSequentially("example.com");
  await expect(first).toHaveText("Read example.com");
  for (const _ of "example.com") await address(page).press("Backspace");
  await expect(first).toHaveText("Read ");
  await expect(first.getByRole("link")).toHaveCount(0);
  // It can still become a link again.
  await address(page).pressSequentially("example.com");
  await expect(first).toHaveText("Read example.com");
  await address(page).fill("");
  await page.keyboard.press("Escape");
  await expect(popup(page)).toHaveCount(0);
  await expect(first).toHaveText("Read ");
  await expect(first.getByRole("link")).toHaveCount(0);

  await selectLines(second);
  await page.keyboard.press("ControlOrMeta+k");
  await address(page).pressSequentially("example.com");
  await expect(second.getByRole("link").first()).toHaveAttribute(
    "href",
    "https://example.com",
  );
  await linkText(page).fill("Our list");
  await expect(second).toHaveText("Our list");
  await address(page).fill("");
  // The link in it was there before.
  await expect(second).toHaveText("Seed list today");
  await expect(second.locator("strong")).toHaveText("Seed");
  await expect(second.getByRole("link")).toHaveText("today");
  await expect(linkText(page)).toHaveValue("Our list");
  await page.keyboard.press("Escape");
  await expect(popup(page)).toHaveCount(0);

  await expectSaved(page);
  await page.reload();
  await expect(first).toHaveText("Read ");
  await expect(second).toHaveText("Seed list today");
  await expect(second.locator("strong")).toHaveText("Seed");
  await expect(editor.getByRole("link")).toHaveText("today");
  await expect(editor.getByRole("link")).toHaveAttribute("href", POTS);
});

test("the form follows the link while someone else writes", {
  tag: "@computer",
}, async ({ isMobile, page }) => {
  const editor = await openNote(page, [
    block("paragraph", "First"),
    block("paragraph", sentence),
    block("paragraph", "Last"),
  ]);
  const id = await documentOf(page);
  const line = editor.getByRole("paragraph").filter({ hasText: "today" });
  const anchor = editor.getByRole("link");
  const other = await page.context().newPage();
  await other.goto(page.url());
  const theirs = pageEditor(other);
  const theirLine = theirs.getByRole("paragraph").filter({ hasText: "today" });
  await expect(theirs).toBeEditable();

  await editLink(line, isMobile);
  await linkText(page).fill("the seed lists");
  await expect(theirLine).toHaveText("Read the seed lists today");

  // Before it, in it and after it.
  await placeCaret(theirLine, "Read ".length);
  await other.keyboard.insertText("all of ");
  await placeCaret(theirLine, "Read all of the ".length);
  await other.keyboard.insertText("long ");
  await placeCaret(theirLine);
  await other.keyboard.insertText(" or later");
  await expect(line).toHaveText(
    "Read all of the long seed lists today or later",
  );
  await expect(linkText(page)).toHaveValue("the long seed lists");
  await linkText(page).press("End");
  await linkText(page).pressSequentially("!");
  await expect(line).toHaveText(
    "Read all of the long seed lists! today or later",
  );
  await expect(theirLine).toHaveText(
    "Read all of the long seed lists! today or later",
  );

  // To another line of its own, with a new paragraph before it.
  await placeCaret(theirLine, "Read all of ".length);
  await other.keyboard.press("Enter");
  await expect(lines(editor)).toHaveCount(4);
  await address(page).fill(POTS);
  await expect(anchor).toHaveAttribute("href", POTS);
  await expect(anchor).toHaveText("the long seed lists!");
  await expectOutline(editor, [
    "First",
    "Read all of ",
    "the long seed lists! today or later",
    "Last",
  ]);
  await expect(popup(page)).toBeVisible();
  await expect(theirs.getByRole("link")).toHaveAttribute("href", POTS);

  // The line goes, and nothing else gets the link.
  await writeToDocument(page.request, id, (blocks) => {
    const gone = blocks[2];
    if (!gone) throw new Error("Missing line");
    return [{ id: gone.id, type: "remove" }];
  });
  await expect(lines(editor)).toHaveCount(3);
  await expect(popup(page)).toHaveCount(0);
  await expect(anchor).toHaveCount(0);
});

test("the form closes when someone else takes the link away", async ({
  isMobile,
  page,
}) => {
  const editor = await openNote(page, [block("paragraph", sentence)]);
  const line = lines(editor).first();
  const other = await page.context().newPage();
  await other.goto(page.url());
  const theirs = pageEditor(other);
  await expect(theirs).toBeEditable();
  await editLink(line, isMobile);
  await address(page).fill("not yet");
  await placeCaret(lines(theirs).first(), "Read the".length);
  await other.keyboard.press("ControlOrMeta+k");
  await popup(other).getByRole("button", { name: "Remove link" }).click();
  await expect(popup(page)).toHaveCount(0);
  await expect(line).toHaveText("Read the seed list today");
  await expect(editor.getByRole("link")).toHaveCount(0);
});
