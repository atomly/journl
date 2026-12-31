import type { DocumentBlock } from "@acme/document";
import type { Page } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import {
  block,
  createNote,
  saveBlocks,
  savedBlocks,
  writeToDocument,
} from "~/testing/browser/document-writer";
import {
  documentApi,
  expect,
  journalEditor,
  requests,
  test,
} from "~/testing/browser/fixtures";
import unsentEdits from "~/testing/browser/unsent-edits.json" with {
  type: "json",
};
import {
  lines,
  pageEditor,
  pageText,
  placeCaretAtEnd,
  saveStatus,
} from "~/testing/browser/writing";

/**
 * What people keep when Journl's server changes under them: the edits on their
 * device, and a tab that is older than the server.
 */

const DATABASE = "better-editor-unsent-edits";
type Kept = (typeof unsentEdits.rows)[number];

/** The edits on this device. None if the app never kept one here. */
function keptEdits(page: Page) {
  return page.evaluate(async (name) => {
    const databases = await indexedDB.databases();
    if (!databases.some((database) => database.name === name)) return 0;
    return new Promise<number>((resolve, reject) => {
      const opening = indexedDB.open(name);
      opening.onerror = () => reject(opening.error);
      opening.onsuccess = () => {
        const database = opening.result;
        const counting = database
          .transaction("edits")
          .objectStore("edits")
          .count();
        counting.onerror = () => reject(counting.error);
        counting.onsuccess = () => {
          database.close();
          resolve(counting.result);
        };
      };
    });
  }, DATABASE);
}

/** Leave these edits on the device, in the database that version 1 made. */
async function leaveOnDevice(page: Page, rows: Kept[]) {
  // An answer of the same site without the app, which would open it first.
  await page.goto("/api/auth/get-session");
  await page.evaluate(
    ({ name, rows }) =>
      new Promise<void>((resolve, reject) => {
        const opening = indexedDB.open(name, 1);
        opening.onerror = () => reject(opening.error);
        opening.onupgradeneeded = () =>
          opening.result
            .createObjectStore("edits", { keyPath: ["account", "id"] })
            .createIndex("account", "account");
        opening.onsuccess = () => {
          const database = opening.result;
          const adding = database.transaction("edits", "readwrite");
          for (const row of rows) adding.objectStore("edits").put(row);
          adding.onerror = () => reject(adding.error);
          adding.oncomplete = () => {
            database.close();
            resolve();
          };
        };
      }),
    { name: DATABASE, rows },
  );
}

/** The text of each block, and of each cell in a table. */
function textsOf(blocks: readonly DocumentBlock[]): string[] {
  const read = (value: unknown): string => {
    if (typeof value === "string") return value;
    if (Array.isArray(value)) return value.map(read).join("");
    if (typeof value !== "object" || value === null) return "";
    if ("text" in value) return read(value.text);
    return "content" in value ? read(value.content) : "";
  };
  return blocks.flatMap((block) => [
    ...(block.type === "table"
      ? (block.content?.rows ?? []).flatMap(({ cells }) => cells.map(read))
      : [read(block)]),
    ...textsOf(block.children ?? []),
  ]);
}

test.describe("on a device with unsent edits", () => {
  test.use({ otherOwner: true });

  // The rows are as c7001a0d wrote them, for the notes that `server.ts` adds.
  // Three tabs wrote in one note each, while every save failed:
  //
  // 2019-05-01: " and gas" after "Stove", then a new line "Map".
  // 2019-05-08: " Lee" and ", Italy" in two cells of a table.
  // 2019-05-15: " Bring coffee." and " And cups." after "Leave at eight.".
  //             Then someone else moved that line below the other one.
  //
  // Never record them again to make this pass. They are what people have.
  test("edits that the version before this one kept on the device are saved", async ({
    page,
  }) => {
    await leaveOnDevice(page, unsentEdits.rows);
    expect(await keptEdits(page)).toBe(3);

    // One of the notes is open. The others are saved without being opened.
    await page.goto(
      `/w/${browserFixture.workspaces.otherOwner}/journal/2019-05-08`,
    );
    await expect(
      journalEditor(page, "2019-05-08").locator("td, th"),
    ).toHaveText(["Name", "City", "Ann Lee", "Rome, Italy"]);
    await expect.poll(() => keptEdits(page)).toBe(0);
    await expect(page.getByRole("alertdialog")).toBeHidden();

    expect(textsOf(await savedBlocks(page, "2019-05-01"))).toEqual([
      "Pack the tent.",
      "Stove and gas",
      "Map",
    ]);
    expect(textsOf(await savedBlocks(page, "2019-05-08"))).toEqual([
      "Name",
      "City",
      "Ann Lee",
      "Rome, Italy",
      "",
    ]);
    expect(textsOf(await savedBlocks(page, "2019-05-15"))).toEqual([
      "Lunch at the lake.",
      "Leave at eight. Bring coffee. And cups.",
    ]);
  });
});

/** Ask the server for something that it doesn't know. It answers for itself. */
async function forget(page: Page, api: string, requested: RegExp) {
  let asked = 0;
  await page.route(requested, (route) => {
    asked++;
    const url = route.request().url().replace(api, `${api}-of-old`);
    return route.continue({ url });
  });
  return () => asked;
}

test("a tab asks for a reload when the server no longer knows how it saves, and the reload saves the edits", {
  tag: "@computer",
}, async ({ page }) => {
  const { url } = await createNote(page, "Open during an update");
  await page.goto(url);
  await expect(pageEditor(page)).toBeEditable();
  await pageEditor(page).click();
  await page.keyboard.insertText("Saved first.");
  await expect(saveStatus(page)).toContainText("Saved");

  const asked = await forget(page, documentApi.save, requests.saves);
  await page.keyboard.insertText(" Typed after the update.");
  await expect(saveStatus(page)).toContainText("Reload to update the editor.");
  // It stops, keeps the edits, and never offers to discard them.
  expect(asked()).toBe(1);
  await expect(pageText(page)).toHaveAttribute("contenteditable", "false");
  await expect(pageText(page)).toHaveText(
    "Saved first. Typed after the update.",
  );
  await expect(page.getByRole("alertdialog")).toBeHidden();
  await expect(page.getByRole("button", { name: /discard/i })).toBeHidden();
  expect(await keptEdits(page)).toBe(1);

  await page.unroute(requests.saves);
  const reload = page.getByRole("button", { exact: true, name: "Reload" });
  await reload.click();
  await expect(
    page.getByText("This tab is running an older version of Journl."),
  ).toBeVisible();
  await reload.last().click();
  await expect(pageEditor(page)).toBeEditable();
  await expect(pageEditor(page)).toHaveText(
    "Saved first. Typed after the update.",
  );
  await expect.poll(() => keptEdits(page)).toBe(0);
  expect(textsOf(await savedBlocks(page))).toEqual([
    "Saved first. Typed after the update.",
  ]);
});

test("a tab shows an old note without a warning when the server no longer tells it about changes", async ({
  page,
}) => {
  const { documentId, url } = await createNote(page, "Read during an update");
  await saveBlocks(page, documentId, [
    block("paragraph", "Mine"),
    block("paragraph", "Theirs"),
  ]);
  const writeBelow = (content: string) =>
    writeToDocument(page.request, documentId, (blocks) => [
      {
        data: { content, type: "paragraph" },
        id: blocks[1]?.id ?? "",
        type: "update",
      },
    ]);
  await page.goto(url);
  const editor = pageEditor(page);
  await expect(editor).toBeEditable();
  await writeBelow("Theirs, live");
  await expect(lines(editor)).toHaveText(["Mine", "Theirs, live"]);

  const asked = await forget(page, documentApi.changes, requests.changes);
  // The connection ends with the update. The tab reads once what it missed.
  const read = page.waitForResponse(requests.reads);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await read;
  await writeBelow("Theirs, after the update");
  // It keeps asking, but nothing else happens.
  const before = asked();
  await expect.poll(asked, { timeout: 20_000 }).toBeGreaterThan(before + 2);
  await expect(lines(editor)).toHaveText(["Mine", "Theirs, live"]);
  await expect(editor).toBeEditable();
  await expect(saveStatus(page)).toContainText("Saved");
  await expect(page.getByRole("alertdialog")).toBeHidden();
  for (const name of ["Offline", "Reload", "Editing paused"])
    await expect(page.getByRole("button", { exact: true, name })).toBeHidden();

  // The next save brings it, and nothing is lost.
  await placeCaretAtEnd(lines(editor).first());
  await page.keyboard.insertText(", and more");
  await expect(lines(editor)).toHaveText([
    "Mine, and more",
    "Theirs, after the update",
  ]);
  expect(textsOf(await savedBlocks(page))).toEqual([
    "Mine, and more",
    "Theirs, after the update",
  ]);
});
