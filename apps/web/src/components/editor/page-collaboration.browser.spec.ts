import { expect, test } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";

// tRPC can batch the sync with other reads, in either order.
const syncRoute = /\/api\/trpc\/(?:[^?]+,)?pageCollaboration\.sync(?:,|\?|$)/;

test("a second tab catches up in place and receives a guarded agent edit", async ({
  page,
  context,
}, info) => {
  const origin = new URL(info.project.use.baseURL ?? "http://127.0.0.1:3100")
    .origin;
  const signIn = await page.request.post("/api/auth/sign-in/email", {
    data: { email: browserFixture.email, password: browserFixture.password },
    headers: { Origin: origin },
  });
  expect(signIn.ok(), await signIn.text()).toBe(true);
  const created = await page.request.post("/api/trpc/pages.create", {
    data: { json: { title: "Collaborative editor acceptance" } },
  });
  expect(created.ok(), await created.text()).toBe(true);
  const {
    result: {
      data: {
        json: { id },
      },
    },
  } = await created.json();
  await page.goto(`/pages/${id}`);
  await expect(
    page.getByRole("status").filter({ hasText: /^Live$/ }),
  ).toBeVisible();
  const first = page.getByRole("textbox", { name: "Document editor" });
  await expect(first).toBeEditable();
  await first.focus();
  await page.keyboard.insertText("Original paragraph");
  await expect(
    page.getByRole("button", { name: "Run scripted agent" }),
  ).toBeEnabled();

  const tab = await context.newPage();
  await tab.goto(`/pages/${id}`);
  const second = tab.getByRole("textbox", { name: "Document editor" });
  await expect(second).toBeEditable();
  const original = await second.innerText();

  // Isolate one tab's transport rather than dropping the shared browser context offline.
  await tab.route(syncRoute, (route) => route.abort());
  await tab.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(
    tab.getByRole("status").filter({ hasText: "Offline" }),
  ).toBeVisible();
  await expect(
    tab.getByRole("document", { name: "Document content" }),
  ).toHaveAttribute("contenteditable", "false");

  await first.locator("p").first().click();
  await page.keyboard.press("End");
  await page.keyboard.insertText(" from the other tab");
  await expect(first).toContainText("from the other tab");
  await expect(
    page.getByRole("button", { name: "Run scripted agent" }),
  ).toBeEnabled();

  let navigations = 0;
  tab.on("framenavigated", (frame) => {
    if (frame === tab.mainFrame()) navigations++;
  });
  await tab.unroute(syncRoute);
  await tab.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(second).toBeEditable();
  await expect(second).toContainText("from the other tab");
  expect(navigations).toBe(0);

  await page.getByRole("button", { name: "Run scripted agent" }).click();
  await expect(second).toHaveText("Rewritten by the scripted agent.");
  await page.getByRole("button", { name: "Undo agent edit" }).click();
  await expect(second).toContainText(`${original.trim()} from the other tab`);
  await expect(first).toContainText("from the other tab");
  await first.focus();
  // WebKit's End key is platform-dependent. Place the DOM caret at the end.
  await first
    .locator("p")
    .first()
    .evaluate((paragraph) => {
      window.getSelection()?.collapse(paragraph, paragraph.childNodes.length);
    });
  const commitRoute = "**/api/trpc/pageCollaboration.commit*";
  let syncStarted = false;
  let resumeSync!: () => void;
  const syncReleased = new Promise<void>((resolve) => {
    resumeSync = resolve;
  });
  let paragraphSaved = false;
  await page.route(commitRoute, async (route) => {
    const response = await route.fetch();
    paragraphSaved = response.ok();
    await route.fulfill({ response });
  });
  await page.route(syncRoute, async (route) => {
    if (paragraphSaved) {
      syncStarted = true;
      await syncReleased;
    }
    await route.continue();
  });
  try {
    await page.keyboard.press("Enter");
    await expect.poll(() => syncStarted).toBe(true);
    await page.keyboard.insertText("Typed before sync");
  } finally {
    resumeSync();
  }
  await expect(second).toContainText("Typed before sync");
  await page.unrouteAll({ behavior: "wait" });
  // The receiver assertion can activate the second WebKit tab. Resume typing
  // at the end of the paragraph in the first one.
  await first.locator("p").last().click();
  await first.press("End");
  await page.keyboard.press("Enter");
  await expect(first.locator("p").last()).toHaveText("");
  await page.keyboard.type("/heading 2");
  await expect(
    page.getByRole("option", { exact: true, name: "Heading 2" }),
  ).toBeVisible();
  await page.keyboard.press("Enter");
  await page.keyboard.insertText("Shared heading");
  await expect(second.getByRole("heading", { level: 2 })).toHaveText(
    "Shared heading",
  );

  const saved = await page.request.get("/api/trpc/pages.getById", {
    params: { input: JSON.stringify({ json: { id } }) },
  });
  expect(saved.ok(), await saved.text()).toBe(true);
  const {
    result: {
      data: {
        json: { blocks },
      },
    },
  } = await saved.json();
  expect(blocks).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        content: [expect.objectContaining({ text: "Shared heading" })],
        type: "heading",
      }),
    ]),
  );

  await tab.reload();
  await expect(second).toContainText("from the other tab");
  await expect(second.getByRole("heading", { level: 2 })).toHaveText(
    "Shared heading",
  );
  await tab.close();
});

test("two different users converge after concurrent text and paragraph inserts", async ({
  browser,
  page,
}, info) => {
  const other = await browser.newContext({ baseURL: info.project.use.baseURL });
  const guest = await other.newPage();
  try {
    const origin = new URL(info.project.use.baseURL ?? "http://127.0.0.1:3100")
      .origin;
    for (const [tab, email] of [
      [page, browserFixture.email],
      [guest, browserFixture.otherEmail],
    ] as const) {
      const response = await tab.request.post("/api/auth/sign-in/email", {
        data: { email, password: browserFixture.password },
        headers: { Origin: origin },
      });
      expect(response.ok(), await response.text()).toBe(true);
    }
    const created = await page.request.post("/api/trpc/pages.create", {
      data: { json: { title: "Two editors" } },
    });
    expect(created.ok(), await created.text()).toBe(true);
    const {
      result: {
        data: {
          json: { id },
        },
      },
    } = await created.json();
    const path = `/pages/${id}`;
    const access = {
      email: browserFixture.otherEmail,
      pageId: id,
      protocol: 1,
    };
    const grant = (enabled: boolean) =>
      page.request.post("/api/trpc/pageCollaboration.setEditor", {
        data: { json: { ...access, enabled } },
      });

    await page.goto(path);
    await expect(
      page.getByRole("status").filter({ hasText: /^Live$/ }),
    ).toBeVisible();
    const unshared = await guest.request.get("/api/trpc/pages.getById", {
      params: { input: JSON.stringify({ json: { id } }) },
    });
    expect((await unshared.json()).result.data.json).toBeNull();
    const granted = await grant(true);
    expect(granted.ok(), await granted.text()).toBe(true);
    let guestBacklinkRequests = 0;
    guest.on("request", (request) => {
      if (new URL(request.url()).pathname.includes("references.listBacklinks"))
        guestBacklinkRequests++;
    });
    await guest.goto(path);
    await expect(
      guest.getByRole("status").filter({ hasText: /^Live$/ }),
    ).toBeVisible();

    const tabs = [page, guest] as const;
    const editors = [
      page.getByRole("textbox", { name: "Document editor" }),
      guest.getByRole("textbox", { name: "Document editor" }),
    ] as const;
    const commitRoute = "**/api/trpc/pageCollaboration.commit*";
    // Both users must see the other writer before either keyboard goes idle.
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
        let arrivals = 0;
        const ready = new Promise<void>((resolve) => {
          release = resolve;
        });
        for (const tab of tabs) {
          await tab.route(commitRoute, async (route) => {
            arrivals++;
            if (arrivals === tabs.length) release();
            await ready;
            await route.continue();
          });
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
              await expect(editor).toContainText(`[${kind}-${round}-${index}]`);
          }
          for (const tab of tabs)
            await expect(
              tab.getByRole("status").filter({ hasText: /^Live$/ }),
            ).toBeVisible();
          expect(await editors[0].innerText()).toBe(
            await editors[1].innerText(),
          );
        } finally {
          release();
          for (const tab of tabs) await tab.unroute(commitRoute);
        }
      }
    }
    const ownerBlocks = editors[0].locator("[data-block-id]");
    const movedId = await ownerBlocks.last().getAttribute("data-block-id");
    const previousId = await ownerBlocks.nth(-2).getAttribute("data-block-id");
    if (!movedId || !previousId) throw new Error("Missing block identities");
    let reachedMove!: () => void;
    let releaseMove!: () => void;
    const moveStarted = new Promise<void>((resolve) => {
      reachedMove = resolve;
    });
    const moveReleased = new Promise<void>((resolve) => {
      releaseMove = resolve;
    });
    await page.route(commitRoute, async (route) => {
      reachedMove();
      await moveReleased;
      await route.continue();
    });
    try {
      const movingBlock = ownerBlocks
        .last()
        .locator("[data-better-editor-body]");
      await movingBlock.hover();
      await page
        .getByRole("button", { exact: true, name: "Block actions" })
        .click();
      await page
        .getByRole("menuitem", { exact: true, name: "Move block up" })
        .click();
      await moveStarted;
      const target = editors[1].locator(`[data-block-id="${movedId}"] p`);
      await target.click();
      await target.evaluate((paragraph) => {
        getSelection()?.collapse(paragraph, paragraph.childNodes.length);
      });
      const savedText = guest.waitForResponse((response) =>
        response.url().includes("/api/trpc/pageCollaboration.commit"),
      );
      await guest.keyboard.insertText(" [typed while moving]");
      expect((await savedText).ok()).toBe(true);
    } finally {
      releaseMove();
      await page.unrouteAll({ behavior: "wait" });
    }
    for (const editor of editors) {
      const blocks = editor.locator("[data-block-id]");
      await expect(blocks.nth(-2)).toHaveAttribute("data-block-id", movedId);
      await expect(blocks.nth(-2)).toContainText("[typed while moving]");
      await expect(blocks.last()).toHaveAttribute("data-block-id", previousId);
      await expect(blocks.last()).not.toContainText("[typed while moving]");
    }
    const body = await editors[0].innerText();
    await Promise.all(tabs.map((tab) => tab.reload()));
    await expect(editors[0]).toHaveText(body);
    await expect(editors[1]).toHaveText(body);
    expect(guestBacklinkRequests).toBe(0);
    expect((await grant(false)).ok()).toBe(true);
    await expect(
      guest.getByRole("status").filter({ hasText: "Editing paused" }),
    ).toBeVisible();
    await guest.reload();
    await expect(
      guest.getByRole("heading", { name: /Journl #404/ }),
    ).toBeVisible();
  } finally {
    await other.close();
  }
});

test("lost acknowledgments, offline edits, and overlapping rewrites preserve writing", async ({
  browser,
  page,
}, info) => {
  const guestContext = await browser.newContext({
    baseURL: info.project.use.baseURL,
  });
  try {
    const guest = await guestContext.newPage();
    const origin = new URL(info.project.use.baseURL ?? "http://127.0.0.1:3100")
      .origin;
    for (const [tab, email] of [
      [page, browserFixture.email],
      [guest, browserFixture.otherEmail],
    ] as const) {
      const signedIn = await tab.request.post("/api/auth/sign-in/email", {
        data: { email, password: browserFixture.password },
        headers: { Origin: origin },
      });
      expect(signedIn.ok(), await signedIn.text()).toBe(true);
    }
    const created = await page.request.post("/api/trpc/pages.create", {
      data: { json: { title: "Collaboration recovery" } },
    });
    expect(created.ok(), await created.text()).toBe(true);
    const {
      result: {
        data: {
          json: { id },
        },
      },
    } = await created.json();
    const path = `/pages/${id}`;

    await page.goto(path);
    await page.getByText("Manage edit access").click();
    await page
      .getByRole("textbox", { name: "Journl email" })
      .fill(browserFixture.otherEmail);
    await page.getByRole("button", { name: "Grant access" }).click();
    await expect(
      page.getByText("Edit access granted.", { exact: false }),
    ).toBeVisible();
    await guest.goto(path);

    const ownerBody = page
      .getByRole("textbox", { name: "Document editor" })
      .or(page.getByRole("document", { name: "Document content" }));
    const guestBody = guest.getByRole("textbox", { name: "Document editor" });
    const live = page.getByRole("status").filter({ hasText: /^Live$/ });
    const offline = page
      .getByRole("status")
      .filter({ hasText: /^Offline\. Edits are paused\.$/ });
    await expect(live).toBeVisible();
    await expect(
      guest.getByRole("status").filter({ hasText: /^Live$/ }),
    ).toBeVisible();
    const commitIds: string[] = [];
    let disconnected = false;
    let syncDisconnected = false;
    await page.route(
      "**/api/trpc/pageCollaboration.commit?*",
      async (route) => {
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
      },
    );
    await page.route(syncRoute, (route) =>
      syncDisconnected ? route.abort() : route.continue(),
    );

    await ownerBody.focus();
    await page.keyboard.insertText("Saved once");
    await expect.poll(() => commitIds.length).toBeGreaterThanOrEqual(2);
    expect(commitIds[0]).toBe(commitIds[1]);
    await expect(ownerBody).toHaveText("Saved once");
    await expect(guestBody).toHaveText("Saved once");
    await expect(live).toBeVisible();

    async function placeCaret(paragraph: ReturnType<typeof ownerBody.locator>) {
      await paragraph.click();
      await paragraph.evaluate((element) => {
        window.getSelection()?.collapse(element, element.childNodes.length);
      });
    }
    async function queueOfflineEdit(text: string) {
      await placeCaret(ownerBody.locator("p"));
      disconnected = true;
      await page.keyboard.insertText(text);
      syncDisconnected = true;
      await expect(ownerBody).toContainText(text.trim());
      await expect(offline).toBeVisible();
    }
    async function reconnect() {
      disconnected = false;
      syncDisconnected = false;
      await page.evaluate(() => window.dispatchEvent(new Event("online")));
    }

    await queueOfflineEdit(" offline writing");
    await expect(offline).toBeVisible();
    await expect(ownerBody).toHaveAttribute("contenteditable", "false");
    await placeCaret(guestBody.locator("p"));
    await guest.keyboard.insertText(" guest writing");
    await expect(
      guest.getByRole("button", { name: "Run scripted agent" }),
    ).toBeEnabled();
    await reconnect();
    await expect(live).toBeVisible();
    for (const body of [ownerBody, guestBody]) {
      await expect(body).toContainText("offline writing");
      await expect(body).toContainText("guest writing");
    }
    expect(await ownerBody.innerText()).toBe(await guestBody.innerText());

    await queueOfflineEdit(" keep this draft");
    await guest.getByRole("button", { name: "Run scripted agent" }).click();
    await expect(guestBody).toHaveText("Rewritten by the scripted agent.");
    await reconnect();
    await expect(
      page.getByRole("alert").filter({ hasText: "An agent changed text" }),
    ).toBeVisible();
    await expect(ownerBody).toContainText("keep this draft");
    const download = page.waitForEvent("download");
    await page
      .getByRole("button", { name: "Download draft and reopen saved version" })
      .click();
    expect((await download).suggestedFilename()).toBe(
      "journl-collaboration-draft.json",
    );
    await expect(live).toBeVisible();
    await expect(ownerBody).toHaveText("Rewritten by the scripted agent.");
  } finally {
    await guestContext.close();
  }
});

test("SSE applies committed updates and reconnect catches up without polling", async ({
  browser,
  page,
}, info) => {
  const origin = new URL(info.project.use.baseURL ?? "http://127.0.0.1:3100")
    .origin;
  const signedIn = await page.request.post("/api/auth/sign-in/email", {
    data: { email: browserFixture.email, password: browserFixture.password },
    headers: { Origin: origin },
  });
  expect(signedIn.ok(), await signedIn.text()).toBe(true);
  const unavailable = await page.request.get(
    "/api/collaboration/events?page=00000000-0000-4000-8000-000000000000",
  );
  expect(unavailable.status()).toBe(404);
  expect(unavailable.headers()["cache-control"]).toContain("no-store");
  const created = await page.request.post("/api/trpc/pages.create", {
    data: { json: { title: "Collaboration event delivery" } },
  });
  expect(created.ok(), await created.text()).toBe(true);
  const {
    result: {
      data: {
        json: { id },
      },
    },
  } = await created.json();
  const path = `/pages/${id}`;

  await page.goto(path);
  const editor = page.getByRole("textbox", { name: "Document editor" });
  await expect(editor).toBeEditable();

  const peerContext = await browser.newContext({
    baseURL: info.project.use.baseURL,
  });
  const peer = await peerContext.newPage();
  try {
    const peerSignedIn = await peer.request.post("/api/auth/sign-in/email", {
      data: { email: browserFixture.email, password: browserFixture.password },
      headers: { Origin: origin },
    });
    expect(peerSignedIn.ok(), await peerSignedIn.text()).toBe(true);
    const revisions: Array<{
      pageId: string;
      revision: number;
      update?: string;
    }> = [];
    await peer.exposeFunction("recordCollaborationRevision", (data: string) => {
      revisions.push(JSON.parse(data));
    });
    await peer.addInitScript(() => {
      const BrowserEventSource = window.EventSource;
      const record = (
        window as Window & {
          recordCollaborationRevision?(data: string): Promise<void>;
        }
      ).recordCollaborationRevision;
      window.EventSource = class extends BrowserEventSource {
        constructor(...args: ConstructorParameters<typeof EventSource>) {
          super(...args);
          if (String(args[0]).startsWith("/api/collaboration/events?")) {
            Object.assign(window, { collaborationTestStream: this });
            this.addEventListener("message", (event) => {
              void record?.(event.data);
            });
          }
        }
      };
    });
    await peer.goto(path);
    const replica = peer.getByRole("textbox", { name: "Document editor" });
    await expect(replica).toBeEditable();
    await expect
      .poll(() => revisions)
      .toContainEqual({ pageId: id, revision: 0 });

    const isSync = (url: string) => syncRoute.test(url);
    let syncRequests = 0;
    peer.on("request", (request) => {
      if (isSync(request.url())) syncRequests++;
    });
    await editor.focus();
    await page.keyboard.insertText("Arrived through SSE");
    await expect
      .poll(() => revisions)
      .toContainEqual({
        agentRevision: 0,
        pageId: id,
        revision: 1,
        update: expect.any(String),
      });
    await expect(replica).toHaveText("Arrived through SSE", { timeout: 5_000 });
    expect(syncRequests).toBe(0);

    const unchangedRead = peer.waitForResponse(
      (response) => isSync(response.url()),
      { timeout: 5_000 },
    );
    await peer.evaluate(
      ({ pageId, revision, update }) => {
        const stream = (
          window as Window & { collaborationTestStream?: EventSource }
        ).collaborationTestStream;
        if (!stream) throw new Error("Missing collaboration stream");
        stream.dispatchEvent(
          new MessageEvent("message", {
            data: JSON.stringify({ pageId, revision, update }),
          }),
        );
      },
      {
        pageId: id,
        revision: 1000,
        update: revisions.find(({ revision }) => revision === 1)?.update,
      },
    );
    await unchangedRead;
    await expect(
      peer.waitForRequest((request) => isSync(request.url()), {
        timeout: 8_500,
      }),
    ).rejects.toThrow(/Timeout/);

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
      (response) =>
        response.url().includes("/api/collaboration/events?") && response.ok(),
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
    await expect
      .poll(() =>
        peer.evaluate(
          () =>
            (window as Window & { collaborationTestStream?: EventSource })
              .collaborationTestStream?.readyState,
        ),
      )
      .toBe(1);

    const eventsRoute = "**/api/collaboration/events?*";
    let rejectedAttempts = 0;
    await peer.route(eventsRoute, async (route) => {
      await route.fulfill({ status: 503 });
      rejectedAttempts++;
    });
    const checkedAccess = peer.waitForResponse((response) =>
      isSync(response.url()),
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
    await expect(
      peer.getByRole("status").filter({ hasText: "Reconnecting live updates" }),
    ).toBeVisible();
    const lastParagraph = editor.locator("p").last();
    await lastParagraph.click();
    await lastParagraph.evaluate((element) => {
      window.getSelection()?.collapse(element, element.childNodes.length);
    });
    const committed = page.waitForResponse((response) =>
      response.url().includes("/api/trpc/pageCollaboration.commit"),
    );
    await page.keyboard.insertText(" and then after reconnect");
    expect((await committed).ok()).toBe(true);
    await expect(
      peer.waitForRequest((request) => isSync(request.url()), {
        timeout: 2_000,
      }),
    ).rejects.toThrow(/Timeout/);
    await expect(replica).toHaveText("Arrived through SSE");
    await peer.unroute(eventsRoute);
    await expect(replica).toHaveText(
      "Arrived through SSE and then after reconnect",
    );
    expect(await peer.evaluate(() => performance.timeOrigin)).toBe(
      documentTimeOrigin,
    );
    await expect(peer).toHaveURL(new URL(path, origin).href);
    expect(revisions).toContainEqual({ pageId: id, revision: 2 });

    const signedOut = await peer.request.post("/api/auth/sign-out", {
      data: {},
      headers: { Origin: origin },
    });
    expect(signedOut.ok(), await signedOut.text()).toBe(true);
    const afterSignOut = page.waitForResponse((response) =>
      response.url().includes("/api/trpc/pageCollaboration.commit"),
    );
    await page.keyboard.insertText(" private edit");
    expect((await afterSignOut).ok()).toBe(true);
    await expect(
      peer.getByRole("status").filter({ hasText: "Editing paused" }),
    ).toBeVisible();
    expect(revisions.some(({ revision }) => revision === 3)).toBe(false);
  } finally {
    await peerContext.close();
  }
});
