import type { Page, Request } from "@playwright/test";
import {
  block,
  createNote,
  openNote,
  savedBlocks,
  words,
} from "~/testing/browser/document-writer";
import { expect, requests, test } from "~/testing/browser/fixtures";
import {
  expectOutline,
  leadsTo,
  lines,
  paste,
  placeCaret,
  saveStatus,
  settle,
} from "~/testing/browser/writing";

test.use({ journalPagination: true });

const LOOKUPS = requests.lookups;
const text = (content: string) => block("paragraph", content);

/** Make looking up an address wait, until the test lets it finish or fail. */
async function holdLookups(page: Page) {
  let end = (_: "finish" | "fail") => {};
  const ended = new Promise<"finish" | "fail">((resolve) => {
    end = resolve;
  });
  await page.route(LOOKUPS, async (route) => {
    if ((await ended) === "finish") await route.continue();
    else await route.abort();
  });
  return async (how: "finish" | "fail") => {
    const lookup = (request: Request) => requests.lookups.test(request.url());
    const looked =
      how === "finish"
        ? page.waitForEvent("requestfinished", lookup)
        : page.waitForEvent("requestfailed", lookup);
    end(how);
    await looked;
    await settle(page);
  };
}

/** Another note, and its address as copied from the browser. */
async function anotherNote(page: Page) {
  const title = `Balcony garden ${crypto.randomUUID().slice(0, 4)}`;
  const { url } = await createNote(page, title);
  return {
    address: new URL(url, test.info().project.use.baseURL).href,
    title,
    url,
  };
}

test("an address on an empty line becomes a card, with a line to go on writing", {
  tag: "@computer",
}, async ({ page }) => {
  const { address, title } = await anotherNote(page);
  const editor = await openNote(page, []);
  await placeCaret(lines(editor).first(), 0);
  await paste(editor, { "text/plain": address });
  await page.keyboard.type("Written after it");
  const card = editor.getByRole("article", { name: `${title} reference card` });
  await expect(card).toHaveCount(1);
  await expect(editor.getByRole("article")).toHaveCount(1);
  await expectOutline(editor, ["Written after it"]);
  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  await expect(card).toHaveCount(1);
  await expectOutline(editor, ["Written after it"]);
});

test("writing goes on while the name of a pasted address is looked up", {
  tag: "@computer",
}, async ({ page, isMobile }) => {
  const { address, title, url } = await anotherNote(page);
  const editor = await openNote(page, [text("Before"), text("See this")]);
  const end = await holdLookups(page);
  await placeCaret(lines(editor).last(), "See ".length);
  await paste(editor, { "text/plain": address });
  const link = editor.locator("a");
  await expect(link).toHaveCount(1);
  await page.keyboard.type(" and ");
  // The link moves to a new line, and the lines above it change.
  await placeCaret(lines(editor).last(), "See ".length);
  await page.keyboard.press("Enter");
  await expect(lines(editor)).toHaveCount(3);
  await placeCaret(lines(editor).first());
  await page.keyboard.type(" all of it");
  await end("finish");
  await expect(link).toHaveText(title);
  await expect(link).toHaveAttribute("href", leadsTo(url));
  const written = ["Before all of it", "See ", `${title} and this`];
  await expectOutline(editor, written);
  // The caret stayed where the writer was.
  await page.keyboard.type("!");
  written[0] = "Before all of it!";
  await expectOutline(editor, written);
  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  await expectOutline(editor, written);

  // Undo takes the finished reference back in one step.
  await placeCaret(lines(editor).first());
  await page.keyboard.type(" ");
  await paste(editor, { "text/plain": address });
  await expect(link).toHaveText([title, title]);
  if (isMobile)
    await page.getByRole("button", { exact: true, name: "Undo" }).click();
  else await page.keyboard.press("ControlOrMeta+z");
  await expect(link).toHaveText(title);
  await expect(lines(editor).first()).toHaveText("Before all of it!");
});

test("a deleted or duplicated address does not come back when its lookup ends", async ({
  page,
}) => {
  const { address, title, url } = await anotherNote(page);
  const editor = await openNote(page, [text("Gone "), text("Twice ")]);
  const end = await holdLookups(page);
  const link = editor.locator("a");
  await placeCaret(lines(editor).last());
  await paste(editor, { "text/plain": address });
  await expect(link).toHaveCount(1);
  await page.keyboard.press("ControlOrMeta+d");
  await expect(link).toHaveCount(2);
  await placeCaret(lines(editor).first());
  await paste(editor, { "text/plain": address });
  await expect(link).toHaveCount(3);
  await page.keyboard.press("Backspace");
  if ((await link.count()) === 3) await page.keyboard.press("Backspace");
  await expect(link).toHaveCount(2);
  await page.keyboard.type("for good");
  await end("finish");
  await expect(lines(editor).nth(1)).toHaveText(`Twice ${title}`);
  await expect(lines(editor).first()).toHaveText("Gone for good");
  // The copy is a link to the same note.
  await expect(link).toHaveCount(2);
  expect(
    await link
      .last()
      .evaluate((a: HTMLAnchorElement) => new URL(a.href).pathname),
  ).toBe(url);
});

test("an address that can't be looked up stays as it was written", async ({
  page,
}) => {
  const alias = {
    content: [words("my alias", { bold: true })],
    href: "https://example.com/alias",
    type: "link" as const,
  };
  const editor = await openNote(page, [
    block("paragraph", [words("Before "), alias, words(" after")]),
    text("See "),
  ]);
  const end = await holdLookups(page);
  // Turning a link into a mention looks its address up.
  await editor.getByRole("link", { name: "my alias" }).selectText();
  await page.getByRole("button", { exact: true, name: "Display as" }).click();
  await page.getByRole("menuitem", { exact: true, name: "Mention" }).click();
  await expect(editor.locator("strong")).toHaveCount(0);
  await placeCaret(lines(editor).last());
  await paste(editor, { "text/plain": "https://example.com/pasted" });
  await expect(editor.locator("a")).toHaveCount(2);
  await end("fail");
  await expectOutline(editor, [
    "Before my alias after",
    "See https://example.com/pasted",
  ]);
  await expect(editor.locator("strong")).toHaveText("my alias");
  await expect(editor.getByRole("link", { name: "my alias" })).toHaveAttribute(
    "href",
    alias.href,
  );
});

test("the address of a website keeps the section that it leads to", async ({
  page,
}) => {
  const address = "https://example.com/guide?step=2#section";
  const editor = await openNote(page, [text("See ")]);
  await placeCaret(lines(editor).first());
  await paste(editor, { "text/plain": address });
  const link = editor.locator("a");
  await expect(link).toHaveAttribute("href", address);
  await expect
    .poll(async () => JSON.stringify(await savedBlocks(page)))
    .toContain('"resolutionToken":""');
  await page.reload();
  await expect(link).toHaveAttribute("href", address);
});

test("an address stays text in code, and a part of a longer text stays in it", async ({
  page,
}) => {
  const { address } = await anotherNote(page);
  const editor = await openNote(page, [
    block("codeBlock", "open "),
    text("Read "),
  ]);
  await placeCaret(editor.locator("pre code"));
  await paste(editor, { "text/plain": address });
  await expect(editor.locator("pre")).toHaveText(`open ${address}`);
  await expect(editor.locator("a")).toHaveCount(0);
  await placeCaret(lines(editor).last());
  await paste(editor, { "text/plain": `this: ${address} first` });
  await expect(lines(editor).last()).toHaveText(`Read this: ${address} first`);
});

test("a copied mention still names its note where it is pasted", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "Only Chromium lets a test copy");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const { address, title, url } = await anotherNote(page);
  const editor = await openNote(page, [text("See "), text("Again: ")]);
  await placeCaret(lines(editor).first());
  await paste(editor, { "text/plain": address });
  const link = editor.locator("a");
  await expect(link).toHaveText(title);
  await page.keyboard.press("Shift+ArrowLeft");
  await settle(page);
  await page.keyboard.press("ControlOrMeta+c");
  await placeCaret(lines(editor).last());
  await page.keyboard.press("ControlOrMeta+v");
  await expect(link).toHaveText([title, title]);
  await expect(link.last()).toHaveAttribute("href", leadsTo(url));
  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  await expectOutline(editor, [`See ${title}`, `Again: ${title}`]);
});
