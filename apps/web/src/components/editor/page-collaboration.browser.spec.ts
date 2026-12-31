import { randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import { savedIds, writeToDocument } from "~/testing/browser/document-writer";
import { documentApi, requests } from "~/testing/browser/fixtures";
import {
  blockAction,
  blockHandle,
  expectHandleBeside,
  pageText,
  saveStatus,
  selectedText,
} from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

// tRPC can batch reads of several documents.
const readRoute = /\/api\/trpc\/(?:[^?]+,)?document\.read(?:,|\?|$)/;
const eventsRoute = requests.changes;

async function expectSaved(page: Page) {
  await expect(saveStatus(page)).toContainText("Saved");
}

async function signIn(
  page: Page,
  origin: string,
  email: string = browserFixture.email,
) {
  const response = await page.request.post("/api/auth/sign-in/email", {
    data: { email, password: browserFixture.password },
    headers: { Origin: origin },
  });
  expect(response.ok(), await response.text()).toBe(true);
}

async function createPage(
  page: Page,
  title: string,
): Promise<{ id: string; documentId: string }> {
  const response = await page.request.post("/api/trpc/tree.createPage", {
    data: { json: { destination: { parent_node_id: null }, title } },
    headers: { "x-workspace-id": browserFixture.workspaces.owner },
  });
  expect(response.ok(), await response.text()).toBe(true);
  const { id, document_id } = (await response.json()).result.data.json.page;
  return { documentId: document_id, id };
}

test(
  "a second tab catches up in place and follows later edits and renames",
  { tag: "@computer" },
  async ({ page, context }, info) => {
    const origin = new URL(info.project.use.baseURL ?? "http://127.0.0.1:3100")
      .origin;
    await signIn(page, origin);
    const { id } = await createPage(page, "Collaborative editor acceptance");
    await page.goto(`${home}/pages/${id}`);
    const first = page.getByRole("textbox", { name: "Document editor" });
    await expect(first).toBeEditable();
    await first.focus();
    await page.keyboard.insertText("Original paragraph");
    await expectSaved(page);

    const tab = await context.newPage();
    await tab.goto(`${home}/pages/${id}`);
    const second = tab.getByRole("textbox", { name: "Document editor" });
    await expect(second).toBeEditable();
    await expect(second).toHaveText("Original paragraph");

    // Isolate one tab's transport rather than dropping the shared browser context offline.
    await tab.route(eventsRoute, (route) => route.abort());
    await tab.route(readRoute, (route) => route.abort());
    const dropped = tab.waitForEvent("requestfailed");
    await tab.evaluate(() => window.dispatchEvent(new Event("online")));
    await dropped;
    await expect(second).toBeEditable();

    // WebKit's End key depends on the platform.
    async function focusEnd() {
      await first.focus();
      await first
        .locator("p")
        .last()
        .evaluate((paragraph) => {
          window
            .getSelection()
            ?.collapse(paragraph, paragraph.childNodes.length);
        });
    }
    await focusEnd();
    await page.keyboard.insertText(" from the other tab");
    await expect(first).toContainText("from the other tab");
    await expectSaved(page);

    let navigations = 0;
    tab.on("framenavigated", (frame) => {
      if (frame === tab.mainFrame()) navigations++;
    });
    await expect(second).toHaveText("Original paragraph");
    await tab.unroute(eventsRoute);
    await tab.unroute(readRoute);
    await tab.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(second).toBeEditable();
    await expect(second).toContainText("from the other tab");
    expect(navigations).toBe(0);

    await page.getByPlaceholder("New page").fill("Renamed in the first tab");
    await expect(tab.getByPlaceholder("New page")).toHaveValue(
      "Renamed in the first tab",
    );
    await expectSaved(page);
    await focusEnd();
    const commitRoute = requests.saves;
    // Keep the receipt in transit while the user types into the new block.
    let release!: () => void;
    const waiting = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(
      commitRoute,
      async (route) => {
        const response = await route.fetch();
        await waiting;
        await route.fulfill({ response });
      },
      { times: 1 },
    );
    try {
      const paragraphs = await second.locator("p").count();
      await page.keyboard.press("Enter");
      await expect(second.locator("p")).toHaveCount(paragraphs + 1);
      await page.keyboard.insertText("Typed before acknowledgment");
    } finally {
      release();
    }
    await expect(second).toContainText("Typed before acknowledgment");
    await expectSaved(page);
    await focusEnd();
    await page.keyboard.press("Enter");
    await expect(first.locator("p").last()).toHaveText("");
    await page.keyboard.press("/");
    await expect(
      page.getByRole("listbox", { name: "Block commands" }),
    ).toBeVisible();
    await page.keyboard.insertText("heading 2");
    await expect(first.locator("p").last()).toHaveText("/heading 2");
    await expect(
      page.getByRole("option", { exact: true, name: "Heading 2" }),
    ).toBeVisible();
    await page.keyboard.press("Enter");
    await page.keyboard.insertText("Shared heading");
    await expect(second.getByRole("heading", { level: 2 })).toHaveText(
      "Shared heading",
    );

    await tab.reload();
    await expect(second).toContainText("from the other tab");
    await expect(second.getByRole("heading", { level: 2 })).toHaveText(
      "Shared heading",
    );
    await tab.close();
  },
);

test(
  "two browsers converge after concurrent text and paragraph inserts",
  { tag: "@computer" },
  async ({ browser, page }, info) => {
    const other = await browser.newContext({
      baseURL: info.project.use.baseURL,
    });
    const guest = await other.newPage();
    try {
      const origin = new URL(
        info.project.use.baseURL ?? "http://127.0.0.1:3100",
      ).origin;
      await Promise.all([
        signIn(page, origin),
        signIn(guest, origin, browserFixture.otherEmail),
      ]);
      const { id, documentId } = await createPage(page, "Two editors");
      const path = `${home}/pages/${id}`;
      await page.goto(path);
      const owner = page.getByRole("textbox", { name: "Document editor" });
      await expect(owner).toBeEditable();
      // Pages are private. Another account can neither see nor follow them.
      const hidden = await guest.request.get("/api/trpc/pages.getById", {
        headers: { "x-workspace-id": browserFixture.workspaces.otherOwner },
        params: { input: JSON.stringify({ json: { id } }) },
      });
      expect((await hidden.json()).result.data.json).toBeNull();
      const events = await guest.request.get(
        `${documentApi.changes}?document=${documentId}`,
      );
      expect(events.status()).toBe(404);
      await signIn(guest, origin);
      await guest.goto(path);

      const tabs = [page, guest] as const;
      const editors = [
        owner,
        guest.getByRole("textbox", { name: "Document editor" }),
      ] as const;
      await expect(editors[1]).toBeEditable();
      const commitRoute = requests.saves;
      // Both browsers must see the other writer before either keyboard goes idle.
      await Promise.all(editors.map((editor) => editor.focus()));
      let typing = true;
      const typed: [number, number] = [0, 0];
      const writers = ([0, 1] as const).map(async (i) => {
        const tab = tabs[i];
        while (typing) {
          await tab.keyboard.insertText(i === 0 ? "A" : "B");
          typed[i]++;
          await new Promise((resolve) => setTimeout(resolve, 25));
        }
      });
      try {
        await Promise.all([
          expect(editors[0]).toContainText("B"),
          expect(editors[1]).toContainText("A"),
        ]);
      } finally {
        typing = false;
        await Promise.all(writers);
      }
      for (const editor of editors) {
        await expect
          .poll(async () => [...(await editor.innerText())].sort().join(""))
          .toBe("A".repeat(typed[0]) + "B".repeat(typed[1]));
      }
      for (const kind of ["text", "paragraph"] as const) {
        for (let round = 0; round < 4; round++) {
          let release!: () => void;
          // A streamed update can reach both editors before its HTTP receipt.
          // Only hold the first request from each writer in this round.
          await Promise.all(tabs.map(expectSaved));
          let arrivals = 0;
          const ready = new Promise<void>((resolve) => {
            release = resolve;
          });
          for (const tab of tabs) {
            await tab.route(
              commitRoute,
              async (route) => {
                arrivals++;
                if (arrivals === tabs.length) release();
                await ready;
                await route.continue();
              },
              { times: 1 },
            );
          }
          try {
            await Promise.all(
              editors.map(async (editor, index) => {
                const tab = index === 0 ? page : guest;
                const paragraph = editor.locator("p").last();
                await paragraph.click();
                await paragraph.evaluate((element) => {
                  window
                    .getSelection()
                    ?.collapse(element, element.childNodes.length);
                });
                if (kind === "paragraph") await tab.keyboard.press("Enter");
                await tab.keyboard.insertText(` [${kind}-${round}-${index}]`);
              }),
            );
            for (const editor of editors) {
              for (const index of [0, 1])
                await expect(editor).toContainText(
                  `[${kind}-${round}-${index}]`,
                );
            }
            await expect
              .poll(
                async () =>
                  (await editors[0].innerText()) ===
                  (await editors[1].innerText()),
              )
              .toBe(true);
          } finally {
            release();
            for (const tab of tabs) await tab.unroute(commitRoute);
          }
        }
      }
      await Promise.all(tabs.map(expectSaved));
      const last = editors[0].locator("p");
      const [previousText, movedText] = (await last.allInnerTexts()).slice(-2);
      const [previousId, movedId] = (await savedIds(page)).slice(-2);
      if (!movedText || !previousText) throw new Error("Missing last lines");
      let moveStarted = false;
      let releaseMove!: () => void;
      const moveReleased = new Promise<void>((resolve) => {
        releaseMove = resolve;
      });
      await page.route(commitRoute, async (route) => {
        moveStarted = true;
        await moveReleased;
        await route.continue();
      });
      try {
        await last.last().hover();
        await expectHandleBeside(last.last());
        await blockHandle(page).click();
        await blockAction(page, "Move block up").click();
        await expect.poll(() => moveStarted).toBe(true);
        const target = editors[1].getByText(movedText, { exact: true });
        await target.click();
        await target.evaluate((paragraph) => {
          getSelection()?.collapse(paragraph, paragraph.childNodes.length);
        });
        const savedText = guest.waitForResponse((response) =>
          requests.saves.test(response.url()),
        );
        await guest.keyboard.insertText(" [typed while moving]");
        expect((await savedText).ok()).toBe(true);
      } finally {
        releaseMove();
        await page.unrouteAll({ behavior: "wait" });
      }
      for (const editor of editors) {
        await expect(editor.locator("p").nth(-2)).toHaveText(
          `${movedText} [typed while moving]`,
        );
        await expect(editor.locator("p").last()).toHaveText(previousText);
      }
      await Promise.all(tabs.map(expectSaved));
      // The block that moved is still the one that links to it point at.
      await expect
        .poll(async () => (await savedIds(page)).slice(-2))
        .toEqual([movedId, previousId]);
      const body = await editors[0].innerText();
      await Promise.all(tabs.map((tab) => tab.reload()));
      await expect(editors[0]).toHaveText(body);
      await expect(editors[1]).toHaveText(body);
    } finally {
      await other.close();
    }
  },
);

test(
  "lost acknowledgments, offline edits, and overlapping rewrites preserve writing",
  { tag: "@computer" },
  async ({ browser, page }, info) => {
    const guestContext = await browser.newContext({
      baseURL: info.project.use.baseURL,
    });
    try {
      const guest = await guestContext.newPage();
      const origin = new URL(
        info.project.use.baseURL ?? "http://127.0.0.1:3100",
      ).origin;
      await Promise.all([signIn(page, origin), signIn(guest, origin)]);
      const { id, documentId } = await createPage(
        page,
        "Collaboration recovery",
      );
      const path = `${home}/pages/${id}`;

      await page.goto(path);
      await expect(
        page.getByRole("textbox", { name: "Document editor" }),
      ).toBeEditable();
      await guest.goto(path);

      const ownerBody = page
        .getByRole("textbox", { name: "Document editor" })
        .or(page.getByRole("document", { name: "Document content" }));
      const guestBody = guest.getByRole("textbox", { name: "Document editor" });
      const offline = page.getByRole("status").filter({ hasText: /^Offline/ });
      await expect(ownerBody).toHaveAttribute("contenteditable", "true");
      await expect(guestBody).toBeEditable();
      const commitIds: string[] = [];
      let disconnected = false;
      await page.route(requests.saves, async (route) => {
        if (disconnected) {
          await route.abort();
          return;
        }
        const request = route.request().postDataJSON();
        commitIds.push(request["0"].json.id);
        if (commitIds.length === 1) {
          const accepted = await route.fetch();
          expect(accepted.ok(), await accepted.text()).toBe(true);
          await route.abort();
        } else {
          await route.continue();
        }
      });
      await page.route(readRoute, (route) =>
        disconnected ? route.abort() : route.continue(),
      );

      await ownerBody.focus();
      await page.keyboard.insertText("Saved once");
      await expect.poll(() => commitIds.length).toBeGreaterThanOrEqual(2);
      expect(commitIds[0]).toBeTruthy();
      expect(commitIds[1]).toBe(commitIds[0]);
      await expectSaved(page);
      await page.reload();
      await expect(ownerBody).toHaveText("Saved once");
      await expect(guestBody).toHaveText("Saved once");
      await expect(ownerBody).toHaveAttribute("contenteditable", "true");

      async function placeCaret(
        paragraph: ReturnType<typeof ownerBody.locator>,
      ) {
        await paragraph.click();
        await paragraph.evaluate((element) => {
          window.getSelection()?.collapse(element, element.childNodes.length);
        });
      }
      async function queueOfflineEdit(text: string) {
        await placeCaret(ownerBody.locator("p"));
        disconnected = true;
        await page.keyboard.insertText(text);
        await expect(ownerBody).toContainText(text.trim());
        await expect(offline).toBeVisible();
      }
      async function reconnect() {
        disconnected = false;
        await page.evaluate(() => window.dispatchEvent(new Event("online")));
      }

      await queueOfflineEdit(" offline writing");
      // This device keeps the edits, so writing can go on.
      await expect(ownerBody).toHaveAttribute("contenteditable", "true");
      await placeCaret(guestBody.locator("p"));
      await guest.keyboard.insertText(" guest writing");
      await expectSaved(guest);
      await reconnect();
      await expect(ownerBody).toHaveAttribute("contenteditable", "true");
      for (const body of [ownerBody, guestBody]) {
        await expect(body).toContainText("offline writing");
        await expect(body).toContainText("guest writing");
      }
      expect(await ownerBody.innerText()).toBe(await guestBody.innerText());

      await queueOfflineEdit(" kept while offline");
      await writeToDocument(guest.request, documentId, ([block]) => {
        if (!block) throw new Error("Missing paragraph");
        return [
          {
            afterId: block.id,
            block: {
              content: "Replaced by an agent",
              id: randomUUID(),
              type: "paragraph",
            },
            parentId: null,
            type: "insert",
          },
          { id: block.id, type: "remove" },
        ];
      });
      await expect(guestBody).toHaveText("Replaced by an agent");
      await reconnect();
      for (const body of [ownerBody, guestBody]) {
        await expect(body).toContainText("kept while offline");
        await expect(body).toContainText("Replaced by an agent");
      }
      await expect(ownerBody).toHaveAttribute("contenteditable", "true");
      await expect(
        page.getByRole("button", { name: "Discard unsaved edits and reopen" }),
      ).toHaveCount(0);
    } finally {
      await guestContext.close();
    }
  },
);

/** Write this table over the first block of a page, from another device. */
const changeTable = (page: Page, documentId: string, rows: string[][]) =>
  writeToDocument(page.request, documentId, ([block]) => {
    if (!block) throw new Error("Missing block");
    const content = {
      rows: rows.map((row) => ({
        cells: row.map((text) => ({
          content: text,
          type: "tableCell" as const,
        })),
      })),
      type: "tableContent" as const,
    };
    return [{ data: { content, type: "table" }, id: block.id, type: "update" }];
  });

test(
  "two devices each add a row to one table, and both rows stay",
  { tag: "@computer" },
  async ({ browser, context, page }, info) => {
    const origin = new URL(info.project.use.baseURL ?? "http://127.0.0.1:3100")
      .origin;
    const { defaultBrowserType: _, ...device } = info.project.use;
    const otherContext = await browser.newContext(device);
    try {
      const other = await otherContext.newPage();
      await signIn(page, origin);
      await signIn(other, origin);
      const { id, documentId } = await createPage(page, "Guest list");
      await changeTable(page, documentId, [
        ["Name", "City"],
        ["Ann", "Rome"],
      ]);
      const cellsOf = (tab: Page) => pageText(tab).locator("td, th");
      const tabs = [
        { context, row: ["Bob", "Oslo"], tab: page },
        { context: otherContext, row: ["Cas", "Lima"], tab: other },
      ];
      for (const { context, row, tab } of tabs) {
        await tab.goto(`${home}/pages/${id}`);
        await expect(cellsOf(tab)).toHaveText(["Name", "City", "Ann", "Rome"]);
        await expect(pageText(tab)).toBeEditable();
        await context.setOffline(true);
        await cellsOf(tab).nth(3).click();
        for (const text of row) {
          await tab.keyboard.press("Tab");
          await tab.keyboard.type(text);
        }
        await expect(cellsOf(tab)).toHaveText([
          "Name",
          "City",
          "Ann",
          "Rome",
          ...row,
        ]);
      }
      for (const { context } of tabs) await context.setOffline(false);

      // Either row can come first, and its text can arrive after it.
      const addedRows = async () => {
        const cells = await cellsOf(page).allTextContents();
        return [cells.slice(4, 6), cells.slice(6)].sort();
      };
      await expect.poll(addedRows).toEqual(tabs.map(({ row }) => row));
      const cells = await cellsOf(page).allTextContents();
      await expect(cellsOf(other)).toHaveText(cells);
      for (const { tab } of tabs) {
        await expect(tab.getByRole("alertdialog")).toHaveCount(0);
        await expectSaved(tab);
      }
      await page.reload();
      await expect(cellsOf(page)).toHaveText(cells);
    } finally {
      await otherContext.close();
    }
  },
);

test(
  "typing stays in its cell when somebody else adds a column meanwhile",
  { tag: "@computer" },
  async ({ context, page }, info) => {
    const origin = new URL(info.project.use.baseURL ?? "http://127.0.0.1:3100")
      .origin;
    await signIn(page, origin);
    const { id, documentId } = await createPage(page, "Guest list");
    await changeTable(page, documentId, [
      ["Name", "City"],
      ["Ann", "Rome"],
    ]);
    await page.goto(`${home}/pages/${id}`);
    const body = pageText(page);
    const cells = body.locator("td, th");
    await expect(body).toHaveAttribute("contenteditable", "true");
    await context.setOffline(true);
    await cells.nth(3).click();
    await page.keyboard.press("End");
    await page.keyboard.type(", Italy");
    await expect(cells.nth(3)).toHaveText("Rome, Italy");
    await changeTable(page, documentId, [
      ["Name", "Diet", "City"],
      ["Ann", "Vegan", "Rome"],
    ]);
    await context.setOffline(false);

    const merged = ["Name", "Diet", "City", "Ann", "Vegan", "Rome, Italy"];
    await expect(cells).toHaveText(merged);
    await page.keyboard.type(" (near the station)");
    merged.splice(-1, 1, "Rome, Italy (near the station)");
    await expect(cells).toHaveText(merged);
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expectSaved(page);
    await page.reload();
    await expect(cells).toHaveText(merged);
  },
);

test(
  "typing in a row that somebody else removes pauses, and the text can be copied",
  { tag: "@computer" },
  async ({ context, page }, info) => {
    const origin = new URL(info.project.use.baseURL ?? "http://127.0.0.1:3100")
      .origin;
    await signIn(page, origin);
    const { id, documentId } = await createPage(page, "Guest list");
    await changeTable(page, documentId, [
      ["Name", "City"],
      ["Ann", "Rome"],
      ["Bob", "Oslo"],
    ]);
    await page.goto(`${home}/pages/${id}`);

    // Not by role: the editor is only a textbox while it can be edited.
    const body = pageText(page);
    const cells = body.locator("td, th");
    await expect(body).toHaveAttribute("contenteditable", "true");
    await context.setOffline(true);
    await cells.nth(2).click();
    await page.keyboard.press("End");
    await page.keyboard.type(" Lee from work");
    await expect(cells.nth(2)).toHaveText("Ann Lee from work");
    await changeTable(page, documentId, [
      ["Name", "City"],
      ["Bob", "Oslo"],
    ]);
    await context.setOffline(false);

    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("Editing paused");
    await dialog.getByRole("button", { name: "Review my edits first" }).click();
    await expect(body).toHaveAttribute("contenteditable", "false");
    await expect(cells).toHaveText([
      "Name",
      "City",
      "Ann Lee from work",
      "Rome",
      "Bob",
      "Oslo",
    ]);
    // What the browser copies in a note that can't be edited.
    await body.evaluate((element) =>
      getSelection()?.selectAllChildren(element),
    );
    expect(await selectedText(page)).toContain("Ann Lee from work");

    await page
      .locator("header")
      .getByRole("button", { exact: true, name: "Editing paused" })
      .click();
    await dialog
      .getByRole("button", { name: "Discard unsaved edits and reopen" })
      .click();
    await expect(cells).toHaveText(["Name", "City", "Bob", "Oslo"]);
    await expect(body).toHaveAttribute("contenteditable", "true");
  },
);

test("SSE applies committed updates and reconnect catches up without polling", async ({
  browser,
  page,
}, info) => {
  const origin = new URL(info.project.use.baseURL ?? "http://127.0.0.1:3100")
    .origin;
  await signIn(page, origin);
  const unavailable = await page.request.get(
    `${documentApi.changes}?document=00000000-0000-4000-8000-000000000000`,
  );
  expect(unavailable.status()).toBe(404);
  expect(unavailable.headers()["cache-control"]).toContain("no-store");
  const { id, documentId } = await createPage(
    page,
    "Collaboration event delivery",
  );
  const path = `${home}/pages/${id}`;

  await page.goto(path);
  const editor = page.getByRole("textbox", { name: "Document editor" });
  await expect(editor).toBeEditable();

  const peerContext = await browser.newContext({
    baseURL: info.project.use.baseURL,
  });
  const peer = await peerContext.newPage();
  try {
    await signIn(peer, origin);
    const revisions: Array<{
      documentId: string;
      type: string;
      revision?: number;
      update?: string;
    }> = [];
    await peer.exposeFunction("recordCollaborationRevision", (data: string) => {
      revisions.push(JSON.parse(data));
    });
    await peer.addInitScript((changes) => {
      const BrowserEventSource = window.EventSource;
      const record = (
        window as Window & {
          recordCollaborationRevision?(data: string): Promise<void>;
        }
      ).recordCollaborationRevision;
      window.EventSource = class extends BrowserEventSource {
        constructor(...args: ConstructorParameters<typeof EventSource>) {
          super(...args);
          if (String(args[0]).startsWith(changes)) {
            Object.assign(window, { collaborationTestStream: this });
            this.addEventListener("message", (event) => {
              void record?.(event.data);
            });
          }
        }
      };
    }, `${documentApi.changes}?`);
    await peer.goto(path);
    const replica = peer.getByRole("textbox", { name: "Document editor" });
    await expect(replica).toBeEditable();
    await expect
      .poll(() => revisions)
      .toContainEqual({ documentId, revision: 0, type: "revision" });

    let reads = 0;
    peer.on("request", (request) => {
      if (readRoute.test(request.url())) reads++;
    });
    await editor.focus();
    await page.keyboard.insertText("Arrived through SSE");
    await expect
      .poll(() => revisions)
      .toContainEqual({
        documentId,
        revision: 1,
        type: "revision",
        update: expect.any(String),
      });
    await expect(replica).toHaveText("Arrived through SSE", { timeout: 5_000 });
    expect(reads).toBe(0);

    const documentTimeOrigin = await peer.evaluate(
      () => performance.timeOrigin,
    );
    const pageHideStates = await peer.evaluate(() => {
      const stream = (
        window as Window & { collaborationTestStream?: EventSource }
      ).collaborationTestStream;
      if (!stream) throw new Error("Missing collaboration stream");
      const before = stream.readyState;
      window.dispatchEvent(
        new PageTransitionEvent("pagehide", { persisted: true }),
      );
      return { after: stream.readyState, before };
    });
    expect(pageHideStates).toEqual({ after: 2, before: 1 });
    const reopened = peer.waitForResponse(
      (response) => requests.changes.test(response.url()) && response.ok(),
    );
    await peer.evaluate(() => {
      window.dispatchEvent(
        new PageTransitionEvent("pageshow", { persisted: true }),
      );
    });
    const streamResponse = await reopened;
    expect(streamResponse.headers()["content-type"]).toContain(
      "text/event-stream",
    );
    expect(streamResponse.headers()["cache-control"]).toContain("no-store");
    // Only the stream baseline omits the update. Receiving headers alone
    // does not mean the transport has announced the connection yet.
    await expect
      .poll(() => revisions)
      .toContainEqual({ documentId, revision: 1, type: "revision" });
    await expect(replica).toBeEditable();
    let rejectedAttempts = 0;
    await peer.route(eventsRoute, async (route) => {
      await route.fulfill({ status: 503 });
      rejectedAttempts++;
    });
    const checkedAccess = peer.waitForResponse((response) =>
      readRoute.test(response.url()),
    );
    await peer.evaluate(() => {
      const stream = (
        window as Window & { collaborationTestStream?: EventSource }
      ).collaborationTestStream;
      if (!stream) throw new Error("Missing collaboration stream");
      stream.close();
      stream.dispatchEvent(new Event("error"));
    });
    // WebKit exposes a rejected EventSource request as a network failure.
    await expect.poll(() => rejectedAttempts).toBeGreaterThan(0);
    expect((await checkedAccess).ok()).toBe(true);
    await expect(replica).toBeEditable();
    const readsAfterDisconnect = reads;
    const lastParagraph = editor.locator("p").last();
    await lastParagraph.click();
    await lastParagraph.evaluate((element) => {
      window.getSelection()?.collapse(element, element.childNodes.length);
    });
    const committed = page.waitForResponse((response) =>
      requests.saves.test(response.url()),
    );
    await page.keyboard.insertText(" and then after reconnect");
    expect((await committed).ok()).toBe(true);
    // Observe a real failed reconnect after the write, even on slow runners.
    const attemptsAtCommit = rejectedAttempts;
    await expect.poll(() => rejectedAttempts).toBeGreaterThan(attemptsAtCommit);
    expect(reads).toBe(readsAfterDisconnect);
    await expect(replica).toHaveText("Arrived through SSE");
    await peer.unroute(eventsRoute);
    await expect(replica).toHaveText(
      "Arrived through SSE and then after reconnect",
    );
    expect(await peer.evaluate(() => performance.timeOrigin)).toBe(
      documentTimeOrigin,
    );
    await expect(peer).toHaveURL(new URL(path, origin).href);
    await expect
      .poll(() => revisions)
      .toContainEqual({ documentId, revision: 2, type: "revision" });

    const signedOut = await peer.request.post("/api/auth/sign-out", {
      data: {},
      headers: { Origin: origin },
    });
    expect(signedOut.ok(), await signedOut.text()).toBe(true);
    const afterSignOut = page.waitForResponse((response) =>
      requests.saves.test(response.url()),
    );
    await page.keyboard.insertText(" private edit");
    expect((await afterSignOut).ok()).toBe(true);
    await expect(peer).toHaveURL(/\/auth\/sign-in\?/);
    expect(revisions.some(({ revision }) => revision === 3)).toBe(false);
  } finally {
    await peerContext.close();
  }
});

test("typing in a removed block survives silently, and the block can still be removed", {
  tag: "@computer",
}, async ({ page, baseURL }) => {
  if (!baseURL) throw new Error("Missing browser test URL");
  await signIn(page, baseURL);
  const { id, documentId } = await createPage(page, "Removed while typing");
  const [kept, other] = [randomUUID(), randomUUID()];
  await writeToDocument(page.request, documentId, ([empty]) => [
    ...[
      { content: "Other line", id: other },
      { content: "Shared line", id: kept },
    ].map((block) => ({
      afterId: null,
      block: { ...block, type: "paragraph" as const },
      parentId: null,
      type: "insert" as const,
    })),
    ...(empty ? [{ id: empty.id, type: "remove" as const }] : []),
  ]);
  await page.goto(`${home}/pages/${id}`);
  const body = page.getByRole("textbox", { name: "Document editor" });
  const line = body.locator("p").first();
  await expect(body).toHaveAttribute("contenteditable", "true");
  await line.click();
  await line.evaluate((element) => {
    window.getSelection()?.collapse(element, element.childNodes.length);
  });

  // Someone removes the line while its next words are on their way.
  let removed = false;
  await page.route(requests.saves, async (route) => {
    if (!removed) {
      removed = true;
      await writeToDocument(page.request, documentId, () => [
        { id: kept, type: "remove" },
      ]);
    }
    await route.continue();
  });
  const words = " keeps every word typed during the merge";
  await page.keyboard.type(words, { delay: 30 });
  await expectSaved(page);
  // Like Google Docs: the removed text goes, every typed letter stays.
  await expect(line).toHaveText(words.trim());
  // The cursor is still where the writer left it.
  await page.keyboard.type("!");
  await expect(line).toHaveText(`${words.trim()}!`);
  await expect(body.locator("p")).toHaveCount(2);
  await expectSaved(page);

  // Now this tab removes a line that someone else is editing.
  await page.unroute(requests.saves);
  let edited = false;
  await page.route(requests.saves, async (route) => {
    if (!edited) {
      edited = true;
      await writeToDocument(page.request, documentId, () => [
        {
          data: { content: "Changed by an agent", type: "paragraph" },
          id: other,
          type: "update",
        },
      ]);
    }
    await route.continue();
  });
  const otherLine = body.locator("p").last();
  await otherLine.click();
  await otherLine.evaluate((element) => {
    window.getSelection()?.selectAllChildren(element);
  });
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  // The agent's writing stays, without a message.
  await expect(otherLine).toHaveText("Changed by an agent");
  await expect(body).toHaveAttribute("contenteditable", "true");
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expectSaved(page);
  // Removing it again on purpose works.
  await page.unroute(requests.saves);
  await otherLine.click();
  await otherLine.evaluate((element) => {
    window.getSelection()?.selectAllChildren(element);
  });
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await expect(body.locator("p")).toHaveText([`${words.trim()}!`]);
  await expectSaved(page);
  await page.reload();
  await expect(body.locator("p")).toHaveCount(1);
  await expect(line).toHaveText(`${words.trim()}!`);
});

test(
  "a page stays editable while it catches up, and typing meanwhile is saved",
  { tag: "@computer" },
  async ({ page }, info) => {
    const origin = new URL(info.project.use.baseURL ?? "http://127.0.0.1:3100")
      .origin;
    await signIn(page, origin);
    const { documentId, id } = await createPage(
      page,
      "Catching up while typing",
    );
    await page.goto(`${home}/pages/${id}`);
    const editor = page.getByRole("textbox", { name: "Document editor" });
    await expect(editor).toBeEditable();
    await editor.focus();
    await page.keyboard.insertText("Before");
    await expectSaved(page);

    // Hold every read from before the connection drops, so that the catch-up
    // stays in progress.
    let release!: () => void;
    const waiting = new Promise<void>((resolve) => {
      release = resolve;
    });
    let held = 0;
    await page.route(readRoute, async (route) => {
      held++;
      await waiting;
      await route.continue();
    });
    await page.route(eventsRoute, (route) => route.abort());
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    // The tab reads as soon as it notices the drop. From then on it hears nothing.
    await expect.poll(() => held).toBeGreaterThan(0);
    await writeToDocument(page.request, documentId, ([block]) => [
      {
        afterId: block?.id ?? null,
        block: {
          content: "From elsewhere",
          id: randomUUID(),
          type: "paragraph",
        },
        parentId: null,
        type: "insert",
      },
    ]);
    const reconnected = page.waitForResponse(eventsRoute);
    await page.unroute(eventsRoute);
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    expect((await reconnected).ok()).toBe(true);
    await expect(editor).toBeEditable();
    await expect(editor).toHaveText("Before");
    await page.keyboard.insertText(" and during catch-up");
    release();
    const both = ["Before and during catch-up", "From elsewhere"];
    await expect(editor.locator("p")).toHaveText(both);
    await expectSaved(page);
    await page.unroute(readRoute);

    await page.reload();
    await expect(editor.locator("p")).toHaveText(both);
  },
);
