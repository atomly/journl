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
  expect,
  journalEditor,
  requests,
  test,
} from "~/testing/browser/fixtures";
import unsentEdits from "~/testing/browser/unsent-edits.json" with {
  type: "json",
};
import unsentTitles from "~/testing/browser/unsent-titles.json" with {
  type: "json",
};
import {
  lines,
  pageEditor,
  pageText,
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

// The rows are as a71a381b wrote them, on pages with the names in `page`:
//
// 1. Typed without a connection.
// 2. "Trip to Lisbon" was saved, but its answer got lost. Then "Our" was added.
// 3. Renamed in a list, where the answer got lost and someone else added "in
//    May". The person has to decide.
//
// Only the page that a row belongs to is another one here.
test("titles that the version before this one kept on the device are saved", async ({
  page,
}) => {
  const rows: (typeof unsentTitles)[number]["row"][] = [];
  for (const { page: name, row } of unsentTitles) {
    const { documentId, url } = await createNote(page, name);
    rows.push({ ...row, address: url, documentId });
  }
  // An answer of the same site without the app, which would send them first.
  await page.goto("/api/auth/get-session");
  await page.evaluate((rows) => {
    for (const row of rows)
      localStorage.setItem(
        `better-editor-title:${row.id}`,
        JSON.stringify(row),
      );
  }, rows);

  await page.goto(`/w/${browserFixture.workspaces.owner}/pages`);
  const names = page.getByRole("table", { name: "Pages" });
  for (const name of ["Packing for Lisbon", "Our trip to Lisbon"])
    await expect(names.getByRole("link", { name })).toBeVisible();
  await expect(
    names.getByRole("alert").getByText("Title not saved."),
  ).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.keys(localStorage).filter((key) =>
          key.startsWith("better-editor-title:"),
        ),
      ),
    )
    .toEqual([`better-editor-title:${rows[2]?.id}`]);
});

/** From now on, the server gets these requests from an older editor. */
async function becomeOld(page: Page, requested: RegExp) {
  let asked = 0;
  await page.route(requested, (route) => {
    asked++;
    const body = route.request().postDataJSON();
    return route.continue({ postData: { ...body, version: "older" } });
  });
  return () => asked;
}

/** Reload with the button in the header, as the tab asks for. */
async function reload(page: Page) {
  const button = page.getByRole("button", { exact: true, name: "Reload" });
  await button.click();
  await expect(
    page.getByText("This tab is running an older version of Journl."),
  ).toBeVisible();
  await button.last().click();
}

test("an old tab asks for a reload when it saves, and the reload saves the edits", async ({
  page,
}) => {
  const { url } = await createNote(page, "Open during an update");
  await page.goto(url);
  await expect(pageEditor(page)).toBeEditable();
  await pageEditor(page).click();
  await page.keyboard.insertText("Saved first.");
  await expect(saveStatus(page)).toContainText("Saved");

  const asked = await becomeOld(page, requests.saves);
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
  await reload(page);
  await expect(pageEditor(page)).toBeEditable();
  await expect(pageEditor(page)).toHaveText(
    "Saved first. Typed after the update.",
  );
  await expect.poll(() => keptEdits(page)).toBe(0);
  expect(textsOf(await savedBlocks(page))).toEqual([
    "Saved first. Typed after the update.",
  ]);
});

test("an old tab that only reads asks for a reload when its connection ends", async ({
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

  await becomeOld(page, requests.reads);
  // The server that held the connection stops, and the next one is newer.
  await page.route(requests.changes, (route) => route.abort());
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(saveStatus(page)).toContainText("Reload to update the editor.");
  await writeBelow("Theirs, after the update");
  await expect(page.getByText("Theirs, live")).toBeVisible();

  await page.unrouteAll();
  await reload(page);
  await expect(lines(editor)).toHaveText(["Mine", "Theirs, after the update"]);
});
