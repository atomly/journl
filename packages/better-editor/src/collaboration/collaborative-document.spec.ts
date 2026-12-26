import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { connectDocument } from "../testing/connected-documents";
import { type DocumentOperation, testDocument } from "../testing/contract";
import { createDevice } from "../testing/memory-storage";
import {
  createCollaborativeDocument,
  saveStateOf,
  sendUnsentEdits,
} from "./collaborative-document";
import type { DocumentSnapshot, DocumentTransport } from "./document-transport";
import type { EditStorage } from "./edit-storage";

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
      await document.flush();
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

  test("flush waits for every edit, and rejects if one could not be saved", async () => {
    const { connect, saved, snapshot } = setUp();
    const { network, transport } = connect(100);
    const mine = open(snapshot, transport);
    await mine.flush();

    mine.edit([say("a", "Mine")]);
    network.online = false;
    const failed = expect(mine.flush()).rejects.toThrow("Failed to fetch");
    await vi.advanceTimersByTimeAsync(1000);
    await failed;

    network.online = true;
    const done = mine.flush();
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
      await expect(mine.flush()).rejects.toMatchObject({ reason: kind });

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
    await note.flush();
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
    const write = left?.edits.edits[0]?.write;
    if (!write) throw new Error("Nothing was kept");
    await world.server.commit(write);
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
    await sendUnsentEdits({
      definition: testDocument,
      storage,
      transport: world.connect().transport,
    });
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
    await sendUnsentEdits({
      definition: testDocument,
      storage: device.openTab(),
      transport: world.connect().transport,
    });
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
