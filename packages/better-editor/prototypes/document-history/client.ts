import { encodeStateVectorFromUpdate } from "yjs";
import { mergeWrite } from "../../src/collaboration/merge-write";
import {
  createLiveReplica,
  diffCollaborationSnapshots,
  mergeCollaborationUpdates,
} from "../../src/engine/collaboration";
import type { DocumentDefinition } from "../../src/spec/types";
import {
  type DocumentSnapshot,
  type DocumentTransport,
  type DocumentUpdate,
  decodeBytes,
  encodeBytes,
} from "./protocol";

const vectorOf = (state: Uint8Array) =>
  encodeBytes(encodeStateVectorFromUpdate(state));

/** One open note in one tab: type at once, save in batches, follow others. */
export function openDocument(options: {
  definition: DocumentDefinition;
  snapshot: DocumentSnapshot;
  transport: DocumentTransport;
  /** How long to collect typing before it is sent, in milliseconds. */
  delay?: number;
}) {
  const { definition, delay = 100, snapshot, transport } = options;
  const { documentId } = snapshot;
  const live = createLiveReplica({
    definition,
    update: decodeBytes(snapshot.state),
  });
  /** What the server last told this tab, without any unsent edits. */
  let copy: Uint8Array = decodeBytes(snapshot.state);
  let revision = snapshot.revision;
  let heard = snapshot.revision;
  let unsent: Uint8Array | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<void> | undefined;

  live.subscribeLocal((update) => {
    unsent = unsent ? mergeCollaborationUpdates([unsent, update]) : update;
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), delay);
  });

  /** Continue on a newer copy, with the unsent edits on top. */
  async function accept(
    next: Uint8Array,
    nextRevision: number,
    sent?: Uint8Array,
  ) {
    let state = next;
    const own = unsent;
    if (own) {
      const base = copy;
      const merged = await mergeWrite({
        ancestor: () => base,
        definition,
        resumes: sent,
        stale: true,
        state: next,
        structureChanged: true,
        update: sent ? mergeCollaborationUpdates([sent, own]) : own,
      });
      if (unsent !== own) throw new Error("An edit was made during the merge.");
      state = merged.state;
      unsent = diffCollaborationSnapshots(next, state);
    }
    copy = next;
    revision = nextRevision;
    live.applyUpdate(diffCollaborationSnapshots(live.snapshot(), state));
  }

  async function send(update: Uint8Array) {
    unsent = undefined;
    const base = copy;
    const write = {
      base: revision,
      documentId,
      id: crypto.randomUUID(),
      stateVector: vectorOf(base),
      update: encodeBytes(update),
    };
    let receipt = await transport.commit(write);
    if (!receipt.saved)
      receipt = await transport.commit({
        ...write,
        baseState: encodeBytes(base),
      });
    if (!receipt.saved) throw new Error("The write was not saved.");
    const { latest } = receipt;
    const change = latest.update ? decodeBytes(latest.update) : update;
    await accept(
      mergeCollaborationUpdates([base, change]),
      latest.revision,
      update,
    );
  }

  async function follow({ revision: next, update }: DocumentUpdate) {
    const latest =
      update && next === revision + 1
        ? { revision: next, update }
        : await transport.read(documentId, vectorOf(copy));
    if (latest.revision <= revision || !latest.update) return;
    await accept(
      mergeCollaborationUpdates([copy, decodeBytes(latest.update)]),
      latest.revision,
    );
  }

  function exclusively(work: () => Promise<void>) {
    running = (running ?? Promise.resolve()).then(work);
    return running;
  }
  const flush = () =>
    exclusively(async () => {
      if (unsent) await send(unsent);
    });

  transport.subscribe((event) => {
    heard = Math.max(heard, event.revision);
    void exclusively(async () => {
      // Sending brings this tab up to date as well.
      if (!unsent && event.revision > revision) await follow(event);
    });
  });

  return {
    blocks: () => live.blocks(),
    edit: (operations: Parameters<typeof live.edit>[0]) =>
      live.edit(operations),
    async flush() {
      clearTimeout(timer);
      while (unsent || heard > revision) {
        await flush();
        if (heard > revision && !unsent)
          await exclusively(() => follow({ revision: heard }));
      }
    },
  };
}
