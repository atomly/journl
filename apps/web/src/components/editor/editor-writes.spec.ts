import { describe, expect, test, vi } from "vitest";
import { EditorWrites, saveProblem, type WriteStatus } from "./editor-writes";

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
      kept: false,
      kind: "offline",
      unsaved: true,
      write: conflict,
    });
  });

  test("says offline edits are kept only if every unsaved one is", () => {
    const kept = write({ busy: true, kept: true, status: "offline" });
    const title = write({ busy: true, id: "title:1", status: "failed" });
    expect(saveProblem([kept], false)?.kept).toBe(true);
    expect(saveProblem([kept, title], false)?.kept).toBe(false);
    expect(saveProblem([write({ kept: false })], false)?.kept).toBe(false);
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

  test("is about unsaved edits before anything else of its kind", () => {
    const viewed = write({ id: "a", status: "conflict" });
    const seen = write({
      busy: true,
      id: "b",
      minimized: true,
      status: "conflict",
    });
    const unseen = write({ busy: true, id: "c", status: "conflict" });
    expect(saveProblem([viewed, seen], true)?.write).toBe(seen);
    expect(saveProblem([viewed, seen, unseen], true)?.write).toBe(unseen);
  });
});

test("a closed dialog stays closed until there is a new problem", () => {
  const writes = new EditorWrites();
  const changed = vi.fn();
  writes.subscribe(changed);
  const paused = write({ busy: true, issue: "Too old", status: "conflict" });
  writes.track(paused);
  writes.minimize(paused.id, true);
  // The session reports the same state again after every change.
  writes.track({ ...paused });
  expect(writes.getSnapshot()).toMatchObject([{ minimized: true }]);
  expect(changed).toHaveBeenCalledTimes(2);

  writes.track({ ...paused, issue: "No longer available" });
  expect(writes.getSnapshot()[0]?.minimized).toBeUndefined();
});
