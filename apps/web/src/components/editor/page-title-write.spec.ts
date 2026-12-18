import { expect, test, vi } from "vitest";
import { EditorWrites } from "./editor-writes";
import { PageTitleWrite } from "./page-title-write";

const first = { title: "First", updated_at: "v1" };
const second = { title: "Second", updated_at: "v2" };

test("Back navigation uses the acknowledged title until a newer page arrives", async () => {
  const writes = new EditorWrites();
  const title = new PageTitleWrite(
    first,
    async () => second,
    async () => first,
    (current) => writes.trackTitle("page", current),
  );
  title.update("Second", 60_000);
  await title.flush();
  expect(writes.titleFor("page", first)).toEqual(second);
  const newer = { title: "Third", updated_at: "v3" };
  expect(writes.titleFor("page", newer)).toEqual(newer);
  expect(writes.getSnapshot().some((entry) => entry.busy)).toBe(false);
});

test("reverting while a rename is in flight drains the ambiguous write before reporting saved", async () => {
  const send = vi
    .fn()
    .mockRejectedValueOnce(new Error("lost response"))
    .mockResolvedValueOnce(second)
    .mockResolvedValueOnce({ ...first, updated_at: "v3" });
  const states: string[] = [];
  const title = new PageTitleWrite(
    first,
    send,
    async () => first,
    (write) => states.push(write.getSnapshot().state),
  );
  title.update("Second", 60_000);
  const pending = title.flush();
  title.update("First", 60_000);
  await pending;
  await title.retry();
  expect(send.mock.calls).toEqual([
    ["Second", first],
    ["Second", first],
    ["First", second],
  ]);
  expect(states.filter((s) => s === "saved")).toHaveLength(1);
  expect(title.getSnapshot()).toEqual({ state: "saved", title: "First" });
});

test("a competing rename is merged with the local one, without asking", async () => {
  const base = { title: "Trip notes", updated_at: "v1" };
  const renamed = { title: "Trip notes 2026", updated_at: "v2" };
  const send = vi
    .fn()
    .mockRejectedValueOnce({ data: { code: "CONFLICT" } })
    .mockImplementation(async (title: string) => ({ title, updated_at: "v3" }));
  const title = new PageTitleWrite(
    base,
    send,
    async () => renamed,
    () => {},
  );
  title.update("Paris trip notes", 60_000);
  await title.flush();
  expect(send.mock.calls).toEqual([
    ["Paris trip notes", base],
    ["Paris trip notes 2026", renamed],
  ]);
  expect(title.getSnapshot()).toEqual({
    state: "saved",
    title: "Paris trip notes 2026",
  });
});

test("typing during the merge is kept and saved next", async () => {
  const base = { title: "Trip notes", updated_at: "v1" };
  const renamed = { title: "Trip notes 2026", updated_at: "v2" };
  let release = () => {};
  const send = vi
    .fn()
    .mockRejectedValueOnce({ data: { code: "CONFLICT" } })
    .mockImplementation(async (title: string) => ({
      title,
      updated_at: title,
    }));
  const title = new PageTitleWrite(
    base,
    send,
    () =>
      new Promise((resolve) => {
        release = () => resolve(renamed);
      }),
    () => {},
  );
  title.update("Paris trip notes", 60_000);
  const saving = title.flush();
  await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
  title.update("Paris trip notes!", 60_000);
  release();
  await saving;
  expect(send.mock.calls.at(-1)?.[0]).toBe("Paris trip notes 2026!");
  expect(title.getSnapshot()).toEqual({
    state: "saved",
    title: "Paris trip notes 2026!",
  });
});

test("a body update advances the page version without losing a pending rename", async () => {
  const current = { ...first, updated_at: "body-version" };
  const send = vi
    .fn()
    .mockRejectedValueOnce({ data: { code: "CONFLICT" } })
    .mockResolvedValueOnce(second);
  const title = new PageTitleWrite(
    first,
    send,
    async () => current,
    () => {},
  );
  title.update("Second", 60_000);
  await title.flush();
  expect(send).toHaveBeenLastCalledWith("Second", current);
  expect(title.getSnapshot()).toEqual({ state: "saved", title: "Second" });
});

test("a retry recognizes a committed rename when the initial response was lost", async () => {
  const send = vi
    .fn()
    .mockRejectedValueOnce(new Error("offline"))
    .mockRejectedValue({ data: { code: "CONFLICT" } });
  const title = new PageTitleWrite(
    first,
    send,
    async () => second,
    () => {},
  );
  title.update("Second", 60_000);
  await title.flush();
  await title.retry();
  expect(title.getSnapshot()).toEqual({ state: "saved", title: "Second" });
});

test("a rename from another tab is shown unless a local title is waiting", async () => {
  const changed = vi.fn();
  const title = new PageTitleWrite(
    first,
    async () => second,
    async () => first,
    changed,
  );
  title.receive(first);
  expect(changed).not.toHaveBeenCalled();
  title.receive(second);
  expect(title.getSnapshot()).toEqual({ state: "saved", title: "Second" });
  expect(title.acknowledged).toEqual(second);
  // A repeated or delayed event cannot bring back an older title.
  title.receive(first);
  expect(title.getSnapshot().title).toBe("Second");

  title.update("Mine", 60_000);
  title.receive({ title: "Theirs", updated_at: "v3" });
  expect(title.getSnapshot()).toEqual({ state: "saving", title: "Mine" });
});

test("a title waits while the user is signed out and is saved once writes resume", async () => {
  const writes = new EditorWrites();
  const send = vi
    .fn()
    .mockRejectedValueOnce({ data: { code: "UNAUTHORIZED" } })
    .mockResolvedValueOnce(second);
  const title = new PageTitleWrite(
    first,
    send,
    async () => first,
    (current) => writes.trackTitle("page", current),
  );
  title.update("Second", 60_000);
  await title.flush();
  expect(writes.getSnapshot()).toMatchObject([
    { busy: true, status: "paused" },
  ]);
  // The sign-in dialog explains it, so the header has nothing to add.
  expect(writes.hasProblem()).toBe(false);

  writes.resume();
  await vi.waitFor(() => expect(title.getSnapshot().state).toBe("saved"));
  expect(writes.titleFor("page", first)).toEqual(second);
});
