import type { DocumentWrite } from "@acme/better-editor/collaboration/document-transport";
import { beforeEach, expect, test, vi } from "vitest";
import { maxWriteSize } from "~/documents/protocol";
import { documentSync } from "./document-sync";

const commit = vi.hoisted(() => vi.fn());
vi.mock("~/auth/recheck-session", () => ({ recheckSession: vi.fn() }));
vi.mock("~/trpc/react", () => ({
  createApiClient: () => ({ document: { commit: { mutate: commit } } }),
}));

beforeEach(() => void commit.mockReset());

const write: DocumentWrite = {
  base: 0,
  documentId: "note",
  id: "write",
  stateVector: "AA==",
  update: "AAA=",
};

test.each([
  ["PRECONDITION_FAILED", "outdated"],
  ["NOT_FOUND", "missing"],
  ["BAD_REQUEST", "refused"],
  ["PAYLOAD_TOO_LARGE", "refused"],
])("%s means that trying again cannot help: %s", async (code, reason) => {
  commit.mockRejectedValueOnce({ data: { code } });
  await expect(
    documentSync("ada").transport.commit(write),
  ).rejects.toMatchObject({ reason });
});

test("a save that is too large to send is refused, and not tried again", async () => {
  const half = "A".repeat(maxWriteSize / 2);
  await expect(
    documentSync("ada").transport.commit({
      ...write,
      baseState: half,
      update: half,
    }),
  ).rejects.toMatchObject({ reason: "refused" });
  expect(commit).not.toHaveBeenCalled();
});

test.each([
  ["a lost connection", new TypeError("Failed to fetch")],
  ["a busy server", { data: { code: "TIMEOUT" } }],
  // Signing in again saves the edits.
  ["an ended session", { data: { code: "UNAUTHORIZED" } }],
])("%s is passed on, so that the save is tried again", async (_, error) => {
  commit.mockRejectedValueOnce(error);
  await expect(documentSync("ada").transport.commit(write)).rejects.toBe(error);
});

test("a save of this tab is heard before the server announces it", async () => {
  const { follow, onSaved, transport } = documentSync("ada");
  const saved = vi.fn();
  const events = vi.fn();
  onSaved(saved);
  const stop = follow("note", events);

  const answer = (isSaved: boolean, revision: number) =>
    commit.mockResolvedValueOnce({
      latest: { revision },
      saved: isSaved,
    });
  answer(false, 3);
  await transport.commit(write);
  expect(saved).not.toHaveBeenCalled();
  answer(true, 4);
  await transport.commit(write);
  expect(saved.mock.calls).toEqual([["note"]]);
  expect(events.mock.calls).toEqual([
    [{ documentId: "note", revision: 4, type: "revision" }],
  ]);

  stop();
  answer(true, 5);
  await transport.commit(write);
  expect(events).toHaveBeenCalledOnce();
  expect(saved).toHaveBeenCalledTimes(2);
});
