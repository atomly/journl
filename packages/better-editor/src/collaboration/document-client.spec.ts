// @vitest-environment jsdom
import {
  afterEach,
  beforeEach,
  expect,
  onTestFinished,
  test,
  vi,
} from "vitest";
import { z } from "zod/v4";
import { testDocument } from "../testing/contract";
import { createDocumentClient, openDocuments } from "./document-client";
import { defineDocumentEvent, documentSaved } from "./document-event";
import { createDocumentSnapshot } from "./document-snapshot";
import { firstBlockId } from "./first-block-id";
import { MAX_WRITE_SIZE } from "./wire";

const documentId = "3f2b8c1e-9a4d-4e7f-b2c6-1d0e5a7f9b3c";
const href = "/notes/1";
const snapshot = createDocumentSnapshot({
  definition: testDocument,
  documentId,
});
const server = vi.fn<typeof fetch>();
/** The open connections of the tab, to send events on. */
let streams: { onmessage?(event: { data: string }): void; url: string }[] = [];
let accounts = 0;
const opened: { forget(): Promise<void> }[] = [];

beforeEach(() => {
  streams = [];
  vi.stubGlobal("fetch", server);
  vi.stubGlobal(
    "EventSource",
    class {
      constructor(readonly url: string) {
        streams.push(this);
      }
      addEventListener() {}
      close() {}
    },
  );
});
afterEach(async () => {
  // Edits that wait would be sent, or asked about, in the next test.
  await Promise.all(opened.splice(0).map((documents) => documents.forget()));
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  server.mockReset();
});

/** One account in one tab. This environment has no IndexedDB. */
function open() {
  const client = createDocumentClient({
    definition: testDocument,
    url: "/api/notes",
  });
  // The device belongs to all tests of this file.
  const documents = client[openDocuments](`ada ${accounts++}`);
  opened.push(documents);
  return documents;
}

type Opened = ReturnType<ReturnType<typeof open>["open"]>;
function type(document: Opened, content = "Typed") {
  document.edit([
    {
      data: { content, type: "paragraph" },
      id: firstBlockId(documentId),
      type: "update",
    },
  ]);
}

function typed(content?: string) {
  const documents = open();
  const document = documents.open(snapshot);
  type(document, content);
  return { document, documents };
}

const saved = (revision = 1) =>
  Response.json({ latest: { revision }, saved: true });

test.each([
  ["outdated", 412],
  ["missing", 404],
  ["refused", 400],
])("the answer %s stops saving, and keeps the edits", async (error, status) => {
  server.mockResolvedValue(Response.json({ error }, { status }));
  const { document, documents } = typed();
  documents.show(documentId, href)();
  await expect(document.saveNow()).rejects.toMatchObject({ kind: error });
  expect(documents.stoppedBy(documentId)).toBe(error);
  expect(documents.saveState()).toMatchObject({
    problem: { documentId, href, kind: error, unsaved: true },
    state: "saving",
  });
});

test.each([
  ["a lost connection", () => Promise.reject(new TypeError("Failed to fetch"))],
  ["a broken server", async () => new Response("Oops", { status: 500 })],
  // After going back to an older version, the host answers for the app.
  ["a host without the app", async () => new Response("", { status: 404 })],
  ["a host with a limit", async () => new Response("", { status: 413 })],
])("%s is tried again", async (_, answer) => {
  server.mockImplementationOnce(answer);
  server.mockImplementation(async () => saved());
  const { document, documents } = typed();
  await expect(document.saveNow()).rejects.toMatchObject({
    kind: "unreachable",
  });
  expect(documents.stoppedBy(documentId)).toBeUndefined();
  expect(documents.saveState().problem).toMatchObject({ kind: "offline" });
  await document.saveNow();
  expect(documents.saveState().problem).toBeUndefined();
});

test("an application can send the requests itself, and sees an ended session", async () => {
  const send = vi.fn(async () => new Response(null, { status: 401 }));
  const documents = createDocumentClient({
    definition: testDocument,
    fetch: send,
    url: "/api/notes",
  })[openDocuments](`ada ${accounts++}`);
  opened.push(documents);
  const document = documents.open(snapshot);
  type(document);
  await expect(document.saveNow()).rejects.toThrow();
  expect(send).toHaveBeenCalledWith("/api/notes/commit", expect.anything());
  expect(server).not.toHaveBeenCalled();
  // The edits wait until the account is back.
  expect(await documents.hasUnsaved()).toBe(true);
});

test("a save that is too large to send is refused, and not tried again", async () => {
  const { document } = typed("A".repeat(MAX_WRITE_SIZE));
  await expect(document.saveNow()).rejects.toMatchObject({ kind: "refused" });
  expect(server).not.toHaveBeenCalled();
});

test("a save of this tab is heard before the server announces it", async () => {
  server.mockImplementation(async () => saved());
  const { document, documents } = typed();
  const onSaved = vi.fn();
  const heard = vi.fn();
  documents.onSaved(onSaved);
  onTestFinished(documents.on(documentSaved, documentId, heard));
  await document.saveNow();
  expect(onSaved.mock.calls).toEqual([[documentId]]);
  expect(heard.mock.calls).toEqual([
    [expect.objectContaining({ revision: 1 })],
  ]);
});

test("events that this version does not know are ignored", async () => {
  const documents = open();
  const archived = defineDocumentEvent(
    "archived",
    z.object({ by: z.string() }),
  );
  const heard = vi.fn();
  onTestFinished(documents.on(archived, documentId, heard));
  await vi.waitFor(() => expect(streams).toHaveLength(1));
  const send = (event: object) =>
    streams[0]?.onmessage?.({ data: JSON.stringify({ documentId, ...event }) });
  send({ type: "from the future" });
  send({ type: "archived" });
  send({ by: "Grace", type: "archived" });
  expect(heard.mock.calls).toEqual([[{ by: "Grace" }]]);
});

test("the most urgent problem comes first, and saving hides none", async () => {
  const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  const { document, documents } = typed();
  const kind = () => documents.saveState().problem?.kind;
  const close = documents.show(documentId, href);
  expect(documents.saveState()).toEqual({ state: "saving" });

  server.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  await document.saveNow().catch(() => {});
  expect(kind()).toBe("offline");

  server.mockResolvedValueOnce(Response.json({ error: "refused" }));
  server.mockResolvedValueOnce(
    Response.json({ error: "refused" }, { status: 400 }),
  );
  await document.saveNow().catch(() => {});
  await document.saveNow().catch(() => {});
  expect(kind()).toBe("refused");

  online.mockReturnValue(false);
  expect(kind()).toBe("offline");
  // It stays read-only.
  expect(documents.stoppedBy(documentId)).toBe("refused");

  online.mockReturnValue(true);
  await documents.saveState().problem?.discard?.();
  expect(documents.saveState()).toEqual({ state: "saved" });
  close();
  expect(documents.saveState()).toMatchObject({ state: "nothing yet" });
});

test("signing out forgets edits", async () => {
  const { document, documents } = typed();
  expect(await documents.hasUnsaved()).toBe(true);
  await documents.forget();
  expect(await documents.hasUnsaved()).toBe(false);
  expect(() => document.edit([])).toThrow();
});

test("each account has its own documents", () => {
  const client = createDocumentClient({
    definition: testDocument,
    url: "/api/notes",
  });
  expect(client.for("ada")).toBe(client.for("ada"));
  expect(client.for("ada")).not.toBe(client.for("grace"));
});
