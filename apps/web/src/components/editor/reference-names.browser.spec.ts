import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import {
  block,
  createNote,
  documentOf,
  mention,
  openNote,
  pointsTo,
  saveBlocks,
  words,
} from "~/testing/browser/document-writer";
import {
  createPageFromSidebar,
  expect,
  journalEditor,
  requests,
  test,
} from "~/testing/browser/fixtures";
import {
  lines,
  pageEditor,
  paste,
  placeCaret,
  placeCaretAtEnd,
  saveStatus,
  settle,
} from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

const PREVIEWS = requests.previews;
/** A mention in the text. The notes of these tests have no other links. */
const CHIP = ":is([role=textbox], [role=document]) a";

type Look = { text: string; width: number };
declare global {
  interface Window {
    /** Each look that the first chip had, in order. */
    chipLooks: Look[];
  }
}

/** Save a sentence that mentions a note, as another device would. */
async function saveMention(page: Page, target: string, date?: string) {
  await saveBlocks(page, await documentOf(page, date), [
    {
      content: [
        words("Buy soil for "),
        mention({ documentId: target }),
        words(" before the weekend."),
      ],
      id: randomUUID(),
      type: "paragraph",
    },
  ]);
}

/** Note how the first chip looks in every frame, from the first one on. */
async function watchChip(page: Page) {
  await page.addInitScript((selector) => {
    window.chipLooks = [];
    const look = () => {
      const chip = document.querySelector(selector);
      if (chip) {
        const { width } = chip.getBoundingClientRect();
        const next = { text: chip.textContent ?? "", width: Math.round(width) };
        const last = window.chipLooks.at(-1);
        if (last?.text !== next.text || last.width !== next.width)
          window.chipLooks.push(next);
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }, CHIP);
}

/** How the first chip has looked, once a frame has shown it. */
async function looksOfChip(page: Page) {
  const looks = () => page.evaluate(() => window.chipLooks);
  await expect.poll(async () => (await looks()).length).toBeGreaterThan(0);
  return looks();
}

/** What the first chip has said since {@link watchChip}, in order. */
const chipNames = (page: Page) =>
  page.evaluate(() =>
    window.chipLooks
      .map(({ text }) => text)
      .filter((text, index, all) => text !== all[index - 1]),
  );

/**
 * What the links and cards of a note ask the server from now on. Answers take
 * half a second, so that everything in between can be seen.
 */
async function slowReferences(page: Page) {
  const seen = { lookups: 0, previews: 0 };
  await page.route(/references\.(resolveUrls|getPreviews)/, async (route) => {
    const url = route.request().url();
    if (requests.lookups.test(url)) seen.lookups++;
    if (requests.previews.test(url)) seen.previews++;
    await new Promise((resolve) => setTimeout(resolve, 500));
    await route.continue().catch(() => {});
  });
  return seen;
}

/** A second after a save, this window reads what the save can have changed. */
const refreshAfterSave = (page: Page) =>
  page.waitForResponse(/references\.listBacklinks/);

/** Hold back previews, and count how many were asked for. */
async function holdPreviews(page: Page) {
  let asked = 0;
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(PREVIEWS, async (route) => {
    asked++;
    await released;
    await route.continue().catch(() => {});
  });
  return { asked: () => asked, release: () => release() };
}

test("a page shows the names of the notes it refers to from its first frame", {
  tag: "@computer",
}, async ({ page }) => {
  const title = `Small balcony garden ${crypto.randomUUID().slice(0, 4)}`;
  await page.goto(`${home}/journal`);
  const target = await createNote(page, title);
  await createPageFromSidebar(page);
  const editor = pageEditor(page);
  await saveMention(page, target.documentId);
  // This tab asks for the name too. Let it finish before counting.
  await expect(editor.locator("a")).toHaveText(title);

  await watchChip(page);
  const previews = await holdPreviews(page);
  const connected = page.waitForResponse(requests.changes);
  await page.reload();
  const chip = editor.locator("a");
  await expect(chip).toHaveText(title);
  await page.evaluate(() => document.fonts.ready);
  // The page connects last, so any request for a preview is out by now.
  await connected;
  expect(previews.asked()).toBe(0);
  const looks = await looksOfChip(page);
  expect(new Set(looks.map(({ text }) => text))).toEqual(new Set([title]));
  expect(new Set(looks.map(({ width }) => width)).size).toBe(1);

  // What the chip does not show loads once someone asks for it.
  await chip.click();
  const card = page.getByRole("dialog");
  await expect(card.getByRole("status")).toHaveText("Loading preview…");
  previews.release();
  await expect(card.getByRole("status")).toHaveText("No description yet.");
  await expect(chip).toHaveText(title);
});

test("journal days show the names of the notes they refer to from their first frame", async ({
  page,
}, info) => {
  const day = info.project.name === "desktop-chromium" ? "10" : "20";
  const date = `${1960 + info.repeatEachIndex}-05-${day}`;
  const title = `Seed packet notes ${crypto.randomUUID().slice(0, 4)}`;
  await page.goto(`${home}/journal/${date}`);
  const target = await createNote(page, title);
  const editor = journalEditor(page, date);
  await expect(editor).toBeEditable();
  await saveMention(page, target.documentId, date);
  // This tab asks for the name too. Let it finish before counting.
  await expect(editor.locator("a")).toHaveText(title);

  await watchChip(page);
  const previews = await holdPreviews(page);
  const connected = page.waitForResponse(requests.changes);
  await page.reload();
  await expect(editor.locator("a")).toHaveText(title);
  // The page connects last, so any request for a preview is out by now.
  await connected;
  expect(previews.asked()).toBe(0);
  const looks = await looksOfChip(page);
  expect(new Set(looks.map(({ text }) => text))).toEqual(new Set([title]));
  expect(new Set(looks.map(({ width }) => width)).size).toBe(1);
});

test("a link that was just pasted keeps its width while its name loads", async ({
  page,
}) => {
  const title = `Kitchen shelf build ${crypto.randomUUID().slice(0, 4)}`;
  await page.goto(`${home}/journal`);
  const target = await createNote(page, title);
  await createPageFromSidebar(page);
  const editor = pageEditor(page);
  await editor.click();
  await page.keyboard.insertText("See ");
  // The lookup of the link takes a moment.
  await page.route(requests.lookups, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 500));
    await route.continue();
  });
  await paste(editor, {
    "text/plain": new URL(target.url, page.url()).href,
  });
  const chip = editor.locator("a");
  await expect(chip).toBeVisible();
  const width = await chip.evaluate((chip) => chip.clientWidth);
  await expect(chip).toHaveText(title);
  expect(await chip.evaluate((chip) => chip.clientWidth)).toBe(width);
});

/** A page with a mention and a card for one note, and that note in another window. */
async function openBoth(page: Page, title: string) {
  await page.goto(`${home}/journal`);
  const target = await createNote(page, title);
  const editor = await openNote(page, [
    block("paragraph", [
      words("Buy soil for "),
      mention({ documentId: target.documentId }),
      words(" before the weekend."),
    ]),
    block("referenceCard", undefined, {
      props: pointsTo({ documentId: target.documentId }),
    }),
  ]);
  const sentence = editor.getByRole("paragraph").first();
  const chip = sentence.locator("a");
  const card = editor.getByRole("article");
  await expect(chip).toHaveText(title);
  await expect(card).toContainText("No description yet.");

  const other = await page.context().newPage();
  await other.goto(target.url);
  const heading = other.getByPlaceholder("New page");
  await expect(heading).toHaveValue(title);
  return { card, chip, heading, sentence };
}

/** Count what this window asks the server from now on. */
function countRequests(page: Page) {
  const seen = { previews: 0, saves: 0 };
  page.on("request", (request) => {
    if (requests.previews.test(request.url())) seen.previews++;
    if (requests.saves.test(request.url())) seen.saves++;
  });
  return seen;
}

/** Count the titles that this window saves from now on. */
function countRenames(page: Page) {
  let saved = 0;
  page.on("request", (request) => {
    if (request.url().includes("pages.updateTitle")) saved++;
  });
  return () => saved;
}

test("a rename in another window reaches the chip and the card while someone types beside them", {
  tag: "@computer",
}, async ({ page }) => {
  const id = crypto.randomUUID().slice(0, 4);
  const { card, chip, heading, sentence } = await openBoth(
    page,
    `Garden ${id}`,
  );
  // Stop in the middle of a word, in the middle of the sentence.
  await sentence.click({ position: { x: 1, y: 10 } });
  await settle(page);
  for (const _ of "Buy ") await page.keyboard.press("ArrowRight");
  const refreshed = refreshAfterSave(page);
  await page.keyboard.type("pot");
  await expect(sentence).toContainText("Buy potsoil for");
  await refreshed;

  const seen = countRequests(page);
  const renames = countRenames(heading.page());
  await heading.press("End");
  await heading.pressSequentially(" on the balcony", { delay: 150 });
  const renamed = `Garden ${id} on the balcony`;
  await expect(chip).toHaveText(renamed);
  await expect(card).toContainText(renamed);
  // One request for both of them each time a title was saved.
  expect(seen.previews).toBe(renames());
  expect(seen.saves).toBe(0);

  // The word goes on where it stopped.
  await page.keyboard.type("ting ");
  await expect(sentence).toHaveText(
    `Buy potting soil for ${renamed} before the weekend.`,
  );
});

test("a rename that happened while the connection was closed shows once it is back", async ({
  page,
}) => {
  const id = crypto.randomUUID().slice(0, 4);
  const { card, chip, heading } = await openBoth(page, `Shelf ${id}`);
  const seen = countRequests(page);
  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent("pagehide", { persisted: true }),
    ),
  );
  const saved = heading
    .page()
    .waitForResponse((response) => response.url().includes("updateTitle"));
  await heading.fill(`Bookcase ${id}`);
  await saved;
  await expect(chip).toHaveText(`Shelf ${id}`);
  expect(seen.previews).toBe(0);

  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent("pageshow", { persisted: true }),
    ),
  );
  await expect(chip).toHaveText(`Bookcase ${id}`);
  await expect(card).toContainText(`Bookcase ${id}`);
  expect(seen.previews).toBe(1);
});

test("a note that is picked with @ keeps its name, and nothing asks for it again", async ({
  page,
}) => {
  const title = `Balcony herbs ${crypto.randomUUID().slice(0, 4)}`;
  await page.goto(`${home}/journal`);
  await createNote(page, title);
  await watchChip(page);
  const editor = await openNote(page, [block("paragraph", "See ")]);
  await placeCaretAtEnd(lines(editor).first());
  await page.keyboard.type(`@${title}`);
  await expect(page.getByRole("option", { name: title })).toBeVisible();
  const seen = await slowReferences(page);
  const refreshed = refreshAfterSave(page);
  await page.keyboard.press("Enter");
  await expect(editor.locator("a")).toHaveText(title);
  await expect(saveStatus(page)).toContainText("Saved");
  await refreshed;
  await settle(page);
  expect(await chipNames(page)).toEqual([title]);
  expect(seen).toEqual({ lookups: 0, previews: 0 });
});

test("a pasted address is looked up once, and its name stays", async ({
  page,
}, info) => {
  const id = crypto.randomUUID().slice(0, 4);
  const day = info.project.name === "desktop-chromium" ? "11" : "21";
  const date = `${1960 + info.repeatEachIndex}-05-${day}`;
  await page.goto(`${home}/journal/${date}`);
  await expect(journalEditor(page, date)).toBeEditable();
  const written = block("paragraph", "Water the basil");
  await saveBlocks(page, await documentOf(page, date), [written]);
  const note = await createNote(page, `Seedlings ${id}`);
  await saveBlocks(page, note.documentId, [block("paragraph", "Peas first")]);
  const noteBlock = block("paragraph", "Repot in May");
  const blocks = await createNote(page, `Repotting ${id}`);
  await saveBlocks(page, blocks.documentId, [noteBlock]);

  await watchChip(page);
  for (const [address, name] of [
    [note.url, `Seedlings ${id}`],
    [`${blocks.url}#block=${noteBlock.id}`, `Repotting ${id}`],
    [`${home}/journal/${date}`, /1960|1961|1962/],
  ] as const)
    await test.step(`${address}`, async () => {
      const editor = await openNote(page, [block("paragraph", "See ")]);
      await placeCaretAtEnd(lines(editor).first());
      const seen = await slowReferences(page);
      const refreshed = refreshAfterSave(page);
      await paste(editor, { "text/plain": new URL(address, page.url()).href });
      await expect(editor.locator("a")).toHaveText(name);
      await expect(saveStatus(page)).toContainText("Saved");
      await refreshed;
      await settle(page);
      // First the host, as a shimmer. Then the name, for good.
      expect(await chipNames(page)).toHaveLength(2);
      expect(seen).toEqual({ lookups: 1, previews: 0 });
    });
});

test("an address on an empty line is looked up once for its card", async ({
  page,
}) => {
  const title = `Seed order ${crypto.randomUUID().slice(0, 4)}`;
  await page.goto(`${home}/journal`);
  const note = await createNote(page, title);
  await saveBlocks(page, note.documentId, [block("paragraph", "Peas first")]);
  const editor = await openNote(page, []);
  await placeCaret(lines(editor).first(), 0);
  const seen = await slowReferences(page);
  const refreshed = refreshAfterSave(page);
  await paste(editor, { "text/plain": new URL(note.url, page.url()).href });
  const card = editor.getByRole("article", { name: `${title} reference card` });
  await expect(card).toContainText("Peas first");
  await expect(saveStatus(page)).toContainText("Saved");
  await refreshed;
  await settle(page);
  expect(seen).toEqual({ lookups: 1, previews: 0 });
});

test("a card and an embedded note are as tall while they load as afterwards", async ({
  page,
}) => {
  const title = `Seed order ${crypto.randomUUID().slice(0, 4)}`;
  await page.goto(`${home}/journal`);
  const { documentId } = await createNote(page, title);
  const seeds = "Peas and beans first, then the pumpkins in the big pots. ";
  await saveBlocks(page, documentId, [block("paragraph", seeds.repeat(4))]);
  const editor = await openNote(page, [block("paragraph", "Before")]);
  const previews = await holdPreviews(page);
  // Somebody else adds them, so this page doesn't know the note yet.
  const props = pointsTo({ documentId });
  await saveBlocks(page, await documentOf(page), [
    block("paragraph", "Before"),
    block("referenceCard", undefined, { props }),
    block("paragraph", "Between"),
    block("contentEmbed", undefined, { props }),
    block("paragraph", "After"),
  ]);
  const card = editor.getByRole("article");
  const embed = editor.getByRole("button", { expanded: false });
  // The height of the card, and where the lines are. That tells how tall the
  // embed between them is, too.
  const layout = async () => [
    (await card.boundingBox())?.height ?? 0,
    ...(await lines(editor).evaluateAll((all) =>
      all.map((line) => line.getBoundingClientRect().top),
    )),
  ];
  await expect(lines(editor)).toHaveText(["Before", "Between", "After"]);
  await expect(card).toHaveAccessibleName("Referenced note reference card");
  await expect(embed.getByText("Referenced note")).toBeVisible();
  const loading = await layout();
  previews.release();
  await expect(card).toContainText("Peas and beans first");
  await expect(embed.getByText(title)).toBeVisible();
  const loaded = await layout();
  // Chromium rounds to parts of a pixel, which nobody sees.
  expect(loaded).toHaveLength(loading.length);
  for (const [index, at] of loaded.entries())
    expect(Math.abs(at - (loading[index] ?? 0))).toBeLessThan(0.5);
});

test("writing asks again only for what it can have changed", async ({
  page,
}) => {
  const title = `Tool shed ${crypto.randomUUID().slice(0, 4)}`;
  await page.goto(`${home}/journal`);
  const other = await createNote(page, title);
  const { documentId, url } = await createNote(page, `${title} plan`);
  await saveBlocks(page, documentId, [
    block("paragraph", "Measure the wall"),
    block("referenceCard", undefined, {
      props: pointsTo({ documentId: other.documentId }),
    }),
    block("referenceCard", undefined, { props: pointsTo({ documentId }) }),
  ]);
  await page.goto(url);
  const editor = pageEditor(page);
  const cards = editor.getByRole("article");
  await expect(cards.first()).toContainText("No description yet.");
  await expect(cards.last()).toContainText("Measure the wall");
  await settle(page);

  const asked: string[] = [];
  page.on("request", (request) => {
    if (requests.previews.test(request.url()))
      asked.push(decodeURIComponent(request.url()));
  });
  await placeCaretAtEnd(lines(editor).first());
  await page.keyboard.type(" twice");
  // The card of this note shows its new words.
  await expect(cards.last()).toContainText("Measure the wall twice");
  expect(asked.join()).toContain(documentId);
  expect(asked.join()).not.toContain(other.documentId);
});
