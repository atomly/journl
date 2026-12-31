import type { Locator } from "@playwright/test";
import {
  block,
  createNote,
  openNote,
  words,
} from "~/testing/browser/document-writer";
import {
  expect,
  expectSaved,
  requests,
  test,
} from "~/testing/browser/fixtures";
import {
  expectOutline,
  expectSelected,
  lines,
  paste,
  placeCaret,
} from "~/testing/browser/writing";

test.use({ journalPagination: true });

const SEEDS = "https://example.com/seeds";
const POTS = "https://example.com/pots?size=small#blue";

/** Select these words in a line, as a double press or a drag does. */
async function select(line: Locator, text: string) {
  await placeCaret(line, 0);
  await line.evaluate((element, text) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const nodes: Node[] = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    const start = nodes
      .map((node) => node.textContent)
      .join("")
      .indexOf(text);
    const place = (offset: number): [Node, number] => {
      let rest = offset;
      for (const node of nodes) {
        const length = node.textContent?.length ?? 0;
        if (rest <= length) return [node, rest];
        rest -= length;
      }
      throw new Error(`No “${text}” in this line`);
    };
    getSelection()?.setBaseAndExtent(
      ...place(start),
      ...place(start + text.length),
    );
  }, text);
  await expectSelected(line.page(), text);
}

test("an address pasted over words becomes their link", {
  tag: "@computer",
}, async ({ page }) => {
  let lookups = 0;
  page.on("request", (request) => {
    if (requests.lookups.test(request.url())) lookups++;
  });
  const editor = await openNote(page, [
    block("paragraph", [
      words("Read the "),
      words("seed", { bold: true }),
      words(" list today"),
    ]),
  ]);
  const line = lines(editor).first();
  await select(line, "the seed list");
  await paste(editor, { "text/plain": SEEDS });
  const link = editor.getByRole("link");
  await expect(line).toHaveText("Read the seed list today");
  await expect(line.locator("strong")).toHaveText("seed");
  await expect(link).toHaveText(["the ", "seed", " list"]);
  for (const part of await link.all())
    await expect(part).toHaveAttribute("href", SEEDS);
  // The words were chosen already, so nothing asks how to show the link.
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(editor).toBeFocused();

  await expectSaved(page);
  await page.reload();
  await expect(line).toHaveText("Read the seed list today");
  await expect(link).toHaveText(["the ", "seed", " list"]);
  expect(lookups).toBe(0);
});

test("a new address takes the place of the old one, and one undo brings that back", async ({
  isMobile,
  page,
}) => {
  const editor = await openNote(page, [block("paragraph", "Buy pots")]);
  const line = lines(editor).first();
  const link = editor.getByRole("link", { exact: true, name: "pots" });
  const undo = () =>
    isMobile
      ? page.getByRole("button", { exact: true, name: "Undo" }).click()
      : page.keyboard.press("ControlOrMeta+z");
  await placeCaret(line);
  await page.keyboard.insertText(" soon");
  await select(line, "pots");
  await paste(editor, { "text/plain": SEEDS });
  await expect(link).toHaveAttribute("href", SEEDS);
  // Safari and other apps also say the address as a link to itself.
  await paste(editor, {
    "text/html": `<a href="${POTS}">${POTS}</a>`,
    "text/plain": POTS,
  });
  await expect(link).toHaveAttribute("href", POTS);
  await expect(line).toHaveText("Buy pots soon");
  await undo();
  await expect(link).toHaveAttribute("href", SEEDS);
  await undo();
  await expect(link).toHaveCount(0);
  await expect(line).toHaveText("Buy pots soon");
});

test("the address of a page becomes the link of the words, not its title", async ({
  page,
}, { project }) => {
  const { url } = await createNote(page, "Balcony garden");
  const address = new URL(url, project.use.baseURL).href;
  const editor = await openNote(page, [block("paragraph", "See my plan")]);
  await select(lines(editor).first(), "my plan");
  await paste(editor, { "text/plain": address });
  await expect(editor.getByRole("link")).toHaveText("my plan");
  await expect(editor.getByRole("link")).toHaveAttribute("href", address);
  await expectSaved(page);
  await expectOutline(editor, ["See my plan"]);
});

test("in code and without formatting, an address stays text", async ({
  page,
}) => {
  const editor = await openNote(page, [
    block("paragraph", "Read the list"),
    block("codeBlock", "fetch(address)"),
  ]);
  const code = editor.locator("pre code");
  await select(code, "address");
  await paste(editor, { "text/plain": SEEDS });
  await expect(code).toHaveText(`fetch(${SEEDS})`);

  const line = lines(editor).first();
  await select(line, "the list");
  // Mod+Shift+V. The key decides, because the browser sends the same paste.
  await page.keyboard.down("Shift");
  await paste(editor, { "text/plain": SEEDS });
  await page.keyboard.up("Shift");
  await expect(line).toHaveText(`Read ${SEEDS}`);
  await expect(editor.getByRole("link")).toHaveCount(0);
});

test("a paste that is more than one address still takes the place of the words", async ({
  page,
}) => {
  const editor = await openNote(page, [
    block("paragraph", "Read the list"),
    block("paragraph", "One"),
    block("paragraph", "Two"),
  ]);
  const line = lines(editor).first();
  await select(line, "the list");
  await paste(editor, { "text/plain": `see ${SEEDS}` });
  await expect(line).toHaveText(`Read see ${SEEDS}`);

  // Words of two lines are more than one place for a link.
  await lines(editor)
    .nth(1)
    .evaluate((first) => {
      const last = first.ownerDocument
        .evaluate("//*[text()='Two']", first.ownerDocument)
        .iterateNext();
      if (last) getSelection()?.setBaseAndExtent(first, 0, last, 1);
    });
  await expectSelected(page, "One Two");
  await paste(editor, { "text/plain": SEEDS });
  await expect(lines(editor)).toHaveText([`Read see ${SEEDS}`, SEEDS]);
});

test("a link to something other than a web address takes the place of the words", async ({
  page,
}) => {
  const editor = await openNote(page, [block("paragraph", "Keep this")]);
  const line = lines(editor).first();
  let words = "Keep";
  for (const address of ["README.md", "mailto:shop@example.com"]) {
    await select(line, words);
    await paste(editor, {
      "text/html": `<a href="${address}">${address}</a>`,
      "text/plain": address,
    });
    await expect(line).toHaveText(`${address} this`);
    words = address;
  }
});
