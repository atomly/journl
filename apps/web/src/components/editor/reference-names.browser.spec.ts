import type { Locator, Page } from "@playwright/test";
import type { Editor } from "@tiptap/core";
import { browserFixture } from "~/testing/browser/data";
import {
  createPageFromSidebar,
  expect,
  journalEditor,
  test,
} from "~/testing/browser/fixtures";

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
    headers: { "x-workspace-id": browserFixture.owner },
  });
  expect(response.ok(), await response.text()).toBe(true);
  const { page: created } = (await response.json()).result.data.json;
  return {
    documentId: String(created.document_id),
    url: `/w/${browserFixture.owner}/pages/${created.id}`,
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
  await page.goto("/journal");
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
  await page.goto(`/journal/${date}`);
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
  await page.goto("/journal");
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
