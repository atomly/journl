// @vitest-environment jsdom

import { afterEach, expect, test, vi } from "vitest";
import {
  type CollaborativeDocument,
  createCollaborativeDocument,
} from "../engine/collaboration";
import type { OperationOf } from "../spec/types";
import { parseBlock, testDocument } from "../testing/contract";
import { mergeWrite, WriteMergeError } from "./merge-write";
import {
  openCollaborationSession,
  type SessionEvents,
  type SessionStatus,
  type SessionUpdate,
  type SessionWrite,
} from "./session";

type Doc = CollaborativeDocument<typeof testDocument>;

/** Refused by the server. Retrying cannot help. */
class Refused extends Error {}

/**
 * A server that saves writes the way Journl's does: each write ID applies once,
 * late writes merge with `mergeWrite`, and only recent states are kept.
 */
function createServer(content: string[], { retained = 32 } = {}) {
  let state = createCollaborativeDocument({
    blocks: content.map((text, index) =>
      parseBlock({ content: text, id: `b${index}`, type: "paragraph" }),
    ),
    definition: testDocument,
  }).snapshot();
  let revision = 0;
  let structureRevision = 0;
  const states = new Map([[0, state]]);
  const receipts = new Map<string, number>();
  const listeners = new Set<SessionEvents>();
  const commits: SessionWrite[] = [];

  function save(next: Uint8Array, structural: boolean) {
    state = next;
    revision++;
    if (structural) structureRevision = revision;
    states.set(revision, state);
    states.delete(revision - retained);
  }

  async function saveWrite(write: SessionWrite) {
    commits.push(write);
    const repeated = receipts.get(write.id);
    if (repeated !== undefined) return { revision: repeated };
    for (;;) {
      const start = revision;
      let merged: Awaited<ReturnType<typeof mergeWrite<typeof testDocument>>>;
      try {
        merged = await mergeWrite({
          ancestor: () => states.get(write.base),
          definition: testDocument,
          resumes: write.resumes,
          stale: write.base < revision,
          state,
          structureChanged: write.base < structureRevision,
          update: write.update,
        });
      } catch (error) {
        if (error instanceof WriteMergeError) throw new Refused(error.reason);
        throw error;
      }
      // A peer saved while this merged. Merge again with what it saved.
      if (revision !== start) continue;
      const appliedAsSent = write.base === revision && !merged.repaired;
      save(merged.state, merged.structural);
      receipts.set(write.id, revision);
      return { appliedAsSent, revision };
    }
  }
  let queue: Promise<unknown> = Promise.resolve();

  function open() {
    return createCollaborativeDocument({
      definition: testDocument,
      update: state,
    });
  }

  return {
    async catchUp({
      revision: known,
      vector,
    }: {
      revision: number;
      vector?: Uint8Array;
    }): Promise<SessionUpdate> {
      if (known === revision)
        return { guardedRevision: structureRevision, revision };
      const saved = open();
      try {
        return {
          guardedRevision: structureRevision,
          revision,
          update: vector ? saved.updateSince(vector) : state,
        };
      } finally {
        saved.destroy();
      }
    },
    /** Saves one write at a time, like the row lock on Journl's server. */
    commit(write: SessionWrite) {
      const result = queue.then(() => saveWrite(write));
      queue = result.catch(() => {});
      return result;
    },
    commits,
    /** A copy of the saved state, as a feed or cache would hold it. */
    copy() {
      return { revision, snapshot: state };
    },
    /** Another writer saves an edit and the stream announces it. */
    peer(operations: OperationOf<typeof testDocument>[], structural = false) {
      const other = open();
      const before = other.stateVector();
      other.edit(operations);
      const update = other.updateSince(before);
      save(other.snapshot(), structural);
      other.destroy();
      const event: SessionUpdate = {
        guardedRevision: structureRevision,
        revision,
        update,
      };
      for (const listener of listeners) listener.revision(event);
    },
    get revision() {
      return revision;
    },
    subscribe(events: SessionEvents) {
      listeners.add(events);
      return () => listeners.delete(events);
    },
    /** Text of each saved block. */
    texts() {
      const saved = open();
      try {
        return texts(saved);
      } finally {
        saved.destroy();
      }
    },
  };
}

type Server = ReturnType<typeof createServer>;

function texts(doc: Doc) {
  return doc
    .blocks()
    .map((block) =>
      Array.isArray(block.content)
        ? block.content
            .map((item) =>
              typeof item === "string" ? item : "text" in item ? item.text : "",
            )
            .join("")
        : "",
    );
}

/** Replace the text of a block, as typing would. */
function type(doc: Doc, id: string, content: string) {
  doc.edit([{ data: { content, type: "paragraph" }, id, type: "update" }]);
}

/** A write typed on a saved copy, as a closed tab would have left it. */
function writeOn(server: Server, id: string, content: string): SessionWrite {
  const { revision, snapshot } = server.copy();
  const doc = createCollaborativeDocument({
    definition: testDocument,
    update: snapshot,
  });
  try {
    const before = doc.stateVector();
    type(doc, id, content);
    return {
      base: revision,
      id: crypto.randomUUID(),
      update: doc.updateSince(before),
    };
  } finally {
    doc.destroy();
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function open(
  server: Server,
  options: Partial<
    Parameters<typeof openCollaborationSession<typeof testDocument>>[0]
  > = {},
) {
  const statuses: SessionStatus[] = [];
  const reports: SessionWrite[][] = [];
  const shown: Doc[] = [];
  const session = openCollaborationSession({
    catchUp: server.catchUp,
    classifyError: (error) => (error instanceof Refused ? "blocked" : "retry"),
    commit: server.commit,
    definition: testDocument,
    onDocument: (doc) => shown.push(doc),
    onPending: (writes) => reports.push([...writes]),
    onStatus: (status) => statuses.push(status),
    subscribe: server.subscribe,
    ...options,
  });
  opened.push(session);
  return { reports, session, shown, statuses };
}

const opened: { close(): void }[] = [];

function setHidden(hidden: boolean) {
  Object.defineProperty(document, "hidden", {
    configurable: true,
    value: hidden,
  });
  document.dispatchEvent(new Event("visibilitychange"));
}

afterEach(() => {
  for (const session of opened.splice(0)) session.close();
  setHidden(false);
  vi.useRealTimers();
});

test("a saved copy can be edited at once, and its edits are sent after the first read", async () => {
  const server = createServer(["Intro", "Notes"]);
  const copy = server.copy();
  server.peer([
    {
      data: { content: "Intro from elsewhere", type: "paragraph" },
      id: "b0",
      type: "update",
    },
  ]);
  const read = deferred<void>();
  let reads = 0;
  vi.useFakeTimers();
  const { session, shown, statuses } = open(server, {
    async catchUp(request) {
      // The first read fails, as it would offline. The retry waits.
      if (!reads++) throw new Error("Offline");
      await read.promise;
      return server.catchUp(request);
    },
    initial: copy,
  });

  expect(statuses).toEqual(["local"]);
  expect(shown).toEqual([session.document]);
  type(session.document, "b1", "Typed before the read");
  // Longer than any batch window or retry, so the retry runs with the typed
  // edits waiting. Nothing is sent until a read says what is saved.
  await vi.advanceTimersByTimeAsync(60_000);
  expect(reads).toBe(2);
  expect(server.commits).toEqual([]);

  read.resolve();
  expect(await session.flush()).toBe(server.revision);
  expect(server.texts()).toEqual([
    "Intro from elsewhere",
    "Typed before the read",
  ]);
  expect(texts(session.document)).toEqual(server.texts());
  expect(statuses.at(-1)).toBe("ready");
});

test("restored writes show at once and save once, even one the server already has", async () => {
  const server = createServer(["Intro", "Notes"]);
  const copy = server.copy();
  const sent = writeOn(server, "b0", "Saved before the tab closed");
  const unsent = writeOn(server, "b1", "Never sent");
  // The first write reached the server, but its receipt was lost.
  await server.commit(sent);

  const { reports, session } = open(server, {
    initial: { ...copy, pending: [sent, unsent] },
  });
  expect(texts(session.document)).toEqual([
    "Saved before the tab closed",
    "Never sent",
  ]);

  expect(await session.flush()).toBe(server.revision);
  expect(server.texts()).toEqual(["Saved before the tab closed", "Never sent"]);
  // Both restored writes kept their IDs, so the first one was not merged twice.
  expect(server.commits.map((write) => write.id)).toEqual([
    sent.id,
    sent.id,
    unsent.id,
  ]);
  expect(server.revision).toBe(2);
  expect(reports.at(-1)).toEqual([]);
});

test("restored writes are sent on their own after the first read", async () => {
  const server = createServer(["Notes"]);
  const copy = server.copy();
  const pending = [writeOn(server, "b0", "Sent without a flush")];
  const { reports, statuses } = open(server, {
    initial: { ...copy, pending },
  });
  await vi.waitFor(() =>
    expect(server.texts()).toEqual(["Sent without a flush"]),
  );
  await vi.waitFor(() => expect(reports.at(-1)).toEqual([]));
  expect(statuses.at(-1)).toBe("ready");
});

test("two tabs restoring the same writes save the text once", async () => {
  const server = createServer(["Notes"]);
  const copy = server.copy();
  const pending = [writeOn(server, "b0", "Written offline")];

  const first = open(server, { initial: { ...copy, pending } });
  const second = open(server, { initial: { ...copy, pending } });
  await Promise.all([first.session.flush(), second.session.flush()]);
  await first.session.flush();

  expect(server.revision).toBe(1);
  expect(server.texts()).toEqual(["Written offline"]);
  expect(texts(first.session.document)).toEqual(["Written offline"]);
  expect(texts(second.session.document)).toEqual(["Written offline"]);
});

test("unsent writes are reported with the ID they are sent with, and cleared by the receipt", async () => {
  const server = createServer(["Notes"]);
  const receipt = deferred<void>();
  const sent: SessionWrite[] = [];
  const { reports, session } = open(server, {
    async commit(write) {
      sent.push(write);
      await receipt.promise;
      return server.commit(write);
    },
  });
  await session.flush();
  expect(reports).toEqual([]);

  type(session.document, "b0", "Waiting for the server");
  // The write is on its way, and its receipt has not come back.
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  expect(reports.at(-1)).toEqual(sent);
  expect(sent[0]).toMatchObject({ base: 0 });

  receipt.resolve();
  await vi.waitFor(() => expect(reports.at(-1)).toEqual([]));
  expect(server.commits).toEqual(sent);
  const replay = createCollaborativeDocument({
    definition: testDocument,
    update: server.copy().snapshot,
  });
  expect(texts(replay)).toEqual(["Waiting for the server"]);
  replay.destroy();
});

test("hiding the page reports typing that has not reached a batch yet", async () => {
  const server = createServer(["Notes"]);
  const { reports, session } = open(server);
  await session.flush();
  vi.useFakeTimers();

  type(session.document, "b0", "Just typed");
  expect(reports).toEqual([]);
  setHidden(true);
  expect(reports).toHaveLength(1);
  const [write] = reports[0] ?? [];
  const replay = createCollaborativeDocument({
    definition: testDocument,
    update: server.copy().snapshot,
  });
  replay.applyUpdate(write?.update ?? new Uint8Array());
  expect(texts(replay)).toEqual(["Just typed"]);
  replay.destroy();
});

test("closing a session reports what it could not send", async () => {
  const server = createServer(["Notes"]);
  const { reports, session } = open(server, {
    commit: () => new Promise(() => {}),
  });
  await session.flush();
  type(session.document, "b0", "Left behind");
  session.close();
  expect(reports.at(-1)).toHaveLength(1);
});

test("typing while reconnecting keeps the editor open and is saved", async () => {
  const server = createServer(["Intro", "Notes"]);
  const read = deferred<void>();
  let reads = 0;
  const { session, statuses } = open(server, {
    async catchUp(request) {
      // The first read loads the document. Later ones wait for the network.
      if (reads++) await read.promise;
      return server.catchUp(request);
    },
  });
  await session.flush();
  expect(statuses).toEqual(["ready"]);

  window.dispatchEvent(new Event("offline"));
  type(session.document, "b0", "Typed offline");
  window.dispatchEvent(new Event("online"));
  server.peer([
    {
      data: { content: "Peer edit", type: "paragraph" },
      id: "b1",
      type: "update",
    },
  ]);
  type(session.document, "b0", "Typed while reconnecting");
  expect(statuses).toEqual(["ready", "offline", "local"]);

  read.resolve();
  await vi.waitFor(async () => {
    expect(await session.flush()).toBe(server.revision);
  });
  expect(server.texts()).toEqual(["Typed while reconnecting", "Peer edit"]);
  expect(texts(session.document)).toEqual(server.texts());
  expect(statuses.at(-1)).toBe("ready");
  expect(statuses).not.toContain("connecting");
});

test("restored writes too old to merge stop with a conflict and stay in the editor", async () => {
  const server = createServer(["Intro", "Notes"], { retained: 2 });
  const copy = server.copy();
  const late = writeOn(server, "b1", "Typed long ago");
  for (const content of ["one", "two", "three"])
    server.peer(
      [
        {
          afterId: "b1",
          block: { content, id: content, type: "paragraph" },
          parentId: null,
          type: "insert",
        },
      ],
      true,
    );
  const failures: unknown[] = [];
  const { reports, session, statuses } = open(server, {
    initial: { ...copy, pending: [late] },
    onError: (error) => failures.push(error),
  });

  await vi.waitFor(() => expect(statuses.at(-1)).toBe("conflict"));
  expect(failures).toEqual([expect.any(Refused)]);
  expect(texts(session.document)).toContain("Typed long ago");
  // Still reported, so a reload does not lose it either.
  expect(reports.at(-1)?.map((write) => write.id)).toEqual([late.id]);
});

test.each([
  { kept: true, prompts: false },
  { kept: false, prompts: true },
])(
  "unsent edits ask before the page unloads unless they are kept elsewhere (kept: $kept)",
  async ({ kept, prompts }) => {
    const server = createServer(["Notes"]);
    const { session } = open(server, {
      commit: () => new Promise(() => {}),
      ...(kept ? {} : { onPending: undefined }),
    });
    await session.flush();
    type(session.document, "b0", "Unsent");
    const unload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(prompts);
  },
);
