# Keep a session and a server writer in sync

Use the host's trusted definition on both sides. The examples import
[the handbook definition](definitions.md). Keep raw updates as `Uint8Array`
inside the library. Encode and decode at the transport boundary.

## Open one browser session per shared source

```ts
import {
  openCollaborationSession,
  type SessionStatus,
} from "@acme/better-editor/collaboration/session";
import { definition } from "./definition";

type Options = Parameters<typeof openCollaborationSession<typeof definition>>[0];
type Transport = Pick<Options, "commit" | "catchUp" | "subscribe"> &
  Required<Pick<Options, "classifyError">>;

export function connect(
  transport: Transport,
  onStatus: (status: SessionStatus) => void,
  onBusy: (busy: boolean) => void,
) {
  return openCollaborationSession({
    definition,
    commit: (write) => transport.commit(write),
    catchUp: (request) => transport.catchUp(request),
    subscribe: (events) => transport.subscribe(events),
    classifyError: (error) => transport.classifyError(error),
    onStatus,
    onBusy,
  });
}
```

Bind the transport to an authorized document. Open it outside React render.

- `catchUp` returns the saved revision and missing update using the client's
  revision and optional state vector. Start with a full snapshot for a
  fresh client. Pass a cached saved snapshot as `initial` only for that source.
- `subscribe` forwards connection changes and saved revisions and returns
  cleanup. For SSE, `createSseTransport` from `collaboration/sse` can share
  a stream across documents. Supply URL construction and message decoding.
- `commit` sends the same write ID on retries. Preserve `base`, `update` and
  `resumes`. Return the committed revision. Set `appliedAsSent` only for the
  exact update applied to its base. Return `guardedRevision` on sync when
  older edits must reconcile before advancing.
- Classify transient failure as `retry`, permanent refusal as `blocked` and
  an incompatible client as `reload`. Show the user when edits are pending.
  Keep them recoverable before allowing reload.

Pass `shared: session.document` to `useBetterEditor` once the document is
available. Omit `definition`, `initialBlocks` and `onCommit` in this mode.
Enable editing only when authorized and `status === "ready"`. Remote changes
still apply to read-only views. A view unmount does not own the save queue.
Keep the session alive while busy. If `await session.flush()` returns
`undefined`, saving could not finish. Calling `close()` drops unsaved edits.

## Merge a write inside the host's transaction

```ts
import { mergeWrite } from "@acme/better-editor/collaboration/merge-write";
import type { SessionWrite } from "@acme/better-editor/collaboration/session";
import { definition } from "./definition";

type Saved = {
  state: Uint8Array;
  revision: number;
  structureRevision: number;
};

export function merge(
  saved: Saved,
  write: SessionWrite,
  stateAt: (revision: number) => Promise<Uint8Array | undefined>,
) {
  return mergeWrite({
    definition,
    state: saved.state,
    update: write.update,
    resumes: write.resumes,
    stale: write.base < saved.revision,
    structureChanged: write.base < saved.structureRevision,
    ancestor: () => stateAt(write.base),
  });
}
```

1. Authorize, serialize access to the document, check for a prior receipt
   and reject future revisions. A duplicate ID for the same write returns
   the original receipt.
2. Look up the common ancestor from trusted history when requested. Handle
   `WriteMergeError` with reason `invalid` or `too-old` without saving. A
   missing required base needs recovery before retry.
3. Commit the returned state, revision, block changes and receipt atomically.
   Compare `before` and `after` for projections. Even identical visible blocks
   can carry new shared state. Advance the structural revision on `structural`.
   A `repaired` write needs a read. Announce the revision only after commit.

## Edit from a server process

Create a document from blocks just once. Reopening from the same JSON creates
different shared identities. Load the saved snapshot for every later replica.

```ts
import { createCollaborativeDocument } from "@acme/better-editor/engine/collaboration";
import { definition, type Operation } from "./definition";

export function edit(snapshot: Uint8Array, operations: Operation[]) {
  const replica = createCollaborativeDocument({ definition, update: snapshot });
  try {
    return replica.edit(operations);
  } finally {
    replica.destroy();
  }
}
```

An unchanged batch can return `undefined`. Otherwise send the update through
the same writer with the original base revision and a stable write ID.

Test two clients from one snapshot. Type while a peer moves the block. Lose a
receipt and retry, then reconnect. Check both clients and a reopened replica
for the same order, IDs and text. Remote edits must not echo back or become
local undo entries.
