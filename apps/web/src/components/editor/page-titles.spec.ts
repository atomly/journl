// @vitest-environment jsdom

import type { Tab } from "@acme/better-editor/collaboration/open-tabs";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Rename } from "~/model/page";
import { keptTitles } from "./kept-titles";
import { PageTitles } from "./page-titles";

vi.mock("~/env", () => ({ env: {} }));

const DOCUMENT = "3f2b8c1e-9a4d-4e7f-b2c6-1d0e5a7f9b3c";
const NEVER = 60_000;

/** Saves the title of one page by the rules of `renamePage`. */
function createServer(title: string, { keepsIds = true } = {}) {
  const ids = new Set<string>();
  let version = 1;
  const server = {
    keepsIds,
    loseAnswer: false,
    offline: false,
    /** Somebody else renames the page. */
    rename(next: string) {
      version++;
      server.title = next;
    },
    async send({ id, replaces, title: next }: Rename) {
      server.sent.push(next);
      if (server.offline) throw new Error("offline");
      const known = server.keepsIds && ids.has(id);
      const saved = known || server.title === next || server.title === replaces;
      if (saved && !known) {
        if (server.keepsIds) ids.add(id);
        if (server.title !== next) server.rename(next);
      }
      if (server.loseAnswer) {
        server.loseAnswer = false;
        throw new Error("lost answer");
      }
      return {
        keepsIds: server.keepsIds,
        saved,
        title: server.title,
        updated_at: `v${version}`,
      };
    },
    sent: [] as string[],
    title,
  };
  return server;
}

/** The tabs that are open on the device. */
const openTabs = new Set<string>();
const closeListeners = new Set<() => void>();
function openTab(server: ReturnType<typeof createServer>) {
  const id = `tab ${openTabs.size}-${Math.random()}`;
  openTabs.add(id);
  const tab: Tab = {
    announceCleared: () => {},
    close() {
      openTabs.delete(id);
      for (const listener of [...closeListeners]) listener();
    },
    id,
    onCleared: () => {},
    onClosed(listener) {
      closeListeners.add(listener);
      return () => void closeListeners.delete(listener);
    },
    opened: Promise.resolve(),
    others: async () => new Set([...openTabs].filter((other) => other !== id)),
  };
  const titles = new PageTitles("ada", server.send, keptTitles("ada", { tab }));
  const stop = titles.start();
  return {
    close() {
      stop();
      tab.close();
    },
    /** @param loaded - The title that came with the page. */
    open(loaded = server.title) {
      return titles.of({
        document_id: DOCUMENT,
        id: "page",
        title: loaded,
        updated_at: "v1",
        workspace_id: "home",
      });
    },
    titles,
  };
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  openTabs.clear();
  closeListeners.clear();
  vi.restoreAllMocks();
});

const saved = (title: string) => ({ state: "saved", title });

test("two renames at the same time are merged, without asking", async () => {
  const server = createServer("Trip notes");
  const title = openTab(server).open();
  server.rename("Trip notes 2026");
  title.update("Paris trip notes", NEVER);
  await title.flush();
  expect(title.getSnapshot()).toEqual(saved("Paris trip notes 2026"));
  expect(server.title).toBe("Paris trip notes 2026");
});

test("a rename that is sent twice adds its words once, also after somebody else added theirs", async () => {
  const server = createServer("List");
  const title = openTab(server).open();
  title.opened();
  server.loseAnswer = true;
  title.update("Shopping list", NEVER);
  await title.flush();
  expect(title.getSnapshot().state).toBe("failed");
  server.rename("Shopping list for Sunday");
  await title.retry();
  expect(title.getSnapshot()).toEqual(saved("Shopping list for Sunday"));
  expect(server.title).toBe("Shopping list for Sunday");
});

test("what is typed after a lost answer survives a reload, and is added once", async () => {
  const server = createServer("List");
  const before = openTab(server);
  const title = before.open();
  title.opened();
  server.loseAnswer = true;
  title.update("Shopping list", NEVER);
  await title.flush();
  title.update("Shopping list!", NEVER);
  before.close();
  server.rename("Shopping list for Sunday");

  const after = openTab(server);
  const again = after.open();
  await vi.waitFor(() =>
    expect(again.getSnapshot()).toEqual(saved("Shopping list for Sunday!")),
  );
  expect(server.title).toBe("Shopping list for Sunday!");
  expect(after.titles.storage.count()).toBe(0);
});

test("a title that was typed offline is saved after the tab closed", async () => {
  const server = createServer("List");
  const before = openTab(server);
  server.offline = true;
  const title = before.open();
  title.update("Shopping list", NEVER);
  await title.flush();
  expect(before.titles.hasOnlyHere()).toBe(false);
  before.close();
  server.offline = false;

  // Nobody opens the page.
  openTab(server);
  await vi.waitFor(() => expect(server.title).toBe("Shopping list"));
});

test("a title of a tab that is still closing is saved by the next one", async () => {
  const server = createServer("List");
  const before = openTab(server);
  server.offline = true;
  before.open().update("Shopping list", NEVER);
  const after = openTab(server);
  await expect(after.titles.storage.take()).resolves.toEqual([]);
  server.offline = false;
  before.close();
  await vi.waitFor(() => expect(server.title).toBe("Shopping list"));
});

test("a name that changed while someone typed another one keeps both", async () => {
  const server = createServer("List");
  const title = openTab(server).open();
  server.rename("List for Sunday");
  title.receive({ title: server.title, updated_at: "v2" });
  await title.change("List", "Shopping list");
  expect(server.title).toBe("Shopping list for Sunday");
});

test("a tab leaves the titles of another open tab alone", async () => {
  const server = createServer("List");
  openTab(server).open().update("Shopping list", NEVER);
  const other = openTab(server);
  await expect(other.titles.storage.take()).resolves.toEqual([]);
  expect(other.titles.storage.count()).toBe(1);
  expect(server.sent).toEqual([]);
});

test("a page that was never opened keeps the name of somebody else, and says so", async () => {
  const server = createServer("List", { keepsIds: false });
  const before = openTab(server);
  server.loseAnswer = true;
  const title = before.open();
  title.update("Shopping list", 0);
  await title.flush();
  server.rename("Shopping list for Sunday");
  // Somebody opened it since. That doesn't tell if the rename had arrived.
  server.keepsIds = true;
  await title.resend();
  expect(server.title).toBe("Shopping list for Sunday");
  expect(before.titles.failedTitle(DOCUMENT)).toBe("Shopping list");

  // It isn't sent by itself, neither when online again nor after a reload.
  await title.resend();
  before.close();
  const after = openTab(server);
  await vi.waitFor(() =>
    expect(after.titles.failedTitle(DOCUMENT)).toBe("Shopping list"),
  );
  expect(server.title).toBe("Shopping list for Sunday");
  // Only the person can.
  await after.open().retry();
  expect(server.title).toBe("Shopping list");
});

test("a revert while a rename is on its way is saved after it", async () => {
  const server = createServer("First");
  const title = openTab(server).open();
  title.update("Second", NEVER);
  const sending = title.flush();
  title.update("First", NEVER);
  await sending;
  expect(server.sent).toEqual(["Second", "First"]);
  expect(title.getSnapshot()).toEqual(saved("First"));
});

test("a rename from another tab is shown unless a title waits here", () => {
  const { open, titles } = openTab(createServer("First"));
  const title = open();
  title.receive({ title: "Second", updated_at: "v2" });
  expect(title.getSnapshot()).toEqual(saved("Second"));
  // A repeated or late event cannot bring back an older title.
  title.receive({ title: "First", updated_at: "v1" });
  expect(title.getSnapshot()).toEqual(saved("Second"));
  // Neither can a list, or a page that Back brings from the cache.
  expect(open("First").getSnapshot()).toEqual(saved("Second"));
  expect(
    titles.savedTitle({
      document_id: DOCUMENT,
      title: "First",
      updated_at: "v1",
    }).title,
  ).toBe("Second");

  title.update("Mine", NEVER);
  title.receive({ title: "Theirs", updated_at: "v3" });
  expect(title.getSnapshot()).toEqual({ state: "saving", title: "Mine" });
});

test("a rename from elsewhere shows, even if it is heard before the answer to an earlier one", async () => {
  const server = createServer("Lisbon");
  const { send } = server;
  server.send = async (rename) => {
    const answer = await send(rename);
    // The answer is on its way back when somebody else renames the page.
    server.rename("Trip to Lisbon in May");
    title.receive({ title: server.title, updated_at: "v3" });
    return answer;
  };
  const title = openTab(server).open();
  title.update("Trip to Lisbon", NEVER);
  await title.flush();
  expect(title.getSnapshot()).toEqual(saved("Trip to Lisbon in May"));
  expect(server.sent).toEqual(["Trip to Lisbon"]);
});

test("giving up a title shows the one that somebody else saved meanwhile", async () => {
  const server = createServer("Lisbon");
  const title = openTab(server).open();
  server.offline = true;
  title.update("Trip to Lisbon", NEVER);
  await title.flush();
  title.receive({ title: "Porto", updated_at: "v2" });
  expect(title.getSnapshot()).toEqual({
    state: "failed",
    title: "Trip to Lisbon",
  });
  title.drop();
  expect(title.getSnapshot()).toEqual(saved("Porto"));
});

test("a title is only in this tab if the device can't keep it", () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("The quota has been exceeded.");
  });
  const { open, titles } = openTab(createServer("First"));
  open().update("Second", NEVER);
  expect(titles.hasOnlyHere()).toBe(true);
});

test("signing out forgets the titles on the device and in the tab", async () => {
  const { open, titles } = openTab(createServer("First"));
  const title = open();
  title.update("Second", NEVER);
  titles.storage.clear();
  expect(title.getSnapshot()).toEqual(saved("First"));
  expect(titles.storage.count()).toBe(0);
});

test("signing out while another tab takes titles over leaves nothing on the device", async () => {
  const before = openTab(createServer("First"));
  before.open().update("Second", NEVER);
  before.close();
  let answer = () => {};
  const tab: Tab = {
    announceCleared: () => {},
    close: () => {},
    id: "new",
    onCleared: () => {},
    onClosed: () => () => {},
    opened: Promise.resolve(),
    others: () =>
      new Promise((resolve) => {
        answer = () => resolve(new Set());
      }),
  };
  const others = vi.spyOn(tab, "others");
  const storage = keptTitles("ada", { tab });
  const taking = storage.take();
  await vi.waitFor(() => expect(others).toHaveBeenCalled());
  before.titles.storage.clear();
  answer();
  await expect(taking).resolves.toEqual([]);
  expect(storage.count()).toBe(0);
});
