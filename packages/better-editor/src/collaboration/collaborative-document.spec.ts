import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { connectDocument } from "../testing/connected-documents";
import { type DocumentOperation, testDocument } from "../testing/contract";
import { createDevice } from "../testing/memory-storage";
import { tableCells } from "../testing/table";
import {
  createCollaborativeDocument,
  saveStateOf,
  sendUnsentEdits,
} from "./collaborative-document";
import type { DocumentSnapshot, DocumentTransport } from "./document-transport";
import type { EditStorage } from "./edit-storage";
import { readEdit, saveEdit } from "./save-edit";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const say = (id: string, content: string): DocumentOperation => ({
  data: { content, type: "paragraph" },
  id,
  type: "update",
});
const moveAfter = (id: string, afterId: string): DocumentOperation => ({
  afterId,
  id,
  parentId: null,
  type: "move",
});
const insertAfter = (
  afterId: string,
  id: string,
  content: string,
): DocumentOperation => ({
  afterId,
  block: { content, id, type: "paragraph" },
  parentId: null,
  type: "insert",
});

const table = (id: string, ...rows: string[][]): DocumentOperation => ({
  data: {
    content: {
      rows: rows.map((cells) => ({ cells: tableCells(...cells) })),
      type: "tableContent",
    },
    type: "table",
  },
  id,
  type: "update",
});

const open = (
  snapshot: DocumentSnapshot,
  transport: DocumentTransport,
  storage?: EditStorage,
) =>
  createCollaborativeDocument({
    definition: testDocument,
    snapshot,
    storage,
    transport,
  });

const texts = (document: { blocks(): readonly { content?: unknown }[] }) =>
  document
    .blocks()
    .map(({ content }) =>
      Array.isArray(content)
        ? content.map((run) => run.text ?? "").join("")
        : content,
    );

const settle = () => vi.advanceTimersByTimeAsync(60_000);

function setUp(...ids: string[]) {
  const connected = connectDocument(...(ids.length ? ids : ["a", "b", "c"]));
  /** What anyone sees who opens the document now. */
  const saved = async () =>
    texts(
      open(await connected.server.load("note"), connected.connect().transport),
    );
  /** Someone else, on another device. */
  const someone = async () => {
    const document = open(
      await connected.server.load("note"),
      connected.connect().transport,
    );
    return async (...operations: DocumentOperation[]) => {
      document.edit(operations);
      await document.saveNow();
    };
  };
  return { ...connected, saved, someone };
}

describe("saving", () => {
  test("an edit shows at once, and reaches the server and other tabs", async () => {
    const { connect, saved, snapshot } = setUp();
    const mine = open(snapshot, connect().transport);
    const theirs = open(snapshot, connect().transport);
    mine.sync();
    theirs.sync();

    expect(mine.edit([say("a", "Hello")])).toBe(true);
    expect(texts(mine)).toEqual(["Hello", "b", "c"]);
    expect(mine.edit([say("a", "Hello")])).toBe(false);

    await settle();
    expect(await saved()).toEqual(["Hello", "b", "c"]);
    expect(texts(theirs)).toEqual(["Hello", "b", "c"]);
  });

  test("someone who never pauses still saves, a few keys at a time", async () => {
    const { connect, saved, snapshot } = setUp();
    const { network, transport } = connect(20);
    const mine = open(snapshot, transport);
    mine.sync();
    await settle();

    for (let key = 1; key <= 40; key++) {
      mine.edit([say("a", "x".repeat(key))]);
      await vi.advanceTimersByTimeAsync(50);
    }

    const [text = ""] = await saved();
    expect(String(text).length).toBeGreaterThan(30);
    expect(network.commits).toBeGreaterThan(5);
    expect(network.commits).toBeLessThan(25);
  });

  test("small edits by others arrive without a request, and a gap costs one", async () => {
    const { connect, snapshot, someone } = setUp();
    const { network, transport } = connect();
    const mine = open(snapshot, transport);
    mine.sync();
    await settle();
    const edit = await someone();

    await edit(say("b", "One"));
    await edit(say("b", "Two"));
    expect(texts(mine)).toEqual(["a", "Two", "c"]);
    expect(network.reads).toBe(0);

    network.online = false;
    await edit(say("b", "Three"));
    await edit(say("c", "Four"));
    network.online = true;
    await edit(say("a", "Five"));
    await settle();
    expect(texts(mine)).toEqual(["Five", "Three", "Four"]);
    expect(network.reads).toBe(1);
  });

  test("a document without events reads the latest version when it starts", async () => {
    const { connect, snapshot, someone } = setUp();
    await (await someone())(say("b", "Newer"));
    const { subscribe: _, ...transport } = connect().transport;
    const mine = open(snapshot, transport);
    mine.sync();
    await settle();
    expect(texts(mine)).toEqual(["a", "Newer", "c"]);
  });

  test("a save by someone else shows, even if it is heard before the answer to an earlier read", async () => {
    const { connect, snapshot, someone } = setUp();
    const edit = await someone();
    const { drop, transport } = connect();
    let reads = 0;
    const mine = open(snapshot, {
      ...transport,
      async read(...asked) {
        const answer = await transport.read(...asked);
        // The answer is on its way back when someone else saves.
        if (!reads++) await edit(say("b", "Newer"));
        return answer;
      },
    });
    mine.sync();
    await settle();
    drop();
    await settle();
    expect(texts(mine)).toEqual(["a", "Newer", "c"]);
    expect(reads).toBe(2);
  });

  test("a dropped connection asks once if the note is still there", async () => {
    const { connect, snapshot } = setUp();
    const { drop, network, reconnect, transport } = connect();
    const storage = createDevice().openTab();
    open(snapshot, transport, storage).sync();
    await settle();
    expect(network.reads).toBe(0);
    drop();
    await settle();
    expect(network.reads).toBe(1);
    expect(saveStateOf(storage).error).toBeUndefined();

    await reconnect();
    network.refuse = "missing";
    drop();
    await settle();
    expect(network.reads).toBe(2);
    expect(saveStateOf(storage).error).toMatchObject({ kind: "missing" });
  });

  test("edits made before a view closes are still sent", async () => {
    const { connect, saved, snapshot } = setUp();
    const mine = open(snapshot, connect().transport);
    const stop = mine.sync();
    mine.edit([say("a", "Last words")]);
    stop();
    await settle();
    expect(await saved()).toEqual(["Last words", "b", "c"]);
  });

  test("saveNow waits for every edit, and rejects if one could not be saved", async () => {
    const { connect, saved, snapshot } = setUp();
    const { network, transport } = connect(100);
    const mine = open(snapshot, transport);
    await mine.saveNow();

    mine.edit([say("a", "Mine")]);
    network.online = false;
    const failed = expect(mine.saveNow()).rejects.toMatchObject({
      cause: { message: "Failed to fetch" },
      kind: "unreachable",
    });
    await vi.advanceTimersByTimeAsync(1000);
    await failed;

    network.online = true;
    const done = mine.saveNow();
    await vi.advanceTimersByTimeAsync(50);
    mine.edit([say("b", "During the request")]);
    await vi.advanceTimersByTimeAsync(1000);
    await done;
    expect(await saved()).toEqual(["Mine", "During the request", "c"]);
  });
});

describe("merging", () => {
  test.each([0, 5, 100])(
    "text typed offline survives a move and %i more saves",
    async (saves) => {
      const { connect, saved, snapshot, someone } = setUp();
      const { network, reconnect, transport } = connect();
      const mine = open(snapshot, transport);
      mine.sync();
      await settle();
      network.online = false;
      mine.edit([say("a", "Written on a train")]);

      const edit = await someone();
      await edit(moveAfter("a", "c"));
      for (let save = 1; save <= saves; save++)
        await edit(say("b", `Save ${save}`));
      await reconnect();
      await settle();

      expect(await saved()).toEqual([
        saves ? `Save ${saves}` : "b",
        "c",
        "Written on a train",
      ]);
      expect(texts(mine)).toEqual(await saved());
    },
  );

  test("typing through a move by someone else keeps every letter", async () => {
    const { connect, saved, snapshot, someone } = setUp();
    const mine = open(snapshot, connect(80).transport);
    mine.sync();
    const edit = await someone();
    const written = "every letter of this sentence";
    for (let key = 1; key <= written.length; key++) {
      mine.edit([say("a", written.slice(0, key))]);
      await vi.advanceTimersByTimeAsync(30);
      if (key % 9 === 0) await edit(moveAfter("a", key % 2 ? "c" : "b"));
    }
    await settle();
    expect(texts(mine).filter((text) => text === written)).toHaveLength(1);
    expect(texts(mine)).toHaveLength(3);
    expect(texts(mine)).toEqual(await saved());
  });

  test("an edit that cannot be merged is kept on screen, and saving pauses", async () => {
    const { connect, server, someone } = setUp();
    await (await someone())(table("a", ["Name"], ["Ann"]));
    const { network, reconnect, transport } = connect();
    const storage = createDevice().openTab();
    const mine = open(await server.load("note"), transport, storage);
    mine.sync();
    await settle();

    network.online = false;
    mine.edit([
      table("a", ["Name"], ["Ann"], ["Ann Lee"]),
      say("b", "Also typed"),
    ]);
    await (await someone())(table("a", ["Name", "City"], ["Ann", "Rome"]));
    await reconnect();
    await settle();

    const { error, unsaved } = saveStateOf(storage);
    expect([error?.kind, unsaved]).toEqual(["refused", true]);
    expect(JSON.stringify(mine.blocks())).toContain("Ann Lee");
    expect(JSON.stringify(error?.blocks())).toContain("Also typed");
    const { state } = await server.load("note");
    const saved = open({ documentId: "note", revision: 0, state }, transport);
    expect(JSON.stringify(saved.blocks())).toContain("Rome");
    expect(JSON.stringify(saved.blocks())).not.toContain("Ann Lee");
  });

  test("a lost answer saves nothing twice, even after typing on and other saves", async () => {
    const { connect, saved, snapshot, someone } = setUp();
    const { network, transport } = connect();
    const mine = open(snapshot, transport);
    mine.sync();
    network.loseAnswers = 1;
    mine.edit([say("a", "one")]);
    await vi.advanceTimersByTimeAsync(150);
    mine.edit([say("a", "one two")]);
    const edit = await someone();
    await edit(moveAfter("a", "c"));
    await edit(say("b", "Theirs"));
    await settle();

    expect(await saved()).toEqual(["Theirs", "c", "one two"]);
    expect(texts(mine)).toEqual(await saved());
  });
});

describe("failures", () => {
  test("an interrupted save says so, and goes on by itself", async () => {
    const { connect, saved, snapshot } = setUp();
    const { network, reconnect, transport } = connect();
    const storage = createDevice().openTab();
    const mine = open(snapshot, transport, storage);
    mine.sync();
    network.online = false;
    mine.edit([say("a", "Later")]);
    expect(saveStateOf(storage)).toEqual({ unsaved: true });
    await vi.advanceTimersByTimeAsync(1000);
    expect(saveStateOf(storage)).toMatchObject({
      error: { documentId: "note", kind: "unreachable" },
      unsaved: true,
    });
    mine.edit([say("b", "Still typing")]);

    await reconnect();
    // Sooner than the next planned attempt.
    await vi.advanceTimersByTimeAsync(110);
    expect(saveStateOf(storage)).toEqual({ unsaved: false });
    expect(await saved()).toEqual(["Later", "Still typing", "c"]);
  });

  test.each(["refused", "missing", "outdated"] as const)(
    "a save that can never succeed is not tried again (%s)",
    async (kind) => {
      const { connect, saved, snapshot } = setUp();
      const { network, transport } = connect();
      const storage = createDevice().openTab();
      const mine = open(snapshot, transport, storage);
      mine.sync();
      network.refuse = kind;
      mine.edit([say("a", "Unsavable")]);
      await settle();
      mine.edit([say("b", "Typed after")]);
      await settle();

      expect(network.commits).toBe(1);
      const { error, unsaved } = saveStateOf(storage);
      expect(unsaved).toBe(true);
      expect(error?.kind).toBe(kind);
      expect(texts({ blocks: () => error?.blocks() ?? [] })).toEqual([
        "Unsavable",
        "Typed after",
        "c",
      ]);
      await expect(mine.saveNow()).rejects.toMatchObject({ kind });

      await error?.discard();
      expect(saveStateOf(storage)).toEqual({ unsaved: false });
      expect(await storage.count()).toBe(0);
      expect(() => mine.edit([say("c", "Lost")])).toThrow();

      network.refuse = undefined;
      const again = open(snapshot, transport, storage);
      again.sync();
      expect(texts(again)).toEqual(["a", "b", "c"]);
      again.edit([say("c", "Works again")]);
      await settle();
      expect(await saved()).toEqual(["a", "b", "Works again"]);
    },
  );

  test("after a discard, the document opens as it was last saved", async () => {
    const { connect, snapshot, someone } = setUp();
    const { network, transport } = connect();
    // A stream that other parts of the page use stays open. It announces the
    // latest revision once, and not again to someone who joins it.
    let joined = false;
    const shared: DocumentTransport = {
      ...transport,
      subscribe(documentId, listener) {
        if (!joined) {
          joined = true;
          return transport.subscribe?.(documentId, listener) ?? (() => {});
        }
        listener.connected(true);
        return () => {};
      },
    };
    const storage = createDevice().openTab();
    const mine = open(snapshot, shared, storage);
    mine.sync();
    mine.edit([say("a", "Saved")]);
    await settle();
    network.refuse = "refused";
    mine.edit([say("a", "Refused")]);
    await settle();
    await (await someone())(say("b", "Theirs"));
    await saveStateOf(storage).error?.discard();

    // The page still has the copy that it loaded with.
    const again = open(snapshot, shared, storage);
    expect(texts(again)).toEqual(["Saved", "b", "c"]);
    network.refuse = undefined;
    again.sync();
    await settle();
    expect(texts(again)).toEqual(["Saved", "Theirs", "c"]);
  });

  test("storage that fails does not stop a save", async () => {
    const { connect, saved, snapshot } = setUp();
    const broken = () => Promise.reject(new Error("QuotaExceededError"));
    const storage: EditStorage = {
      ...createDevice().openTab(),
      put: broken,
      remove: broken,
      take: broken,
    };
    const mine = open(snapshot, connect().transport, storage);
    mine.sync();
    mine.edit([say("a", "Only in memory")]);
    await settle();
    expect(await saved()).toEqual(["Only in memory", "b", "c"]);
    expect(saveStateOf(storage)).toEqual({ unsaved: false });
  });
});

describe("views of one document", () => {
  test("share edits, whichever opened first", async () => {
    const { connect, saved, snapshot } = setUp();
    const { network, reconnect, transport } = connect();
    network.online = false;
    const storage = createDevice().openTab();
    const row = open(snapshot, transport, storage);
    const page = open(snapshot, transport, storage);
    expect(texts(page)).toEqual(["a", "b", "c"]);
    const stop = row.sync();
    page.sync();
    row.edit([say("a", "In the feed")]);
    stop();
    expect(texts(page)).toEqual(["In the feed", "b", "c"]);
    page.edit([say("b", "On the page")]);
    await reconnect();
    await settle();
    expect(await saved()).toEqual(["In the feed", "On the page", "c"]);
  });

  test("show the newest snapshot any of them brings", async () => {
    const { connect, server, snapshot, someone } = setUp();
    const { transport } = connect();
    const storage = createDevice().openTab();
    const early = open(snapshot, transport, storage);
    expect(texts(early)).toEqual(["a", "b", "c"]);
    await (await someone())(say("a", "Newer"));

    const late = open(await server.load("note"), transport, storage);
    expect(texts(late)).toEqual(["Newer", "b", "c"]);
    expect(texts(early)).toEqual(["Newer", "b", "c"]);
    expect(texts(open(snapshot, transport, storage))).toEqual([
      "Newer",
      "b",
      "c",
    ]);
  });
});

test("a note that was closed a moment ago opens as it was, not as an older page had it", async () => {
  vi.useRealTimers();
  setFlagsFromString("--expose_gc");
  const collectGarbage: () => void = runInNewContext("gc");
  const { connect, snapshot } = setUp();
  const storage = createDevice().openTab();
  const { transport } = connect();
  await (async () => {
    const note = open(snapshot, transport, storage);
    note.edit([say("a", "Newer")]);
    await note.saveNow();
  })();
  // What nobody holds on to is gone after this.
  await new Promise((resolve) => setTimeout(resolve));
  collectGarbage();

  expect(texts(open(snapshot, transport, storage))).toEqual([
    "Newer",
    "b",
    "c",
  ]);
});

describe("edits kept on the device", () => {
  /** Type in a tab that cannot save, then close it. */
  async function leave(
    { connect, snapshot }: ReturnType<typeof setUp>,
    device: ReturnType<typeof createDevice>,
    ...batches: DocumentOperation[][]
  ) {
    const { network, transport } = connect();
    network.online = false;
    const { subscribe: _, ...offline } = transport;
    const tab = open(snapshot, offline, device.openTab());
    tab.sync();
    // What earlier tabs left shows before anyone can type.
    await vi.advanceTimersByTimeAsync(1);
    for (const batch of batches) {
      tab.edit(batch);
      // Long enough that the next batch becomes a write of its own.
      await vi.advanceTimersByTimeAsync(200);
    }
    device.closeTabs();
  }

  test("come back after a reload, before the server answers", async () => {
    const world = setUp();
    const device = createDevice();
    await leave(
      world,
      device,
      [say("a", "Typed")],
      [say("a", "Typed offline")],
    );
    expect(device.kept.size).toBe(1);

    const { network, reconnect, transport } = world.connect();
    network.online = false;
    const storage = device.openTab();
    const mine = open(world.snapshot, transport, storage);
    mine.sync();
    await vi.advanceTimersByTimeAsync(1);
    expect(texts(mine)).toEqual(["Typed offline", "b", "c"]);
    expect(saveStateOf(storage).unsaved).toBe(true);

    await reconnect();
    await settle();
    expect(await world.saved()).toEqual(["Typed offline", "b", "c"]);
    expect(device.kept.size).toBe(0);
  });

  test("merge after joining two lines, however much was saved since", async () => {
    const world = setUp();
    const device = createDevice();
    await leave(
      world,
      device,
      [say("a", "a and more")],
      [say("a", "a and moreb"), { id: "b", type: "remove" }],
    );
    const edit = await world.someone();
    await edit(moveAfter("a", "c"));
    for (let save = 0; save < 50; save++) await edit(say("c", `c${save}`));

    const mine = open(
      await world.server.load("note"),
      world.connect().transport,
      device.openTab(),
    );
    mine.sync();
    await settle();
    expect(await world.saved()).toEqual(["c49", "a and moreb"]);
    expect(texts(mine)).toEqual(await world.saved());
    expect(device.kept.size).toBe(0);
  });

  test("from two closed tabs both stay, with what is typed on top of them", async () => {
    const world = setUp();
    const device = createDevice();
    await leave(world, device, [say("a", "a first tab")]);
    await leave(world, device, [say("b", "b second tab")]);

    const { network, reconnect, transport } = world.connect();
    network.online = false;
    const mine = open(world.snapshot, transport, device.openTab());
    mine.sync();
    await vi.advanceTimersByTimeAsync(1);
    expect(texts(mine)).toEqual(["a first tab", "b second tab", "c"]);
    mine.edit([
      say("a", "a first tab, continued"),
      say("b", "b second tab, continued"),
    ]);
    await (await world.someone())(moveAfter("a", "c"));
    await reconnect();
    await settle();
    expect(await world.saved()).toEqual([
      "b second tab, continued",
      "c",
      "a first tab, continued",
    ]);
    expect(texts(mine)).toEqual(await world.saved());
    expect(device.kept.size).toBe(0);
  });

  test("survive closing a second tab that typed on top of them", async () => {
    const world = setUp();
    const device = createDevice();
    await leave(world, device, [say("a", "one")]);
    await leave(world, device, [say("a", "one two")]);
    const between = await world.someone();
    await between(moveAfter("a", "c"));
    const mine = open(
      await world.server.load("note"),
      world.connect().transport,
      device.openTab(),
    );
    mine.sync();
    await settle();
    expect(await world.saved()).toEqual(["b", "c", "one two"]);
    expect(texts(mine)).toEqual(await world.saved());
  });

  test("in a paragraph that somebody moved show once the server merged them", async () => {
    const world = setUp();
    const device = createDevice();
    await leave(world, device, [say("a", "a typed before the move")]);
    await (await world.someone())(moveAfter("a", "c"));

    const { network, reconnect, transport } = world.connect();
    network.online = false;
    const storage = device.openTab();
    const mine = open(await world.server.load("note"), transport, storage);
    mine.sync();
    await vi.advanceTimersByTimeAsync(1);
    expect(texts(mine)).toEqual(["b", "c", "a"]);
    expect(saveStateOf(storage).unsaved).toBe(true);
    mine.edit([say("b", "b typed meanwhile")]);

    await reconnect();
    await settle();
    expect(await world.saved()).toEqual([
      "b typed meanwhile",
      "c",
      "a typed before the move",
    ]);
    expect(texts(mine)).toEqual(await world.saved());
  });

  test("are saved once when two tabs restore them", async () => {
    const world = setUp();
    const device = createDevice();
    await leave(
      world,
      device,
      [say("a", "kept")],
      [insertAfter("a", "n", "new")],
    );
    await (await world.someone())(moveAfter("a", "c"));

    const latest = await world.server.load("note");
    const tabs = [0, 1].map(() =>
      open(
        latest,
        world.connect(30).transport,
        device.openTab({ locks: false }),
      ),
    );
    for (const tab of tabs) tab.sync();
    await settle();
    const saved = await world.saved();
    expect([...saved].sort()).toEqual(["b", "c", "kept", "new"]);
    for (const tab of tabs) expect(texts(tab)).toEqual(saved);
    expect(device.kept.size).toBe(0);
  });

  test("are not shown twice if the server had them all along", async () => {
    const world = setUp();
    const device = createDevice();
    const { network, transport } = world.connect();
    network.loseAnswers = Number.POSITIVE_INFINITY;
    const { subscribe: _, ...once } = transport;
    open(world.snapshot, once, device.openTab()).edit([say("a", "a saved")]);
    const [left] = device.kept.values();
    const edit = left?.edits.edits[0];
    if (!edit) throw new Error("Nothing was kept");
    const made = readEdit(edit);
    await saveEdit({
      commit: world.server.commit,
      definition: testDocument,
      documentId: "note",
      edit: made,
      saved: made.base,
    });
    device.closeTabs();
    await (await world.someone())(
      moveAfter("a", "c"),
      say("a", "a saved, then changed"),
    );

    const mine = open(
      await world.server.load("note"),
      world.connect().transport,
      device.openTab(),
    );
    mine.sync();
    await vi.advanceTimersByTimeAsync(1);
    expect(texts(mine)).toEqual(["b", "c", "a saved, then changed"]);
    await settle();
    expect(await world.saved()).toEqual(["b", "c", "a saved, then changed"]);
    expect(texts(mine)).toEqual(await world.saved());
  });

  test("that are damaged never keep a note from opening", async () => {
    const world = setUp();
    const device = createDevice();
    await leave(world, device, [say("a", "fine")]);
    const [left] = device.kept.values();
    if (!left?.edits.edits[0]) throw new Error("Nothing was kept");
    left.edits.edits[0].write.update = "AQHd";

    const storage = device.openTab();
    const mine = open(world.snapshot, world.connect().transport, storage);
    mine.sync();
    await settle();
    expect(texts(mine)).toEqual(["a", "b", "c"]);
    const { error } = saveStateOf(storage);
    expect(error?.kind).toBe("refused");
    await error?.discard();
    expect(device.kept.size).toBe(0);
  });

  test("are sent even if nobody opens the note again", async () => {
    const world = setUp();
    const device = createDevice();
    await leave(world, device, [say("a", "Forgotten")]);
    const storage = device.openTab();
    expect(await storage.count()).toBe(1);
    sendUnsentEdits({
      definition: testDocument,
      storage,
      transport: world.connect().transport,
    });
    await settle();
    expect(await world.saved()).toEqual(["Forgotten", "b", "c"]);
    expect(await storage.count()).toBe(0);
  });

  test("stay with a tab that is still open", async () => {
    const world = setUp();
    const device = createDevice();
    const { network, reconnect, transport } = world.connect();
    network.online = false;
    const first = open(world.snapshot, transport, device.openTab());
    first.sync();
    first.edit([say("a", "Intro")]);
    await vi.advanceTimersByTimeAsync(200);
    sendUnsentEdits({
      definition: testDocument,
      storage: device.openTab(),
      transport: world.connect().transport,
    });
    await settle();
    expect(await world.saved()).toEqual(["a", "b", "c"]);
    first.edit([say("a", "Intro and a second sentence")]);
    await reconnect();
    await settle();
    expect(await world.saved()).toEqual([
      "Intro and a second sentence",
      "b",
      "c",
    ]);
  });

  test("of a tab that is still closing show in the next one, with what is typed there", async () => {
    const world = setUp();
    const device = createDevice();
    const closing = device.openTab();
    const { subscribe: _, ...offline } = world.connect().transport;
    const before = open(
      world.snapshot,
      { ...offline, commit: () => Promise.reject(new Error("Offline")) },
      closing,
    );
    before.sync();
    before.edit([say("a", "Last words")]);
    await vi.advanceTimersByTimeAsync(200);

    const { network, reconnect, transport } = world.connect();
    const storage = device.openTab();
    const mine = open(world.snapshot, transport, storage);
    mine.sync();
    const stop = sendUnsentEdits({
      definition: testDocument,
      storage,
      transport,
    });
    await vi.advanceTimersByTimeAsync(1);
    // This one may have been sent already when the other tab is gone.
    network.online = false;
    mine.edit([say("b", "Next words")]);
    await vi.advanceTimersByTimeAsync(200);
    expect(texts(mine)).toEqual(["a", "Next words", "c"]);

    device.closeTab(closing);
    await reconnect();
    await settle();
    expect(texts(mine)).toEqual(["Last words", "Next words", "c"]);
    expect(await world.saved()).toEqual(["Last words", "Next words", "c"]);
    expect(await storage.count()).toBe(0);
    stop();
  });

  test("that fit neither the note nor what is typed now pause saving", async () => {
    const world = setUp();
    await (await world.someone())(table("a", ["Name"], ["Ann"]));
    const snapshot = await world.server.load("note");
    const device = createDevice();
    await leave({ ...world, snapshot }, device, [
      table("a", ["Name", "City"], ["Ann", "Rome"]),
    ]);

    const storage = device.openTab();
    const mine = open(snapshot, world.connect().transport, storage);
    mine.edit([table("a", ["Name"], ["Ann"], ["Ann Lee"])]);
    mine.sync();
    await settle();
    expect(saveStateOf(storage).error?.kind).toBe("refused");
    expect(JSON.stringify(mine.blocks())).toContain("Ann Lee");
  });

  describe("that the server refuses", () => {
    // A new row has no cell for a column that somebody else added.
    const typed = [
      table("a", ["Name"], ["Ann"], ["Ann Lee"]),
      say("b", "Also typed"),
    ];
    const changed = table("a", ["Name", "City"], ["Ann", "Rome"]);

    /** A note with a table that somebody changes after the tabs closed. */
    async function refuse(...tabs: DocumentOperation[][]) {
      const world = setUp();
      await (await world.someone())(table("a", ["Name"], ["Ann"]));
      const snapshot = await world.server.load("note");
      const device = createDevice();
      for (const operations of tabs) {
        const { transport } = world.connect();
        const tab = open(snapshot, transport, device.openTab());
        // Without `sync` nothing is sent.
        tab.edit(operations);
        await vi.advanceTimersByTimeAsync(1);
      }
      device.closeTabs();
      await (await world.someone())(changed);
      const storage = device.openTab();
      const openNote = async () => {
        const latest = await world.server.load("note");
        return open(latest, connection.transport, storage);
      };
      const connection = world.connect();
      return { ...world, connection, device, openNote, storage };
    }
    const read = (document: { blocks(): readonly unknown[] }) =>
      JSON.stringify(document.blocks());

    test("show the note as the closed tab had it, without changing it", async () => {
      const { openNote, saved, server, storage } = await refuse(typed);
      const before = await server.load("note");
      const mine = await openNote();
      mine.sync();
      await settle();

      expect(saveStateOf(storage).error?.kind).toBe("refused");
      expect(read(mine)).toContain("Ann Lee");
      expect(read(mine)).toContain("Also typed");
      // Not a mix of both versions of the table.
      expect(read(mine)).not.toContain("Rome");
      expect(await server.load("note")).toEqual(before);
      expect(await saved()).toContain("b");
    });

    test("are merged if they are only typing in a table that got a column", async () => {
      const { device, openNote, saved, storage } = await refuse([
        table("a", ["Name"], ["Ann Lee"]),
        say("b", "Also typed"),
      ]);
      const mine = await openNote();
      mine.sync();
      await settle();
      expect(saveStateOf(storage)).toEqual({ unsaved: false });
      expect(read(mine)).toContain("Ann Lee");
      expect(read(mine)).toContain("Rome");
      expect(await saved()).toContain("Also typed");
      expect(device.kept.size).toBe(0);
    });

    test("leave the saved note after a discard, ready to edit", async () => {
      const { device, openNote, saved, storage } = await refuse(typed);
      (await openNote()).sync();
      await settle();
      await saveStateOf(storage).error?.discard();

      const again = await openNote();
      again.sync();
      await vi.advanceTimersByTimeAsync(0);
      expect(saveStateOf(storage)).toEqual({ unsaved: false });
      expect(read(again)).toContain("Rome");
      expect(read(again)).not.toContain("Ann Lee");
      again.edit([say("c", "Edited")]);
      await settle();
      expect(await saved()).toContain("Edited");
      expect(saveStateOf(storage)).toEqual({ unsaved: false });
      expect(device.kept.size).toBe(0);
    });

    test("are shown one closed tab after the other", async () => {
      const { device, openNote, storage } = await refuse(typed, [
        table("a", ["Name"], ["Ann"], ["Ann Smith"]),
      ]);
      for (const name of ["Ann Lee", "Ann Smith"]) {
        const mine = await openNote();
        mine.sync();
        await settle();
        expect(read(mine)).toContain(name);
        await saveStateOf(storage).error?.discard();
      }
      expect(device.kept.size).toBe(0);
      const last = await openNote();
      last.sync();
      await settle();
      expect(read(last)).toContain("Rome");
      expect(saveStateOf(storage)).toEqual({ unsaved: false });
    });

    test("do not repeat what another closed tab saved before", async () => {
      const { openNote, saved, server, storage } = await refuse(
        [say("c", "Saved")],
        typed,
      );
      (await openNote()).sync();
      await settle();
      const before = await server.load("note");
      await saveStateOf(storage).error?.discard();

      // The server has the write already, so nothing is saved again.
      (await openNote()).sync();
      await settle();
      expect(await server.load("note")).toEqual(before);
      expect(await saved()).toContain("Saved");
      expect(saveStateOf(storage)).toEqual({ unsaved: false });
    });

    test("keep what was typed before the refusal, and send it after the discard", async () => {
      const { connection, device, openNote, saved, storage } =
        await refuse(typed);
      const mine = await openNote();
      connection.network.online = false;
      mine.sync();
      mine.edit([say("c", "Typed after opening")]);
      await vi.advanceTimersByTimeAsync(1);
      connection.network.online = true;
      await settle();
      expect(read(mine)).toContain("Ann Lee");
      expect(read(mine)).not.toContain("Typed after opening");

      await saveStateOf(storage).error?.discard();
      const again = await openNote();
      again.sync();
      await settle();
      expect(read(again)).toContain("Typed after opening");
      expect(await saved()).toContain("Typed after opening");
      expect(await saved()).not.toContain("Also typed");
      expect(saveStateOf(storage)).toEqual({ unsaved: false });
      expect(device.kept.size).toBe(0);
    });

    test("stay on screen with everything typed since, if the note opened without a connection", async () => {
      const world = setUp();
      await (await world.someone())(table("a", ["Name"], ["Ann"]));
      const snapshot = await world.server.load("note");
      const device = createDevice();
      await leave({ ...world, snapshot }, device, [typed[0] ?? changed]);

      const storage = device.openTab();
      const { network, transport } = world.connect();
      network.online = false;
      const mine = open(snapshot, transport, storage);
      mine.sync();
      await vi.advanceTimersByTimeAsync(1);
      for (const text of ["First", "First second", "First second third"]) {
        mine.edit([say("c", text)]);
        await settle();
      }
      await (await world.someone())(changed);
      const before = read(mine);
      network.online = true;
      await settle();
      expect(saveStateOf(storage).error?.kind).toBe("refused");
      expect(read(mine)).toBe(before);
      expect(before).toContain("Ann Lee");
      expect(before).toContain("First second third");

      await saveStateOf(storage).error?.discard();
      const again = open(await world.server.load("note"), transport, storage);
      again.sync();
      await settle();
      expect(texts(again).slice(1)).toEqual(["b", "First second third"]);
      expect(read(again)).toContain("Rome");
      expect(read(again)).not.toContain("Ann Lee");
      expect(await world.saved()).toContain("First second third");
      expect(saveStateOf(storage)).toEqual({ unsaved: false });
      expect(device.kept.size).toBe(0);
    });

    test("show typing in a row that was removed, whatever was typed after it", async () => {
      const world = setUp();
      await (await world.someone())(table("a", ["Name"], ["Ann"], ["Bob"]));
      const snapshot = await world.server.load("note");
      const device = createDevice();
      const { network, transport } = world.connect();
      network.online = false;
      const closed = open(snapshot, transport, device.openTab());
      closed.sync();
      closed.edit([table("a", ["Name"], ["Ann Lee"], ["Bob"])]);
      // The first edit was sent in vain, so the next one is kept beside it.
      await vi.advanceTimersByTimeAsync(2000);
      closed.edit([say("b", "Also typed")]);
      await vi.advanceTimersByTimeAsync(1);
      expect([...device.kept.values()][0]?.edits.edits).toHaveLength(2);
      device.closeTabs();
      await (await world.someone())(table("a", ["Name"], ["Bob"]));

      const storage = device.openTab();
      const latest = await world.server.load("note");
      const mine = open(latest, world.connect().transport, storage);
      mine.sync();
      await settle();
      expect(saveStateOf(storage).error?.kind).toBe("refused");
      expect(read(mine)).toContain("Ann Lee");
      expect(read(mine)).toContain("Also typed");
    });

    test("replace the screen only if they were not on it", async () => {
      const { connection, device, openNote, saved, storage } = await refuse(
        [say("c", "Shown")],
        typed,
      );
      connection.network.online = false;
      const mine = await openNote();
      mine.sync();
      await vi.advanceTimersByTimeAsync(1);
      expect(read(mine)).toContain("Shown");
      expect(read(mine)).not.toContain("Ann Lee");
      connection.network.online = true;
      await settle();
      expect(saveStateOf(storage).error?.kind).toBe("refused");
      expect(read(mine)).toContain("Ann Lee");
      expect(read(mine)).toContain("Also typed");

      await saveStateOf(storage).error?.discard();
      const again = await openNote();
      again.sync();
      await settle();
      expect(await saved()).toContain("Shown");
      expect(await saved()).not.toContain("Also typed");
      expect(saveStateOf(storage)).toEqual({ unsaved: false });
      expect(device.kept.size).toBe(0);
    });

    test("keep what was typed on top of them, with the paragraph it was typed in", async () => {
      const world = setUp();
      await (await world.someone())(table("a", ["Name"], ["Ann"]));
      const snapshot = await world.server.load("note");
      const device = createDevice();
      await leave({ ...world, snapshot }, device, typed);

      const storage = device.openTab();
      const { network, transport } = world.connect();
      network.online = false;
      const mine = open(snapshot, transport, storage);
      mine.sync();
      await vi.advanceTimersByTimeAsync(1);
      expect(texts(mine)).toContain("Also typed");
      mine.edit([say("b", "Also typed, later"), say("c", "Typed on top")]);
      await vi.advanceTimersByTimeAsync(1);
      await (await world.someone())(changed);
      network.online = true;
      await settle();
      expect(saveStateOf(storage).error?.kind).toBe("refused");
      expect(texts(mine)).toContain("Also typed, later");

      await saveStateOf(storage).error?.discard();
      const again = open(await world.server.load("note"), transport, storage);
      expect(saveStateOf(storage).unsaved).toBe(false);
      again.sync();
      await settle();
      expect(await world.saved()).toEqual([
        expect.objectContaining({ type: "tableContent" }),
        "Also typed, later",
        "Typed on top",
      ]);
      expect(read(again)).toContain("Rome");
      expect(read(again)).not.toContain("Ann Lee");
      expect(saveStateOf(storage)).toEqual({ unsaved: false });
      expect(device.kept.size).toBe(0);
    });
  });

  test("never hold up saving if the device does not answer", async () => {
    const { connect, saved, snapshot } = setUp();
    const storage: EditStorage = {
      ...createDevice().openTab(),
      put: () => new Promise(() => {}),
      take: () => new Promise(() => {}),
    };
    const mine = open(snapshot, connect().transport, storage);
    mine.sync();
    mine.edit([say("a", "Saved anyway")]);
    await settle();
    expect(await saved()).toEqual(["Saved anyway", "b", "c"]);
    expect(saveStateOf(storage)).toEqual({ unsaved: false });
  });

  test("are gone in every tab after they are cleared, and can be kept again", async () => {
    const world = setUp();
    const device = createDevice();
    const [here, there] = [device.openTab(), device.openTab()];
    const { network, transport } = world.connect();
    network.online = false;
    const [mine, other] = [here, there].map((storage) =>
      open(world.snapshot, transport, storage),
    );
    mine?.edit([say("a", "Private")]);
    other?.edit([say("b", "Also private")]);
    await vi.advanceTimersByTimeAsync(1);
    expect(await here.count()).toBe(1);
    expect(device.kept.size).toBe(2);

    await here.clear();
    await settle();
    expect(device.kept.size).toBe(0);
    expect(() => other?.edit([say("b", "Too late")])).toThrow();
    for (const storage of [here, there])
      expect(saveStateOf(storage)).toEqual({ unsaved: false });

    const next = open(world.snapshot, transport, here);
    expect(texts(next)).toEqual(["a", "b", "c"]);
    next.edit([say("c", "Kept again")]);
    await vi.advanceTimersByTimeAsync(1);
    expect(device.kept.size).toBe(1);
  });
});

// A seed always picks the same actions. The IDs of edits still differ.
test.each(Array.from({ length: 25 }, (_, index) => index + 1))(
  "random edits, reloads and lost answers never lose or repeat text, seed %i",
  play,
);

/** A tab whose requests can end halfway, whether or not they arrived. */
function closable(transport: DocumentTransport) {
  let isClosed = false;
  const never = () => new Promise<never>(() => {});
  const tab: DocumentTransport = {
    ...transport,
    commit: async (write) => {
      if (isClosed) return never();
      const receipt = await transport.commit(write);
      return isClosed ? never() : receipt;
    },
  };
  return {
    close: () => {
      isClosed = true;
    },
    tab,
  };
}

/** Three people edit one note for a while. Then everyone is online again. */
async function play(seed: number) {
  let next = seed * 7919;
  const random = (limit: number) => {
    next = (next * 48271) % 2147483647;
    return next % limit;
  };
  const world = setUp("a", "b", "c", "d");
  // Every letter is typed once, so counting it shows whether it was kept.
  let letter = 0x4e00;
  const typed = new Set<string>();
  let added = 0;

  async function arrive() {
    const device = createDevice();
    const { network, reconnect, transport } = world.connect(random(120));
    const visit = async () => {
      const { close, tab } = closable(transport);
      const document = open(
        await world.server.load("note"),
        tab,
        device.openTab(),
      );
      return { close, document, stop: document.sync() };
    };
    return { device, network, reconnect, tab: await visit(), visit };
  }
  const people = [await arrive(), await arrive(), await arrive()];

  for (let step = 0; step < 60; step++) {
    const person = people[random(people.length)];
    if (!person) continue;
    const { document } = person.tab;
    const blocks = document.blocks();
    const target = blocks[random(blocks.length)];
    const other = blocks[random(blocks.length)];
    const content = String(
      texts({ blocks: () => (target ? [target] : []) })[0] ?? "",
    );
    const action = random(12);
    if (target && action < 6) {
      const character = String.fromCharCode(letter++);
      const at = random(content.length + 1);
      typed.add(character);
      document.edit([
        say(target.id, content.slice(0, at) + character + content.slice(at)),
      ]);
    } else if (target && other && target !== other && action < 8)
      document.edit([moveAfter(target.id, other.id)]);
    else if (target && action === 8) {
      const character = String.fromCharCode(letter++);
      typed.add(character);
      document.edit([insertAfter(target.id, `new-${added++}`, character)]);
    } else if (action === 9) person.network.online = random(2) === 0;
    else if (action === 10) person.network.loseAnswers = 1 + random(2);
    else if (action === 11) {
      // Reload. Loading a page needs a connection.
      person.tab.stop();
      person.tab.close();
      person.device.closeTabs();
      person.network.online = true;
      person.tab = await person.visit();
    }
    await vi.advanceTimersByTimeAsync(random(260));
  }

  for (const person of people) {
    person.network.loseAnswers = 0;
    await person.reconnect();
  }
  await settle();
  const saved = await world.saved();
  const all = saved.join("");
  const wrong = [...typed].filter(
    (character) => all.split(character).length !== 2,
  );
  expect({ seed, wrong }).toEqual({ seed, wrong: [] });
  for (const { device, tab } of people) {
    expect({ seed, texts: texts(tab.document) }).toEqual({
      seed,
      texts: saved,
    });
    expect(device.kept.size).toBe(0);
  }
}
