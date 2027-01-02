import { createEmptyDocument } from "../collaboration/document-snapshot";
import {
  DocumentError,
  type DocumentReceipt,
  type DocumentUpdate,
  type DocumentWrite,
  decodeBytes,
  encodeBytes,
} from "../collaboration/document-transport";
import { mergeWrite, WriteMergeError } from "../collaboration/merge-write";
import { join } from "../collaboration/replay";
import { documentVersion } from "../collaboration/wire";
import type { EditorValue } from "../editor-value";
import { checkWrite, missingFrom } from "../engine/check-write";
import {
  diffCollaborationSnapshots,
  openReplica,
} from "../engine/collaboration";
import type { BlockOf, DocumentDefinition, OperationOf } from "../spec/types";
import { type Broker, createHub, type Hub } from "./hub";

/** Pauses before an edit of the server is announced again. */
const ANNOUNCE_AGAIN_MS = [100, 1000];

/** What `merge` returns. */
type Merged<D extends DocumentDefinition> = {
  value: EditorValue;
  /** For search, or whatever else you keep about the text. */
  blocks: BlockOf<D>[];
  previousBlocks: BlockOf<D>[];
};

/**
 * Your code. `context` is what your `createContext` returned. The package hands
 * it on, and never looks inside.
 *
 * `load` and `save` can throw an error with `status` 422 if something is there
 * but can't be read. The editor then says so, and nothing is written over it.
 */
type ServerHandlers<D extends DocumentDefinition, Context> = {
  /**
   * Whether this request may open and edit it. Also false if it doesn't exist.
   * Asked before every `load` and `save`, and before a change is sent to an
   * open tab.
   */
  authorize(id: string, context: Context): Promise<boolean>;
  /** Null if nothing was written yet. */
  load(id: string, context: Context): Promise<EditorValue | null>;
  /**
   * Read the value, call `merge` with it, and store what it returns. Nobody
   * else may write it in between, so lock it. Not calling `merge` means that
   * it is gone.
   *
   * `merge` throws if this change can't be stored yet. Let that through, so
   * that your transaction stores nothing. The tab then gets what it is missing,
   * and sends its change again on top of that.
   */
  save(
    id: string,
    merge: (current: EditorValue | null) => Merged<D>,
    context: Context,
  ): Promise<void>;
};

/** Writes like one more tab: every tab that has it open shows it at once. */
export type ServerEditorOf<D extends DocumentDefinition> = {
  readonly id: string;
  /** The same array until something changes. */
  getBlocks(): BlockOf<D>[];
  /**
   * Saves too. Merged with everything that others wrote in the meantime.
   *
   * @throws If a change doesn't fit, such as for a block that is gone.
   */
  update(operations: readonly OperationOf<D>[]): Promise<void>;
};

/** What the request handlers need, and an app does not. */
export const requests = Symbol("requests");

/** What a browser can ask for. */
type Requests<Context> = {
  authorize(id: string, context: Context): Promise<boolean>;
  /** Save one write, unless it changes the same as another. Safe to repeat. */
  commit(
    id: string,
    context: Context,
    write: Omit<DocumentWrite, "documentId">,
  ): Promise<DocumentReceipt>;
  hub: Hub;
  /**
   * What a browser is missing.
   *
   * @param known - What the browser has. Leave it out to learn the revision.
   */
  read(id: string, context: Context, known?: string): Promise<DocumentUpdate>;
  version: string;
};

export type EditorServer<D extends DocumentDefinition, Context> = {
  /**
   * @throws An error with `status` 404 if `authorize` says no, and 422 if what is
   *   stored can't be read.
   */
  open(id: string, context: Context): Promise<ServerEditorOf<D>>;
  readonly [requests]: Requests<Context>;
};

/** What was saved, and what other tabs hear about it. */
type Saved<D extends DocumentDefinition> = {
  merged: Merged<D>;
  /** The change alone, for tabs that have the revision before it. */
  update?: string;
};

/**
 * Reads and saves what browsers and your own code write. Create one for the
 * whole app.
 *
 * @example
 * ```ts
 * export const editorServer = createEditorServer({
 *   broker,
 *   definition,
 *   handlers: { authorize, load, save },
 * });
 * ```
 */
export function createEditorServer<
  const D extends DocumentDefinition,
  Context,
>({
  broker,
  definition,
  handlers,
}: {
  definition: D;
  handlers: ServerHandlers<D, Context>;
  /** Only needed if the app runs on more than one server. */
  broker?: Broker;
}): EditorServer<D, Context> {
  const hub = createHub(broker);

  const startOf = (documentId: string): EditorValue => {
    const { revision, state } = createEmptyDocument({ definition, documentId });
    return { revision, state };
  };

  async function checkAccess(id: string, context: Context) {
    if (!(await handlers.authorize(id, context)))
      throw new DocumentError("missing");
  }

  async function load(id: string, context: Context) {
    await checkAccess(id, context);
    return (await explained(handlers.load(id, context))) ?? startOf(id);
  }

  /** Read a whole document, and refuse one that no editor could show. */
  function readState(update: Uint8Array) {
    const copy = openReplica({ definition, update });
    try {
      return { blocks: copy.blocks(), state: copy.snapshot() };
    } finally {
      copy.destroy();
    }
  }
  const blocksOf = ({ state }: EditorValue) =>
    refuseDamaged(() => readState(decodeBytes(state)).blocks);

  /** Call `merge` with what is stored, and store what it returns. */
  async function save(
    id: string,
    context: Context,
    merge: (stored: EditorValue) => Saved<D>,
  ) {
    await checkAccess(id, context);
    let saved: Saved<D> | undefined;
    // The app can wrap an error on its way, for example in one of its database.
    let failure: unknown;
    try {
      await explained(
        handlers.save(
          id,
          (current) => {
            saved = undefined;
            failure = undefined;
            try {
              saved = merge(current ?? startOf(id));
            } catch (error) {
              failure = error;
              throw error;
            }
            // Nobody wrote the block that a document starts with.
            if (!current) saved.merged.previousBlocks = [];
            return saved.merged;
          },
          context,
        ),
      );
    } catch (error) {
      throw failure ?? error;
    }
    if (!saved) throw new DocumentError("missing");
    return saved;
  }

  /** Add the write of a tab, or say that the tab has to repeat it. */
  function addWrite(
    stored: EditorValue,
    write: Omit<DocumentWrite, "documentId">,
  ): Saved<D> {
    const { blocks: previousBlocks, state } = refuseDamaged(() =>
      readState(decodeBytes(stored.state)),
    );
    const { answer, missing, update } = refuseDamaged(() => {
      const known = decodeBytes(write.known);
      const update = decodeBytes(write.update);
      return {
        answer: checkWrite(state, { known, update }),
        missing: missingFrom(state, known),
        update,
      };
    });
    const behind = () => new BehindError(updateOf(stored, missing));
    if (answer === "behind") throw behind();
    // An earlier try saved it, and its answer was lost, or others never heard.
    if (answer === "saved")
      return {
        merged: { blocks: previousBlocks, previousBlocks, value: stored },
      };
    let after: ReturnType<typeof readState>;
    try {
      after = readState(join(state, update));
    } catch (cause) {
      // Two edits can be right and still not fit together.
      if (missing) throw behind();
      throw new DocumentError("refused", { cause });
    }
    // Everybody together can have removed every block.
    if (!after.blocks.length) throw behind();
    return {
      merged: {
        blocks: after.blocks,
        previousBlocks,
        value: {
          revision: stored.revision + 1,
          state: encodeBytes(after.state),
        },
      },
      update: write.update,
    };
  }

  /** Merge an edit of the server. It still has what the edit was made on. */
  function mergeOwn(
    stored: EditorValue,
    base: EditorValue,
    update: Uint8Array,
  ): Saved<D> {
    const state = decodeBytes(stored.state);
    const isLate = base.revision < stored.revision;
    try {
      const { after, before, repaired, ...merged } = mergeWrite<D>({
        ancestor: isLate ? decodeBytes(base.state) : undefined,
        definition,
        state,
        update,
      });
      return {
        merged: {
          blocks: after,
          previousBlocks: before,
          value: {
            revision: stored.revision + 1,
            state: encodeBytes(merged.state),
          },
        },
        update: encodeBytes(
          isLate || repaired
            ? diffCollaborationSnapshots(state, merged.state)
            : update,
        ),
      };
    } catch (cause) {
      if (!(cause instanceof WriteMergeError)) throw cause;
      throw new DocumentError("refused", { cause });
    }
  }

  const announce = (id: string, { merged, update }: Saved<D>) =>
    hub.publish({ documentId: id, revision: merged.value.revision, update });

  /** No tab sends an edit of the server again, so it is announced again here. */
  async function announceOwn(id: string, saved: Saved<D>) {
    for (const pause of [...ANNOUNCE_AGAIN_MS, undefined])
      try {
        return await announce(id, saved);
      } catch (error) {
        // It is saved. Tabs catch up when they connect again.
        if (pause === undefined)
          return console.error("Could not announce an edit", { error, id });
        await new Promise((resolve) => setTimeout(resolve, pause));
      }
  }

  return {
    async open(id, context) {
      let value = await load(id, context);
      let blocks = blocksOf(value);
      return {
        getBlocks: () => blocks,
        id,
        async update(operations) {
          const draft = openReplica({
            definition,
            update: decodeBytes(value.state),
          });
          let update: Uint8Array | undefined;
          try {
            update = draft.edit(operations);
          } finally {
            draft.destroy();
          }
          if (!update) return;
          const edit = update;
          const saved = await save(id, context, (stored) =>
            mergeOwn(stored, value, edit),
          );
          ({ blocks, value } = saved.merged);
          await announceOwn(id, saved);
        },
      };
    },
    [requests]: {
      authorize: handlers.authorize,
      async commit(id, context, write) {
        let saved: Saved<D>;
        try {
          saved = await save(id, context, (stored) => addWrite(stored, write));
        } catch (error) {
          if (!(error instanceof BehindError)) throw error;
          return { latest: error.latest, saved: false };
        }
        await announce(id, saved);
        const { value } = saved.merged;
        const missing = missingFrom(
          decodeBytes(value.state),
          decodeBytes(write.known),
          decodeBytes(write.update),
        );
        return { latest: updateOf(value, missing), saved: true };
      },
      hub,
      async read(id, context, known) {
        const value = await load(id, context);
        if (known === undefined) return { revision: value.revision };
        const missing = refuseDamaged(() =>
          missingFrom(decodeBytes(value.state), decodeBytes(known)),
        );
        return updateOf(value, missing);
      },
      version: documentVersion(definition),
    },
  };
}

/** Undoes the save. The tab repeats its edit on `latest`, and sends it again. */
class BehindError extends Error {
  constructor(readonly latest: DocumentUpdate) {
    super("Somebody else changed the same thing. The tab sends it again.");
  }
}

const updateOf = (
  { revision }: EditorValue,
  missing: Uint8Array | undefined,
): DocumentUpdate => ({
  revision,
  ...(missing && { update: encodeBytes(missing) }),
});

/** An app says with a status that what it stored can't be read. */
async function explained<Result>(answer: Promise<Result>) {
  try {
    return await answer;
  } catch (cause) {
    if (
      cause instanceof Error &&
      !(cause instanceof DocumentError) &&
      "status" in cause &&
      cause.status === 422
    )
      throw new DocumentError("refused", { cause });
    throw cause;
  }
}

/** Run a step that throws only if what was sent or stored is damaged. */
function refuseDamaged<Result>(read: () => Result) {
  try {
    return read();
  } catch (cause) {
    throw new DocumentError("refused", { cause });
  }
}
