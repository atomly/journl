import type { Locator, Page } from "@playwright/test";
import type { Editor } from "@tiptap/core";
import { browserFixture } from "~/testing/browser/data";
import {
  createPageFromSidebar,
  expect,
  expectSaved,
  journalEditor,
  test,
} from "~/testing/browser/fixtures";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

const PREVIEWS = "**/api/trpc/*references.getPreviews*";
const CHIP = ".content-reference";

type Look = { text: string; width: number };
declare global {
  interface Window {
    /** Each look that the first chip had, in order. */
    chipLooks: Look[];
  }
}

/** Another page to refer to. */
async function addPage(page: Page, title: string) {
  const response = await page.request.post("/api/trpc/tree.createPage", {
    data: { json: { destination: { parent_node_id: null }, title } },
    headers: { "x-workspace-id": browserFixture.workspaces.owner },
  });
  expect(response.ok(), await response.text()).toBe(true);
  const { page: created } = (await response.json()).result.data.json;
  return {
    documentId: String(created.document_id),
    url: `${home}/pages/${created.id}`,
  };
}

/** Put a chip in the middle of a sentence. */
async function insertChip(editor: Locator, documentId: string) {
  await editor.evaluate((root, documentId) => {
    const { editor } = root as HTMLElement & { editor: Editor };
    editor.commands.insertContent([
      { text: "Buy soil for ", type: "text" },
      {
        attrs: {
          props: {
            blockId: "",
            documentId,
            label: "",
            resolutionToken: "",
            targetKind: "document",
            url: "",
            version: 1,
          },
        },
        type: "contentReference",
      },
      { text: " before the weekend.", type: "text" },
    ]);
  }, documentId);
  await expect(editor.page().locator("[data-save-status]")).toContainText(
    "Saved",
  );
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

test("a page shows the names of the notes it refers to from its first frame", async ({
  page,
}) => {
  const title = `Small balcony garden ${crypto.randomUUID().slice(0, 4)}`;
  await page.goto(`${home}/journal`);
  const target = await addPage(page, title);
  await createPageFromSidebar(page);
  const editor = page.locator(".better-editor-tiptap");
  await insertChip(editor, target.documentId);

  await watchChip(page);
  const previews = await holdPreviews(page);
  await page.reload();
  const chip = editor.locator(CHIP);
  await expect(chip).toHaveText(title);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1000);
  expect(previews.asked()).toBe(0);
  const looks = await page.evaluate(() => window.chipLooks);
  expect(new Set(looks.map(({ text }) => text))).toEqual(new Set([title]));
  expect(new Set(looks.map(({ width }) => width)).size).toBe(1);

  // What the chip does not show loads once someone asks for it.
  await chip.click();
  const card = page.locator(".content-reference-preview");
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
  const target = await addPage(page, title);
  const editor = journalEditor(page, date);
  await expect(editor).toBeEditable();
  await insertChip(editor, target.documentId);

  await watchChip(page);
  const previews = await holdPreviews(page);
  await page.reload();
  await expect(editor.locator(CHIP)).toHaveText(title);
  await page.waitForTimeout(1000);
  expect(previews.asked()).toBe(0);
  const looks = await page.evaluate(() => window.chipLooks);
  expect(new Set(looks.map(({ text }) => text))).toEqual(new Set([title]));
  expect(new Set(looks.map(({ width }) => width)).size).toBe(1);
});

test("a link that was just pasted keeps its width while its name loads", async ({
  page,
}) => {
  const title = `Kitchen shelf build ${crypto.randomUUID().slice(0, 4)}`;
  await page.goto(`${home}/journal`);
  const target = await addPage(page, title);
  await createPageFromSidebar(page);
  const editor = page.locator(".better-editor-tiptap");
  await editor.click();
  await page.keyboard.insertText("See ");
  // The lookup of the link takes a moment.
  await page.route("**/api/trpc/*references.resolveUrls*", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 500));
    await route.continue();
  });
  await editor.evaluate((root, url) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", new URL(url, location.origin).href);
    root.dispatchEvent(
      new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        clipboardData,
      }),
    );
  }, target.url);
  const chip = editor.locator(CHIP);
  await expect(chip).toBeVisible();
  const width = await chip.evaluate((chip) => chip.clientWidth);
  await expect(chip).toHaveText(title);
  expect(await chip.evaluate((chip) => chip.clientWidth)).toBe(width);
});

/** Add a card for the same note below the text. */
async function appendCard(editor: Locator, documentId: string) {
  await editor.evaluate((root, documentId) => {
    const { editor } = root as HTMLElement & { editor: Editor };
    editor.commands.insertContentAt(editor.state.doc.content.size, {
      attrs: {
        props: {
          blockId: "",
          documentId,
          label: "",
          resolutionToken: "",
          targetKind: "document",
          url: "",
          version: 1,
        },
      },
      type: "referenceCard",
    });
  }, documentId);
  await expectSaved(editor.page());
}

/** A page with a chip and a card for one note, and that note in another window. */
async function openBoth(page: Page, title: string) {
  await page.goto(`${home}/journal`);
  const target = await addPage(page, title);
  await createPageFromSidebar(page);
  const editor = page.locator(".better-editor-tiptap");
  await insertChip(editor, target.documentId);
  await appendCard(editor, target.documentId);
  await page.reload();
  const chip = editor.locator(CHIP);
  const card = editor.locator(".content-reference-card");
  await expect(chip).toHaveText(title);
  await expect(card).toContainText("No description yet.");

  const other = await page.context().newPage();
  await other.goto(target.url);
  const heading = other.getByPlaceholder("New page");
  await expect(heading).toHaveValue(title);
  return { card, chip, editor, heading };
}

/** Count what this window asks the server from now on. */
function countRequests(page: Page) {
  const seen = { previews: 0, saves: 0 };
  page.on("request", (request) => {
    if (request.url().includes("references.getPreviews")) seen.previews++;
    if (request.url().includes("document.commit")) seen.saves++;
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

test("a rename in another window reaches the chip and the card while someone types beside them", async ({
  page,
}) => {
  const id = crypto.randomUUID().slice(0, 4);
  const { card, chip, editor, heading } = await openBoth(page, `Garden ${id}`);
  // Stop in the middle of a word, in the middle of the sentence.
  await editor.focus();
  await editor.evaluate((root) => {
    const { editor } = root as HTMLElement & { editor: Editor };
    editor.state.doc.descendants((node, at) => {
      if (node.text?.startsWith("Buy "))
        editor.commands.setTextSelection(at + "Buy ".length);
    });
  });
  // The previews are asked for again a second after a save of this window.
  const refreshed = page.waitForResponse(/references\.getPreviews/);
  await page.keyboard.type("pot");
  await expect(editor).toContainText("Buy potsoil for");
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
  await expect(editor.locator("p").first()).toHaveText(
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
