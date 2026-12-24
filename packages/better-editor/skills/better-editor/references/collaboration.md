# Synchronize a shared document

Use the same trusted definition on the client and server. The examples use
the [handbook definition](definitions.md). Keep updates as `Uint8Array` values
inside BetterEditor. Encode or decode them at the transport boundary.

A replica is a local copy of the document with its shared identities.
A snapshot captures the state of a replica. A session owns the browser
replica and its pending writes.

## Open one browser session per document

Save this module as `connect.ts`. Bind the transport to one document.
Open the session in a client event handler or a service outside React.
Try it with [two clients](transport.md) before adding a network connection.

```ts
import {
  openCollaborationSession,
  type SessionStatus,
} from "@acme/better-editor/collaboration/session";
import { definition } from "./definition";

type Options = Parameters<typeof openCollaborationSession<typeof definition>>[0];
export type Transport = Pick<Options, "commit" | "catchUp" | "subscribe"> &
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

### Read changes

- For a new client, return a full snapshot from `catchUp`.
- For an existing client, use its revision and optional state vector to identify missing changes.
  Return the saved revision and the missing update.
- Pass a cached snapshot as `initial` only if it belongs to the same document.
  The session shows it at once with the status `local`, and sends nothing
  until the first read answers.
- Return `guardedRevision` when the client must reconcile earlier edits before it advances.

### Receive events

Use `subscribe` to forward connection changes and saved revisions.
Return a function that removes the subscription.

For server-sent events, `createSseTransport` from `collaboration/sse` can
share a stream across documents. The host supplies the URL and decodes the events.

### Save edits

Preserve the write ID, `base`, `update` and `resumes` on every retry.
Return the committed revision from `commit`. Set `appliedAsSent` only if the
server applied the exact update to its original base.

| Failure | Return from `classifyError` |
| --- | --- |
| Temporary interruption | `retry` |
| Permanent refusal | `blocked` |
| Incompatible client | `reload` |

Show the user when edits are pending. Give the user a way to recover
unsaved edits before a reload.

### Keep unsent writes across reloads

The session holds unsent writes in memory. To keep them, pass `onPending`
and store what it reports. It receives every write the server has not
confirmed, oldest first, as plain `SessionWrite` data. Replace the stored
list each time. An empty list means nothing is unsent.

It reports shortly after typing, after each receipt, when the page is hidden
or left, and when the session closes. With `onPending`, the session stops
asking before the page unloads, because the host keeps the writes.

To restore them, open the next session with
`initial: { revision, snapshot, pending }`. Use a saved snapshot that is at
least as new as the one the writes were typed on. The writes show at once and
are sent unchanged after the first read. They keep their IDs, so a write the
server already saved is not saved twice, even when two tabs restore it. A
write too old to merge stops the session with `conflict`, and stays in the
document and in the next report.

BetterEditor does not choose where writes are stored, who may read them or
when to delete them. Those decisions belong to the host.

### Show a new document before the server creates it

A browser can show and edit a new document before the server has stored it.
Both sides must start from the same bytes, or the first keystrokes of two
copies land in separate blocks. Seed the first state from the same blocks on
both sides with `seedCollaborationState`:

```ts
import { seedCollaborationState } from "@acme/better-editor/engine/collaboration";
import { definition } from "./definition";

export function emptyState(paragraphId: string) {
  return seedCollaborationState({
    definition,
    blocks: [{ id: paragraphId, type: "paragraph", content: "" }],
  });
}
```

Derive the block IDs from the document ID, because block IDs must be unique
across a store. Use the same function on the server when it creates the
document's first state. Pass the seed as `initial` with revision `0`.

### Carry edits to another document

The first read can name a different document than the one shown, for
example when another tab created it first. Nothing was sent yet. Read the
blocks of the copy the edits were typed on and of the edited document, open
a session on the named document, and apply what `rebaseOnto` returns:

```ts
import { rebaseOnto } from "@acme/better-editor/collaboration/rebase";

const operations = rebaseOnto({
  definition,
  base: shownCopy.blocks(),
  local: oldSession.document.blocks(),
  target: newSession.document.blocks(),
});
if (operations.length) newSession.document.edit(operations);
```

Blocks the target has are edited in place. Added or edited blocks it lacks
are added after its last block with new IDs. An untouched target with one
empty block is filled instead. Moves and removals of blocks it lacks are
dropped. The result is an ordinary edit, so the session reports and sends it
like typing.

### Attach and remove views

The session creates `session.document` immediately. Without an initial
snapshot, that object starts empty. Check the session status to see
when the first read succeeds.

1. Wait for `onDocument` before showing the document. With `initial`, it is
   called while the session opens.
2. Pass `document: session.document` to [`useCollaborativeEditor`](transport.md#attach-a-react-view).
3. Track saves and retries through the session. The view has no commit callback or retry method.
4. Enable editing only if the user can write and the status is `ready` or
   `local`. Allow `offline` too if the host keeps unsent writes.

Passing another document to `useCollaborativeEditor` replaces the view. If
the old view had focus, the new one takes it, with the caret in the same
block, or at the end if the new document lacks that block. The new view shows
and takes focus in one commit, so someone typing through a switch, such as
after `rebaseOnto`, keeps typing.

Outside React, attach the same document with `createCollaborativeEditor`.
Both APIs install the collaboration extension. Leave it out of `extensions`,
including extension bundles.

```ts
import { createCollaborativeEditor } from "@acme/better-editor/engine/editor";
import type { connect } from "./connect";

export function attach(element: HTMLElement, session: ReturnType<typeof connect>, editable: boolean) {
  return createCollaborativeEditor({
    element,
    document: session.document,
    editable,
    extensions: [],
  });
}
```

Call `editor.setEditable(false)` when the user loses write access.
Call `editor.destroy()` when the view closes.
A read-only view still receives remote changes. Removing the view does
not transfer ownership of the save queue. Keep the session open while
it is busy.

**Calling `close()` discards unsaved edits** after a last `onPending`
report. Call `await session.flush()`
before you close the session. If the result is `undefined`, the save did
not finish. Keep the session open for recovery, or keep what `onPending`
reported.

## Reject incompatible clients

Choose a protocol identifier in the host app. Send it when opening a document,
catching up and writing. Check it on the server before reading or changing
shared state. Classify an incompatible client as `reload` and preserve pending work.
Change the identifier when clients can no longer exchange edits safely.
A new app build or dependency release need not change the protocol.

## Save documents on a server

`createDocumentServer` merges writes and answers readers. Give it an adapter
that says where documents are kept. Save this module as `server.ts`.

```ts
import {
  createDocumentServer,
  type DocumentAdapter,
} from "@acme/better-editor/collaboration/document-server";
import { definition } from "./definition";

export const createServer = (adapter: DocumentAdapter<typeof definition>) =>
  createDocumentServer({ adapter, definition });
```

Create the adapter for one request and one person. It has two functions:

- `load` reads the latest version. It needs no lock.
- `transaction` locks the document, calls `run`, and returns its result. `run`
  receives `load`, `hasWrite` and `save` for that document. If `run` throws,
  undo everything and pass the error on.

In both, check that the person may edit the document. Throw
`DocumentError("missing")` if they may not, or if it does not exist.

If a document has blocks but no shared state yet, create the state once, under the
lock, with `createCollaborativeDocument({ definition, blocks }).snapshot()`.
Store it with revision `0`. Creating it again from the same blocks gives it
different shared identities, unless both copies use `seedCollaborationState`.

In `save`, store `change.stored` and the write ID together. Update rows, search
or links from `change.before` and `change.after` in the same transaction.
Announce `change.update` only after the transaction commits.

The server has four functions:

| Function | Use |
| --- | --- |
| `load(documentId)` | Send the complete saved copy with a page |
| `read(documentId, stateVector)` | Send a client what it is missing |
| `commit(write)` | Save one write from a client. It is safe to repeat. |
| `open(documentId)` | Edit the document in this process |

If `commit` returns `saved: false`, nothing was stored. Someone moved, removed
or retyped blocks since the edit was made. Send the same write again with
`baseState`, the saved copy at its `base`.

A `DocumentError` with the reason `refused` means that the write can never be
saved. Do not retry it. Keep the edits so the person can recover them.

## Edit from a server process

```ts
import type { createServer } from "./server";
import type { Operation } from "./definition";

export async function edit(
  server: ReturnType<typeof createServer>,
  documentId: string,
  generate: (blocks: unknown[]) => Promise<Operation[]>,
  signal: AbortSignal,
) {
  const draft = await server.open(documentId);
  const operations = await generate(draft.blocks);
  return draft.save(operations, { id: crypto.randomUUID(), signal });
}
```

`draft.blocks` does not change while people keep typing. `save` merges the
operations with everything saved in the meantime. Repeat an `id` to save the
same work only once. An unchanged batch returns `changed: false`.

## Choose the recovery action

| Status | What the host should do |
| --- | --- |
| `connecting` | Show progress. Nothing can be shown or edited yet. |
| `local` | Allow input. The session is catching up, or shows `initial` before the first read. Edits are sent once it has caught up. |
| `ready` | Allow input if the user has write access. Use `onBusy` to track outstanding saves. |
| `offline` | Show the interruption. Keep the session alive for retries. A shown document can still be edited if the host keeps unsent writes. |
| `conflict` | Stop automatic retries. Keep a copy of the user's edits for recovery. |
| `reload` | Preserve unsaved work before loading the compatible client. |

For more detail, pass `onError` to `openCollaborationSession`.
A ready session can still have an outstanding save. Check the result of
`flush()` before navigation. Revision zero is a valid result.

## Test concurrent edits

1. Open two clients from one snapshot.
2. Type in a block on one client while the other client moves that block.
3. Simulate a lost receipt. Retry the write. Reconnect the client.
4. Open a new replica from saved state.
5. Compare block order, IDs and text on all three replicas.

Remote edits must not trigger another local write or become local undo entries.
