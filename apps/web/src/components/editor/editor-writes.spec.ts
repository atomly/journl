import { DocumentError } from "@acme/better-editor/collaboration/document-transport";
import { describe, expect, test, vi } from "vitest";
import { createTestDocumentSync } from "~/testing/document-sync";
import { EditorWrites, saveProblem, type WriteStatus } from "./editor-writes";

vi.mock("~/env", () => ({ env: {} }));

const NOTE = "3f2b8c1e-9a4d-4e7f-b2c6-1d0e5a7f9b3c";

function write(change: Partial<WriteStatus>): WriteStatus {
  return { busy: false, href: "/", id: "page:1", status: "ready", ...change };
}

describe("the problem shown in the header", () => {
  test("is absent while everything saves", () => {
    expect(saveProblem([], true)).toBeUndefined();
    expect(
      saveProblem([write({}), write({ busy: true, id: "page:2" })], true),
    ).toBeUndefined();
  });

  test("is the connection while the browser is offline", () => {
    const conflict = write({ busy: true, status: "conflict" });
    expect(saveProblem([conflict], false)).toEqual({
      kind: "offline",
      unsaved: true,
      write: conflict,
    });
  });

  test("is the most urgent one", () => {
    const offline = write({ id: "a", status: "offline" });
    const failed = write({ busy: true, id: "b", status: "failed" });
    const conflict = write({ id: "c", status: "conflict" });
    expect(saveProblem([offline, failed, conflict], true)?.write).toBe(
      conflict,
    );
    expect(saveProblem([offline, failed], true)?.write).toBe(failed);
    expect(saveProblem([offline], true)?.write).toBe(offline);
  });

  test("a view problem never hides a save failure or counts as an unsaved edit", () => {
    const unavailable = write({ id: "view:2", status: "unavailable" });
    const conflict = write({ busy: true, status: "conflict" });
    expect(saveProblem([unavailable], true)).toEqual({
      kind: "unavailable",
      unsaved: false,
      write: unavailable,
    });
    expect(saveProblem([unavailable, conflict], true)?.write).toBe(conflict);
  });

  test("is an unreadable entry while others are saved, but not when that fails", () => {
    const entry = write({ id: "view:1", status: "unreadable" });
    const view = write({ id: "view:2", status: "unavailable" });
    const saving = write({ busy: true, id: "documents" });
    const failed = write({ busy: true, id: "title:1", status: "failed" });
    const offline = write({ busy: true, id: "documents", status: "offline" });
    expect(saveProblem([entry], true)).toEqual({
      kind: "unreadable",
      unsaved: false,
      write: entry,
    });
    expect(saveProblem([entry, saving], true)).toEqual({
      kind: "unreadable",
      unsaved: true,
      write: entry,
    });
    expect(saveProblem([entry, failed], true)?.write).toBe(failed);
    expect(saveProblem([entry, offline], true)?.write).toBe(offline);
    expect(saveProblem([entry, view], true)?.write).toBe(view);
  });

  test("is about unsaved edits before anything else of its kind", () => {
    const viewed = write({ id: "a", status: "conflict" });
    const edited = write({ busy: true, id: "b", status: "conflict" });
    expect(saveProblem([viewed, edited], true)?.write).toBe(edited);
  });
});

test("a note that cannot be saved leads back to where it was open, and can be discarded", async () => {
  const documents = createTestDocumentSync();
  const writes = new EditorWrites("ada", documents.sync);
  const changed = vi.fn();
  writes.subscribe(changed);
  const close = writes.open(NOTE, "/w/home/pages/1");
  const note = documents.type(NOTE, "Not saved yet");
  expect(writes.getSnapshot().some((entry) => entry.busy)).toBe(true);
  expect(writes.hasProblem()).toBe(false);

  documents.failWith(new DocumentError("refused"));
  await expect(note.saveNow()).rejects.toThrow("refused");
  close();
  expect(changed).toHaveBeenCalled();
  const problem = saveProblem(writes.getSnapshot(), true);
  expect(problem).toMatchObject({
    kind: "conflict",
    unsaved: true,
    write: { href: "/w/home/pages/1" },
  });

  problem?.write?.discard?.();
  expect(writes.getSnapshot()).toEqual([]);
});

test.each([
  ["missing", "conflict"],
  ["outdated", "reload"],
] as const)("a note that is %s shows as %s", async (reason, kind) => {
  const documents = createTestDocumentSync();
  const writes = new EditorWrites("ada", documents.sync);
  documents.failWith(new DocumentError(reason));
  await expect(documents.type(NOTE, "Text").saveNow()).rejects.toThrow(reason);
  expect(saveProblem(writes.getSnapshot(), true)?.kind).toBe(kind);
});

test("a closed dialog stays closed until there is a new problem", () => {
  const writes = new EditorWrites("ada", createTestDocumentSync().sync);
  const unreadable = write({ issue: "Damaged", status: "unavailable" });
  const shown = () => {
    const problem = saveProblem(writes.getSnapshot(), true)?.write;
    return problem && !writes.isMinimized(problem);
  };
  writes.track(unreadable);
  expect(shown()).toBe(true);
  writes.minimize(unreadable, true);
  writes.track({ ...unreadable });
  expect(shown()).toBe(false);

  writes.track({ ...unreadable, issue: "No longer available" });
  expect(shown()).toBe(true);

  // Solved, and then the same problem again.
  writes.minimize({ ...unreadable, issue: "No longer available" }, true);
  writes.release(unreadable.id);
  expect(shown()).toBeUndefined();
  writes.track({ ...unreadable, issue: "No longer available" });
  expect(shown()).toBe(true);
});
