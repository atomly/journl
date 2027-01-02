// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { testDocument } from "../testing/contract";
import { createDocumentSync } from "./document-sync";
import { MAX_WRITE_SIZE } from "./wire";

const server = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.stubGlobal("fetch", server);
});
afterEach(() => {
  vi.unstubAllGlobals();
  server.mockReset();
});

const open = () =>
  createDocumentSync({
    definition: testDocument,
    storageKey: "ada",
    url: "/api/editor",
  });
const write = {
  documentId: "note",
  known: "AA==",
  update: "AAA=",
};
const saved = (revision: number, isSaved = true) =>
  Response.json({ latest: { revision }, saved: isSaved });

test.each([
  ["outdated", 426],
  ["missing", 404],
  ["refused", 422],
])(
  "the answer %s means that trying again can't help",
  async (error, status) => {
    server.mockResolvedValue(Response.json({ error }, { status }));
    await expect(open().transport.commit(write)).rejects.toMatchObject({
      name: "DocumentError",
      reason: error,
    });
  },
);

test.each([
  ["a lost connection", () => Promise.reject(new TypeError("Failed to fetch"))],
  ["a broken server", async () => new Response("Oops", { status: 500 })],
  // After going back to an older version, the host answers for the app.
  ["a host without the app", async () => new Response("", { status: 404 })],
  ["a host with a limit", async () => new Response("", { status: 413 })],
  // Signing in again saves the edits.
  ["an ended session", async () => new Response(null, { status: 401 })],
])("%s is passed on, so that the save is tried again", async (_, answer) => {
  server.mockImplementation(answer);
  await expect(open().transport.commit(write)).rejects.not.toMatchObject({
    name: "DocumentError",
  });
});

test("a save that is too large to send is refused, and not tried again", async () => {
  const half = "A".repeat(MAX_WRITE_SIZE / 2);
  await expect(
    open().transport.commit({ ...write, known: half, update: `${half}AAAA` }),
  ).rejects.toMatchObject({ reason: "refused" });
  expect(server).not.toHaveBeenCalled();
});

test("a save of this tab is heard before the server announces it", async () => {
  const { follow, onSaved, transport } = open();
  const changed = vi.fn();
  const events = vi.fn();
  onSaved(changed);
  const stop = follow("note", events);

  server.mockResolvedValueOnce(saved(3, false));
  await transport.commit(write);
  expect(changed).not.toHaveBeenCalled();
  server.mockResolvedValueOnce(saved(4));
  await transport.commit(write);
  expect(changed.mock.calls).toEqual([["note"]]);
  expect(events.mock.calls).toEqual([
    [{ documentId: "note", revision: 4, type: "revision" }],
  ]);

  stop();
  server.mockResolvedValueOnce(saved(5));
  await transport.commit(write);
  expect(events).toHaveBeenCalledOnce();
  expect(changed).toHaveBeenCalledTimes(2);
});
