import {
  afterEach,
  beforeEach,
  expect,
  onTestFinished,
  test,
  vi,
} from "vitest";
import { createDocumentSnapshot } from "../collaboration/document-snapshot";
import {
  type DocumentSnapshot,
  decodeBytes,
  encodeBytes,
} from "../collaboration/document-transport";
import { documentVersion, readSaved, type Saved } from "../collaboration/wire";
import { snapshotOf } from "../engine/check-write";
import { openReplica } from "../engine/collaboration";
import type { Broker } from "../server";
import { parseBlock, testDocument } from "../testing/contract";
import { createMemoryDocuments } from "../testing/memory-documents";
import { toNextJsHandler } from ".";

const version = documentVersion(testDocument);
const ids = ["a", "b", "c"];

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/** One note on a server, and messages that a test delivers or loses. */
function setUp() {
  const snapshot = createDocumentSnapshot({
    blocks: ids.map((id) => parseBlock({ content: id, id, type: "paragraph" })),
    definition: testDocument,
    documentId: "note",
  });
  const sent: string[] = [];
  const publish = vi.fn<Broker["publish"]>(async (message) => {
    sent.push(message);
  });
  let listener: Parameters<Broker["subscribe"]>[0] | undefined;
  const broker: Broker = {
    publish,
    async subscribe(own) {
      listener = own;
      own.onConnect();
    },
  };
  const documents = createMemoryDocuments(
    { broker, definition: testDocument },
    snapshot,
  );
  const createContext = vi.fn<() => Promise<undefined | Response>>(
    async () => undefined,
  );
  const handler = toNextJsHandler(documents.server, { createContext });

  const post = (action: string, body: object, type = "application/json") =>
    handler.POST(
      new Request(`https://app.example/api/editor/${action}`, {
        body: JSON.stringify({ version, ...body }),
        headers: { "Content-Type": type },
        method: "POST",
      }),
    );

  /** Another tab that has the note open. */
  async function follow(...documentIds: string[]) {
    const closed = new AbortController();
    onTestFinished(() => closed.abort());
    const params = new URLSearchParams(
      documentIds.map((id) => ["document", id]),
    );
    const response = await handler.GET(
      new Request(`https://app.example/api/editor/changes?${params}`, {
        signal: closed.signal,
      }),
    );
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    const decoder = new TextDecoder();
    return {
      /** The next events, or undefined once the stream is closed. */
      async next(): Promise<Saved[] | undefined> {
        reader ??= response.body?.getReader();
        const { value } = (await reader?.read()) ?? {};
        return (
          value &&
          decoder
            .decode(value)
            .split("\n\n")
            .flatMap((line) => readSaved(line.replace("data: ", "")) ?? [])
        );
      },
      response,
    };
  }

  return {
    ...documents,
    createContext,
    /** The network between the servers delivers these. */
    deliver(...messages: (string | undefined)[]) {
      for (const message of messages) if (message) listener?.onMessage(message);
    },
    follow,
    handler,
    post,
    publish,
    reconnect: () => listener?.onConnect(),
    sent,
    snapshot,
  };
}

/** What a tab sends that typed in one block of its copy. */
function typed({ state }: DocumentSnapshot, id: string, text: string) {
  const tab = openReplica({
    definition: testDocument,
    update: decodeBytes(state),
  });
  const update = tab.edit([
    { data: { content: text, type: "paragraph" }, id, type: "update" },
  ]);
  tab.destroy();
  if (!update) throw new Error("Nothing was typed");
  return {
    documentId: "note",
    known: encodeBytes(snapshotOf(decodeBytes(state))),
    update: encodeBytes(update),
  };
}

const revision = (saved: number) => ({
  documentId: "note",
  revision: saved,
  type: "revision",
});

test("an edit is saved, and reaches another tab", async () => {
  const { deliver, documents, follow, post, sent, snapshot } = setUp();
  const other = await follow("note");
  expect(other.response.headers.get("Content-Type")).toContain("event-stream");
  expect(await other.next()).toEqual([revision(0)]);
  const write = typed(snapshot, "a", "Hello");

  const answer = await post("save", write);

  expect(await answer.json()).toEqual({ latest: { revision: 1 }, saved: true });
  deliver(...sent);
  expect(await other.next()).toEqual([
    { ...revision(1), update: write.update },
  ]);
  const read = await post("read", {
    documentId: "note",
    known: write.known,
  });
  expect(await read.json()).toMatchObject({ revision: 1 });
  expect((await documents.load("note")).revision).toBe(1);
});

test("another tab sees an edit whose server stopped between saving and announcing it", async () => {
  const { changes, deliver, follow, post, publish, sent, snapshot } = setUp();
  const other = await follow("note");
  await other.next();
  const write = typed(snapshot, "a", "Hello");
  publish.mockRejectedValueOnce(new Error("The server stopped"));
  await expect(post("save", write)).rejects.toThrow("The server stopped");
  expect(changes).toHaveLength(1);
  expect(sent).toEqual([]);

  // The tab got no answer, so it sends the edit again.
  const answer = await post("save", write);

  expect(await answer.json()).toMatchObject({
    latest: { revision: 1 },
    saved: true,
  });
  expect(changes).toHaveLength(1);
  deliver(...sent);
  // The other tab reads what is new, since nobody knows the edit alone.
  expect(await other.next()).toEqual([revision(1)]);
});

test("edits that are announced in the wrong order are never shown with a gap", async () => {
  const { deliver, documents, follow, post, sent, snapshot } = setUp();
  const other = await follow("note");
  await other.next();
  await post("save", typed(snapshot, "a", "One"));
  await post("save", typed(await documents.load("note"), "b", "Two"));
  const [one, two] = sent;

  deliver(two);
  expect(await other.next()).toEqual([revision(2)]);

  // The tab has read both by now, so the first one brings nothing.
  deliver(one);
  await post("save", typed(await documents.load("note"), "c", "Three"));
  deliver(sent[2]);
  expect(await other.next()).toEqual([readSaved(sent[2] ?? "")]);
});

test("edits that wait together are sent in order", async () => {
  const { deliver, documents, follow, post, sent, snapshot } = setUp();
  const other = await follow("note");
  await other.next();
  await post("save", typed(snapshot, "a", "One"));
  await post("save", typed(await documents.load("note"), "b", "Two"));

  deliver(...[...sent].reverse());

  expect(await other.next()).toEqual(sent.map(readSaved));
});

test("an announcement that never arrives is noticed with the next one", async () => {
  const { deliver, documents, follow, post, sent, snapshot } = setUp();
  const other = await follow("note");
  await other.next();
  await post("save", typed(snapshot, "a", "Lost"));
  await post("save", typed(await documents.load("note"), "b", "Arrives"));

  deliver(sent[1]);

  expect(await other.next()).toEqual([revision(2)]);
});

test("a server that lost its connection closes the streams, so that tabs look again", async () => {
  const { follow, post, reconnect, snapshot } = setUp();
  const other = await follow("note");
  await other.next();
  await post("save", typed(snapshot, "a", "Lost"));

  reconnect();

  expect(await other.next()).toBeUndefined();
  expect(await (await follow("note")).next()).toEqual([revision(1)]);
});

test("an edit of the server is announced again until it works", async () => {
  const { deliver, documents, follow, publish, sent } = setUp();
  const other = await follow("note");
  await other.next();
  const editor = await documents.open("note");
  publish.mockRejectedValueOnce(new Error("No connection"));

  const updated = editor.update([{ id: "a", type: "remove" }]);
  await vi.advanceTimersByTimeAsync(100);
  await updated;

  expect(publish).toHaveBeenCalledTimes(2);
  deliver(...sent);
  expect(await other.next()).toMatchObject([revision(1)]);
});

test("an edit of the server that can't be announced is saved, and doesn't throw", async () => {
  const log = vi.spyOn(console, "error").mockReturnValue();
  onTestFinished(() => log.mockRestore());
  const { documents, publish } = setUp();
  const editor = await documents.open("note");
  publish.mockRejectedValue(new Error("No connection"));

  const updated = editor.update([{ id: "a", type: "remove" }]);
  await vi.runAllTimersAsync();
  await updated;

  expect((await documents.load("note")).revision).toBe(1);
  expect(log).toHaveBeenCalledOnce();
});

test("an edit that is too large for a message is read instead", async () => {
  const { deliver, follow, post, sent, snapshot } = setUp();
  const other = await follow("note");
  await other.next();

  await post("save", typed(snapshot, "a", "long ".repeat(2000)));

  expect(Buffer.byteLength(sent[0] ?? "")).toBeLessThan(8000);
  deliver(...sent);
  expect(await other.next()).toEqual([revision(1)]);
});

test("without a broker, one server tells its own tabs", async () => {
  const snapshot = createDocumentSnapshot({
    blocks: [parseBlock({ content: "a", id: "a", type: "paragraph" })],
    definition: testDocument,
    documentId: "note",
  });
  const { documents, server } = createMemoryDocuments(
    { definition: testDocument },
    snapshot,
  );
  const handler = toNextJsHandler(server, {
    createContext: async () => undefined,
  });
  const closed = new AbortController();
  onTestFinished(() => closed.abort());
  const { body } = await handler.GET(
    new Request("https://app.example/api/editor/changes?document=note", {
      signal: closed.signal,
    }),
  );
  const reader = body?.getReader();
  await reader?.read();

  await documents.commit(typed(snapshot, "a", "Hello"));

  const { value } = (await reader?.read()) ?? {};
  expect(new TextDecoder().decode(value)).toContain('"revision":1');
});

test("a stream says that it lives, and asks for a new one before the host ends it", async () => {
  const { follow } = setUp();
  const other = await follow("note");
  await other.next();
  const text = async () => {
    const event = other.next();
    await vi.advanceTimersByTimeAsync(12_000);
    return event;
  };
  // A heartbeat has no news.
  for (let beat = 0; beat < 4; beat++) expect(await text()).toEqual([]);

  // The last event asks to connect again, and then it is closed.
  expect(await text()).toEqual([]);
  expect(await other.next()).toBeUndefined();
});

test("a stream ends when the tab may not have the note anymore", async () => {
  const signedOut = setUp();
  const first = await signedOut.follow("note");
  await first.next();
  signedOut.createContext.mockResolvedValue(
    new Response(null, { status: 401 }),
  );
  await signedOut.documents.commit(typed(signedOut.snapshot, "a", "Secret"));
  signedOut.deliver(...signedOut.sent);
  expect(await first.next()).toBeUndefined();

  const removed = setUp();
  const second = await removed.follow("note");
  await second.next();
  await removed.documents.commit(typed(removed.snapshot, "a", "Secret"));
  removed.values.delete("note");
  removed.deliver(...removed.sent);
  expect(await second.next()).toBeUndefined();
});

test("a stream leaves out what this tab can't have or nobody can read", async () => {
  const { follow, values } = setUp();
  values.set("new", null);

  const both = await follow("note", "gone", "new", "note");
  expect(await both.next()).toEqual([
    revision(0),
    { ...revision(0), documentId: "new" },
  ]);

  expect((await follow("gone")).response.status).toBe(404);
  expect((await follow()).response.status).toBe(422);
});

test("the answer of the app is sent as it is", async () => {
  const { createContext, follow, post, snapshot } = setUp();
  createContext.mockImplementation(
    async () => new Response("Sign in first", { status: 401 }),
  );

  for (const response of [
    await post("save", typed(snapshot, "a", "Hello")),
    (await follow("note")).response,
  ]) {
    expect(response.status).toBe(401);
    expect(await response.text()).toBe("Sign in first");
  }
});

test("a request that can never work says why", async () => {
  const { changes, post, snapshot } = setUp();
  const write = typed(snapshot, "a", "Hello");

  for (const [answer, status, error] of [
    [post("save", { ...write, version: "older" }), 426, "outdated"],
    [post("save-of-old", write), 426, "outdated"],
    [post("save", { ...write, documentId: "gone" }), 404, "missing"],
    [post("save", { ...write, update: "AQID" }), 422, "refused"],
    [post("save", { ...write, known: "AQID" }), 422, "refused"],
    // A form of another site can't send JSON.
    [post("save", write, "text/plain"), 422, "refused"],
  ] as const) {
    const response = await answer;
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error });
  }
  expect(changes).toEqual([]);
});

test("an address can end with a slash", async () => {
  const { post, snapshot } = setUp();

  const answer = await post("save/", typed(snapshot, "a", "Hello"));

  expect(answer.status).toBe(200);
});
