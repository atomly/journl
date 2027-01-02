import { expect, test } from "vitest";
import {
  type DocumentSnapshot,
  type DocumentWrite,
  decodeBytes,
  encodeBytes,
} from "../collaboration/document-transport";
import { markEdit, snapshotOf } from "../engine/check-write";
import {
  mergeCollaborationUpdates,
  openReplica,
  seedCollaborationState,
} from "../engine/collaboration";
import {
  type DocumentOperation,
  parseBlock,
  testDocument,
} from "../testing/contract";
import { createMemoryDocuments } from "../testing/memory-documents";
import { createEditorServer } from "./editor-server";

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

function createSnapshot(documentId: string, ids: string[]): DocumentSnapshot {
  const blocks = ids.map((id) =>
    parseBlock({ content: id, id, type: "paragraph" }),
  );
  const state = seedCollaborationState({ blocks, definition: testDocument });
  return { documentId, revision: 0, state: encodeBytes(state) };
}

function setUp() {
  const snapshot = createSnapshot("note", ["a", "b", "c"]);
  const { changes, documents, values } = createMemoryDocuments(
    { definition: testDocument },
    snapshot,
  );
  /** Save an edit of `snapshot`. */
  const save = (...operations: DocumentOperation[]) =>
    documents.commit(edit(snapshot, ...operations));
  return { changes, documents, save, snapshot, values };
}

/** Edit a copy of `snapshot`, the way a browser tab does. */
function edit(
  { documentId, state }: DocumentSnapshot,
  ...operations: DocumentOperation[]
): DocumentWrite {
  const tab = openReplica({
    definition: testDocument,
    update: decodeBytes(state),
  });
  const update = tab.edit(operations);
  tab.destroy();
  if (!update) throw new Error("The operations changed nothing.");
  return {
    documentId,
    known: knownOf(state),
    update: encodeBytes(markEdit(update)),
  };
}

const knownOf = (state: string) => encodeBytes(snapshotOf(decodeBytes(state)));

/** What a reader sees after adding `updates` to its copy. */
function textOf(...states: (string | undefined)[]) {
  const copy = openReplica({
    definition: testDocument,
    update: mergeCollaborationUpdates(
      states.filter((state) => state !== undefined).map(decodeBytes),
    ),
  });
  const blocks = copy.blocks();
  copy.destroy();
  return blocks.map(({ content }) =>
    Array.isArray(content)
      ? content
          .map((run) =>
            typeof run === "object" && "text" in run ? run.text : "",
          )
          .join("")
      : content,
  );
}

test("saves an edit, and answers that the writer has everything", async () => {
  const { changes, documents, snapshot } = setUp();

  const receipt = await documents.commit(edit(snapshot, say("a", "Hello")));

  expect(receipt).toEqual({
    latest: { revision: 1 },
    saved: true,
  });
  const saved = await documents.load("note");
  expect(saved.revision).toBe(1);
  expect(textOf(saved.state)).toEqual(["Hello", "b", "c"]);
  expect(changes).toMatchObject([
    {
      blocks: [{ content: [{ text: "Hello" }] }, {}, {}],
      previousBlocks: [{ content: [{ text: "a" }] }, {}, {}],
    },
  ]);
});

test("answers with what the writer is missing, and nothing else", async () => {
  const { documents, save, snapshot } = setUp();
  await save(say("c", "Theirs"));
  const write = edit(snapshot, say("a", "Mine"));

  const { latest, saved } = await documents.commit(write);

  expect(saved).toBe(true);
  expect(latest.revision).toBe(2);
  expect(textOf(snapshot.state, write.update, latest.update)).toEqual([
    "Mine",
    "b",
    "Theirs",
  ]);
  expect(latest.update?.length).toBeLessThan(snapshot.state.length);
  const reader = await documents.read("note", knownOf(snapshot.state));
  expect(textOf(snapshot.state, reader.update)).toEqual([
    "Mine",
    "b",
    "Theirs",
  ]);
});

test("saves a repeated write once, and still brings its writer up to date", async () => {
  const { changes, documents, save, snapshot } = setUp();
  const write = edit(snapshot, say("a", "Once"));
  await documents.commit(write);
  await save(say("b", "Someone else"));

  const { latest, saved } = await documents.commit(write);

  expect(saved).toBe(true);
  expect(latest.revision).toBe(2);
  expect(textOf(snapshot.state, write.update, latest.update)).toEqual([
    "Once",
    "Someone else",
    "c",
  ]);
  expect(changes).toHaveLength(2);
});

test("stores nothing if somebody changed the same thing, and answers with what is missing", async () => {
  const { changes, documents, snapshot } = setUp();
  await documents.commit(edit(snapshot, moveAfter("a", "c")));
  // Typing after the move must not make the server forget it.
  await documents.commit(edit(await documents.load("note"), say("b", "b!")));

  const { latest, saved } = await documents.commit(
    edit(snapshot, say("a", "a, typed offline")),
  );

  expect(saved).toBe(false);
  expect(latest.revision).toBe(2);
  expect(textOf(snapshot.state, latest.update)).toEqual(["b!", "c", "a"]);
  expect(changes).toHaveLength(2);
});

test("keeps a block to type in if everybody together removed all of them", async () => {
  const { changes, documents, save, snapshot } = setUp();
  await save({ id: "a", type: "remove" }, { id: "b", type: "remove" });

  const receipt = await save({ id: "c", type: "remove" });

  expect(receipt).toMatchObject({ latest: { revision: 1 }, saved: false });
  expect(textOf(snapshot.state, receipt.latest.update)).toEqual(["c"]);
  expect((await documents.load("note")).revision).toBe(1);
  expect(changes).toHaveLength(1);
});

test("refuses what it can never save, and changes nothing", async () => {
  const { changes, documents, snapshot } = setUp();
  const write = edit(snapshot, say("a", "typed"));
  const damaged = encodeBytes(new Uint8Array([1, 2, 3]));
  const unsaved = openReplica({
    definition: testDocument,
    update: decodeBytes(snapshot.state),
  });
  unsaved.edit([say("a", "never saved")]);
  const other = { ...snapshot, state: encodeBytes(unsaved.snapshot()) };
  unsaved.destroy();

  for (const refused of [
    { ...write, update: damaged },
    { ...write, update: "not base64!" },
    { ...write, known: damaged },
    // It builds on something that was never saved here.
    edit(other, say("a", "never saved!")),
  ])
    await expect(
      documents.commit({ ...refused, documentId: "note" }),
    ).rejects.toMatchObject({ name: "DocumentError", reason: "refused" });

  await expect(documents.read("note", "not base64!")).rejects.toMatchObject({
    reason: "refused",
  });
  expect(await documents.load("note")).toEqual(snapshot);
  expect(changes).toEqual([]);
});

test("passes on that a document is missing", async () => {
  const { documents, snapshot } = setUp();
  const write = { ...edit(snapshot, say("a", "x")), documentId: "gone" };

  for (const attempt of [
    () => documents.read("gone", write.known),
    () => documents.commit(write),
    () => documents.open("gone"),
  ])
    await expect(attempt()).rejects.toMatchObject({ reason: "missing" });
});

test("edits that arrive together are all saved", async () => {
  const { documents, save } = setUp();

  await Promise.all(["a", "b", "c"].map((id) => save(say(id, `${id}!`))));

  const saved = await documents.load("note");
  expect(saved.revision).toBe(3);
  expect(textOf(saved.state)).toEqual(["a!", "b!", "c!"]);
});

test("an edit of the server merges with what people typed since it was opened", async () => {
  const { changes, documents, snapshot } = setUp();
  const editor = await documents.open("note");
  expect(editor.id).toBe("note");
  expect(editor.getBlocks().map(({ id }) => id)).toEqual(["a", "b", "c"]);
  await documents.commit(
    edit(snapshot, moveAfter("a", "c"), say("b", "Typed meanwhile")),
  );

  await editor.update([say("a", "Written by the agent")]);

  const merged = ["Typed meanwhile", "c", "Written by the agent"];
  expect(textOf((await documents.load("note")).state)).toEqual(merged);
  // It goes on from there.
  expect(editor.getBlocks().map(({ id }) => id)).toEqual(["b", "c", "a"]);
  await editor.update([say("c", "And again")]);
  expect(textOf((await documents.load("note")).state)).toEqual([
    "Typed meanwhile",
    "And again",
    "Written by the agent",
  ]);
  expect(changes).toHaveLength(3);
});

test("an edit of the server that changes nothing saves nothing", async () => {
  const { changes, documents } = setUp();

  await (await documents.open("note")).update([]);

  expect(changes).toEqual([]);
});

test("an edit of the server that doesn't fit throws, and changes nothing", async () => {
  const { changes, documents } = setUp();
  const editor = await documents.open("note");

  await expect(editor.update([say("gone", "Lost")])).rejects.toThrow();

  expect(changes).toEqual([]);
});

test("clearing a document on the server leaves a block to type in", async () => {
  const { documents } = setUp();
  const editor = await documents.open("note");

  await editor.update(["a", "b", "c"].map((id) => ({ id, type: "remove" })));

  expect(textOf((await documents.load("note")).state)).toEqual([""]);
});

test("nothing is saved if the app fails while it stores", async () => {
  const snapshot = createSnapshot("note", ["a"]);
  const { documents } = createMemoryDocuments(
    {
      afterMerge() {
        throw new Error("Stopped");
      },
      definition: testDocument,
    },
    snapshot,
  );
  const editor = await documents.open("note");

  await expect(editor.update([say("a", "Unwanted")])).rejects.toThrow(
    "Stopped",
  );

  expect(await documents.load("note")).toEqual(snapshot);
});

test("what nobody wrote yet starts with one block, the same everywhere", async () => {
  const { changes, documents, values } = setUp();
  values.set("new", null);
  const one = await documents.open("new");
  const two = await documents.open("new");
  const [start] = one.getBlocks();
  if (!start) throw new Error("There is no block to type in");
  expect(two.getBlocks()).toEqual([start]);

  await one.update([say(start.id, "First")]);
  await two.update([
    {
      afterId: start.id,
      block: parseBlock({ content: "Second", id: "two", type: "paragraph" }),
      parentId: null,
      type: "insert",
    },
  ]);

  expect(textOf((await documents.load("new")).state)).toEqual([
    "First",
    "Second",
  ]);
  // The app stored none of its blocks before.
  expect(changes[0]?.previousBlocks).toEqual([]);
});

test("open says with a status why there is nothing to edit", async () => {
  const { documents, values } = setUp();
  values.set("damaged", { revision: 3, state: "AQID" });

  await expect(documents.open("gone")).rejects.toMatchObject({ status: 404 });
  await expect(documents.open("damaged")).rejects.toMatchObject({
    status: 422,
  });
});

test("an app can say that it can't read what it stored", async () => {
  const unreadable = Object.assign(new Error("Old format"), { status: 422 });
  const server = createEditorServer({
    definition: testDocument,
    handlers: {
      authorize: async () => true,
      load: () => Promise.reject(unreadable),
      save: () => Promise.reject(unreadable),
    },
  });

  await expect(server.open("note", undefined)).rejects.toMatchObject({
    cause: unreadable,
    status: 422,
  });
});

/** Stored by the version before this server, on 2027-01-01. */
const STORED =
  "ARikz+nWCAAHAQRib2R5AxFiZXR0ZXJFZGl0b3JCbG9jawcApM/p1ggAAwdoZWFkaW5nBwCkz+nWCAEGBACkz+nWCAIEUGxhbigApM/p1ggBBXByb3BzAXYBBWxldmVsfQIoAKTP6dYIAAJpZAF3BXRpdGxlh6TP6dYIAAMRYmV0dGVyRWRpdG9yQmxvY2sBAKTP6dYICQEADCEApM/p1ggJAmlkAaikz+nWCBcBdwVpbnRyb0ekz+nWCAoDCXBhcmFncmFwaAcApM/p1ggZBgQApM/p1ggaCUZvciB0b2Rhecekz+nWCBmkz+nWCAoDFGJldHRlckVkaXRvckNoaWxkcmVuBwCkz+nWCCQDEWJldHRlckVkaXRvckJsb2NrBwCkz+nWCCUDDWNoZWNrTGlzdEl0ZW0HAKTP6dYIJgYEAKTP6dYIJwRCdXkghqTP6dYIKw5ib2xkLS1uRUk1ZDZ6TQJ7fYSkz+nWCCwEbWlsa4akz+nWCDAOYm9sZC0tbkVJNWQ2ek0EbnVsbCgApM/p1ggmBXByb3BzAXYBB2NoZWNrZWR4KACkz+nWCCUCaWQBdwR0YXNrAaTP6dYIAQoO";

test("a value that was stored before opens with everything in it", async () => {
  const { documents, values } = setUp();
  values.set("old", { revision: 7, state: STORED });

  const editor = await documents.open("old");

  expect(editor.getBlocks()).toMatchObject([
    { content: [{ text: "Plan" }], id: "title", props: { level: 2 } },
    {
      children: [
        {
          content: [{ text: "Buy " }, { styles: { bold: true }, text: "milk" }],
          id: "task",
          props: { checked: true },
        },
      ],
      content: [{ text: "For today" }],
      id: "intro",
    },
  ]);
  await editor.update([say("intro", "For tomorrow")]);
  expect(values.get("old")?.revision).toBe(8);
});
