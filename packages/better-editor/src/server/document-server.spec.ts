import { expect, test } from "vitest";
import {
  type DocumentSnapshot,
  type DocumentWrite,
  decodeBytes,
  encodeBytes,
} from "../collaboration/document-transport";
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
  return { ...createMemoryDocuments(testDocument, snapshot), snapshot };
}

/** Edit a copy of `snapshot`, the way a browser tab does. */
function edit(
  { documentId, revision, state }: DocumentSnapshot,
  ...operations: DocumentOperation[]
): DocumentWrite {
  const tab = openReplica({
    definition: testDocument,
    update: decodeBytes(state),
  });
  const stateVector = encodeBytes(tab.stateVector());
  const update = tab.edit(operations);
  tab.destroy();
  if (!update) throw new Error("The operations changed nothing.");
  return {
    base: revision,
    documentId,
    id: crypto.randomUUID(),
    stateVector,
    update: encodeBytes(update),
  };
}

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
      after: [{ content: [{ text: "Hello" }] }, {}, {}],
      before: [{ content: [{ text: "a" }] }, {}, {}],
    },
  ]);
  expect(textOf(snapshot.state, changes[0]?.update)).toEqual([
    "Hello",
    "b",
    "c",
  ]);
});

test("answers with what the writer is missing, and nothing else", async () => {
  const { documents, snapshot } = setUp();
  await documents.commit(edit(snapshot, say("c", "Theirs")));
  const mine = edit(snapshot, say("a", "Mine"));

  const { latest, saved } = await documents.commit(mine);

  expect(saved).toBe(true);
  expect(latest.revision).toBe(2);
  expect(textOf(snapshot.state, latest.update)).toEqual([
    "Mine",
    "b",
    "Theirs",
  ]);
  expect(latest.update?.length).toBeLessThan(snapshot.state.length);
  const reader = await documents.read("note", mine.stateVector);
  expect(textOf(snapshot.state, reader.update)).toEqual([
    "Mine",
    "b",
    "Theirs",
  ]);
});

test("saves a repeated write once, and still brings its writer up to date", async () => {
  const { changes, documents, snapshot } = setUp();
  const write = edit(snapshot, say("a", "Once"));
  await documents.commit(write);
  await documents.commit(edit(snapshot, say("b", "Someone else")));

  const { latest, saved } = await documents.commit(write);

  expect(saved).toBe(true);
  expect(latest.revision).toBe(2);
  expect(textOf(snapshot.state, latest.update)).toEqual([
    "Once",
    "Someone else",
    "c",
  ]);
  expect(changes).toHaveLength(2);
});

test("asks for the base of an edit in a block that moved, then keeps its text", async () => {
  const { changes, documents, snapshot } = setUp();
  await documents.commit(edit(snapshot, moveAfter("a", "c")));
  // Typing after the move must not make the server forget it.
  await documents.commit(edit(await documents.load("note"), say("b", "b!")));
  const late = edit(snapshot, say("a", "a, typed offline"));

  const asked = await documents.commit(late);
  expect(asked).toEqual({
    latest: { revision: 2 },
    saved: false,
  });
  expect(changes).toHaveLength(2);

  const { latest, saved } = await documents.commit({
    ...late,
    baseState: snapshot.state,
  });
  expect(saved).toBe(true);
  expect(textOf(snapshot.state, latest.update)).toEqual([
    "b!",
    "c",
    "a, typed offline",
  ]);
});

test("does not ask for a base when others only typed or added blocks", async () => {
  const { documents, snapshot } = setUp();
  await documents.commit(
    edit(snapshot, say("a", "a!"), {
      afterId: "a",
      block: parseBlock({ content: "new", id: "new", type: "paragraph" }),
      parentId: null,
      type: "insert",
    }),
  );

  const { saved } = await documents.commit(edit(snapshot, say("c", "late")));

  expect(saved).toBe(true);
  expect(textOf((await documents.load("note")).state)).toEqual([
    "a!",
    "new",
    "b",
    "late",
  ]);
});

test("refuses what it can never save, and changes nothing", async () => {
  const { changes, documents, snapshot } = setUp();
  await documents.commit(edit(snapshot, moveAfter("a", "c")));
  const before = await documents.load("note");
  const late = edit(snapshot, say("a", "late"));
  const damaged = encodeBytes(new Uint8Array([1, 2, 3]));
  const unsaved = openReplica({
    definition: testDocument,
    update: decodeBytes(snapshot.state),
  });
  unsaved.edit([say("b", "never saved")]);

  for (const write of [
    { ...late, base: 2 },
    { ...late, base: 1, update: damaged },
    { ...late, base: 1, update: "not base64!" },
    { ...late, baseState: damaged },
    { ...late, baseState: encodeBytes(unsaved.snapshot()) },
  ])
    await expect(documents.commit(write)).rejects.toMatchObject({
      name: "DocumentError",
      reason: "refused",
    });

  await expect(documents.read("note", "not base64!")).rejects.toMatchObject({
    reason: "refused",
  });
  expect(await documents.load("note")).toEqual(before);
  expect(changes).toHaveLength(1);
  unsaved.destroy();
});

test("passes on that a document is missing", async () => {
  const { documents, snapshot } = setUp();
  const write = { ...edit(snapshot, say("a", "x")), documentId: "gone" };

  for (const attempt of [
    () => documents.load("gone"),
    () => documents.read("gone", write.stateVector),
    () => documents.commit(write),
    () => documents.open("gone"),
  ])
    await expect(attempt()).rejects.toMatchObject({ reason: "missing" });
});

test("edits that arrive together are all saved", async () => {
  const { documents, snapshot } = setUp();

  await Promise.all(
    ["a", "b", "c"].map((id) =>
      documents.commit(edit(snapshot, say(id, `${id}!`))),
    ),
  );

  const saved = await documents.load("note");
  expect(saved.revision).toBe(3);
  expect(textOf(saved.state)).toEqual(["a!", "b!", "c!"]);
});

test("an agent's edits merge with what people typed since it read the document", async () => {
  const { changes, documents, snapshot } = setUp();
  const draft = await documents.open("note");
  expect(draft.blocks.map(({ id }) => id)).toEqual(["a", "b", "c"]);
  await documents.commit(
    edit(snapshot, moveAfter("a", "c"), say("b", "Typed meanwhile")),
  );
  const operations = [say("a", "Written by the agent")];

  const result = await draft.save(operations, { id: "run" });

  expect(result).toEqual({ changed: true, revision: 2 });
  expect(textOf((await documents.load("note")).state)).toEqual([
    "Typed meanwhile",
    "c",
    "Written by the agent",
  ]);
  // A run that is sent again after a lost answer must not write twice.
  expect(await draft.save(operations, { id: "run" })).toEqual(result);
  expect(changes).toHaveLength(2);
});

test("an agent that changes nothing saves nothing", async () => {
  const { changes, documents } = setUp();
  const draft = await documents.open("note");

  expect(await draft.save([])).toEqual({ changed: false, revision: 0 });
  expect(changes).toEqual([]);
});

test("an agent that clears the document leaves a block to type in", async () => {
  const { documents } = setUp();
  const draft = await documents.open("note");

  await draft.save(["a", "b", "c"].map((id) => ({ id, type: "remove" })));

  expect(textOf((await documents.load("note")).state)).toEqual([""]);
});

test("canceling an agent's save leaves the document as it was", async () => {
  const { changes, documents } = setUp();
  const draft = await documents.open("note");
  const canceled = new AbortController();
  canceled.abort(new Error("Stopped"));

  await expect(
    draft.save([say("a", "Unwanted")], { signal: canceled.signal }),
  ).rejects.toThrow("Stopped");
  expect(changes).toEqual([]);
});

test("an address can end with a slash", async () => {
  const { server } = setUp();
  const { GET, POST } = server.handlers({ authorize: async () => "ada" });
  const address = "https://notes.example/api/documents";
  const read = await POST(
    new Request(`${address}/read/`, {
      body: JSON.stringify({
        account: "ada",
        documentId: "note",
        stateVector: "AA==",
        version: server.version,
      }),
      headers: { "Content-Type": "application/json" },
      method: "POST",
    }),
  );
  expect(read.status).toBe(200);
  const events = await GET(new Request(`${address}/events/?document=note`));
  expect(events.status).toBe(200);
  await events.body?.cancel();
});
