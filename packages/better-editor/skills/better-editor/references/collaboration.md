# Synchronize a shared document

Use the same trusted definition on the client and server. The examples use
the [handbook definition](definitions.md).

A **snapshot** is a saved copy of one document. It is plain JSON, with the
document's ID, its revision and its content. The browser opens it, and
BetterEditor sends the edits, tries again after a failure, merges what others
saved and restores unsent edits after a reload.

## Open a saved copy and edit it

Save this module as `connect.ts`. Try it with [two clients](transport.md) before
adding a network connection.

```ts
import {
  createCollaborativeDocument,
  type CollaborativeDocument,
} from "@acme/better-editor/collaboration/collaborative-document";
import type {
  DocumentSnapshot,
  DocumentTransport,
} from "@acme/better-editor/collaboration/document-transport";
import type { EditStorage } from "@acme/better-editor/collaboration/edit-storage";
import { definition } from "./definition";

export type Handbook = CollaborativeDocument<typeof definition>;

export const connect = (
  snapshot: DocumentSnapshot,
  transport: DocumentTransport,
  storage?: EditStorage,
): Handbook =>
  createCollaborativeDocument({ definition, snapshot, storage, transport });
```

Send the snapshot with the data of the page that shows the document. The
document can then be read and edited at once, with or without a connection.

| Function | Use |
| --- | --- |
| `blocks()` | Read the document as it is on screen |
| `edit(operations)` | Apply all operations or none. It says whether anything changed. |
| `sync()` | Follow other writers. It returns a function that stops following. |
| `saveNow()` | Wait until every edit made so far is saved. It throws a `NotSavedError` if that fails, and the edits stay queued. |

Edits are sent even after `sync` stops, so closing a view loses nothing. In
React, use [`useCollaborativeDocument`](transport.md#attach-a-react-view).
It takes the same options.

### Reach the server

`DocumentTransport` has two required functions. Pass the objects to the
[functions with the same names](#save-documents-on-a-server) on the server.

- `read(documentId, stateVector)` returns what the client is missing.
- `commit(write)` saves one batch of edits. Pass every field on unchanged.
  BetterEditor sends the same write again after a lost response.

### Say which failures are final

Throw a `DocumentError` if trying again cannot help. Anything else that is
thrown is tried again later.

| Reason | Meaning |
| --- | --- |
| `missing` | The document does not exist, or this person may not edit it |
| `refused` | This can never be saved, for example because it is damaged |
| `outdated` | This client must reload before it can save |

If a sign-in expires, throw the original error and send the person to sign in.
With `storage`, their edits wait on the device.

### Follow other writers

Add `subscribe(documentId, listener)` to show edits while others make them.

- Call `listener.connected` when the connection opens or drops. Unsent edits
  are tried again when it opens. After it drops, the document is read once.
- Call `listener.update` after each save, and with the latest revision after
  each connection. Leave `update` out if it is large, and the document reads it.
- Return a function that removes the subscription.

For server-sent events, `createEventStream` from `collaboration/sse` can
share a stream across documents. The host supplies the URL and decodes the events.

### Keep unsent edits across reloads

Pass `indexedDbStorage(accountId)` from `collaboration/indexed-db-storage` as
`storage`. It keeps only documents with unsent edits, and separates accounts.
The same account always gets the same object. For another place, implement
`EditStorage` from `collaboration/edit-storage`.

- Opening a document restores the edits that closed tabs left.
- `sendUnsentEdits({ definition, storage, transport })` sends them for
  documents that nobody opens again, and those of a tab that is still closing.
  Call it once when the app starts. It returns a function that stops it.
- Before signing out, check `storage.count()` and ask first. `storage.clear()`
  deletes the edits in every tab.

### Say whether edits are saved

`useSaveState(storage)` covers every document that uses `storage`. Outside React,
use `saveStateOf(storage)` and `onSaveState(storage, listener)`.

`unsaved` is true while an edit is on its way. If there is an `error`, its
`kind` says what to offer:

| `error.kind` | What the host should do |
| --- | --- |
| `unreachable` | Say that edits are not saved yet. Typing continues, and BetterEditor tries again. |
| `outdated` | Offer to reload. Edits in `storage` come back. |
| `refused`, `missing` | Let the person copy the text from `error.blocks()`. Then call `error.discard()`. |

### Create a document

`createDocumentSnapshot` makes the first saved copy. Store it, then send it to
the browser like any other.

```ts
import { createDocumentSnapshot } from "@acme/better-editor/collaboration/document-snapshot";
import { definition } from "./definition";

export const emptyDocument = (documentId: string) =>
  createDocumentSnapshot({
    blocks: [{ id: `${documentId}-start`, type: "paragraph", content: "" }],
    definition,
    documentId,
  });
```

The same blocks always give the same snapshot, so a browser and a server that
both call this still merge. Derive block IDs from the document ID, because they
must be unique among all documents.

### Attach a view without React

`createCollaborativeEditor` shows the same document in a DOM element. It follows
other writers until you destroy the editor. It installs the collaboration
extension. Leave that out of `extensions`, including extension bundles.

```ts
import { createCollaborativeEditor } from "@acme/better-editor/collaboration/collaborative-editor";
import type { Handbook } from "./connect";

export function attach(element: HTMLElement, document: Handbook, editable: boolean) {
  const editor = createCollaborativeEditor({ document, editable, element });
  return () => editor.destroy();
}
```

Call `editor.setEditable(false)` when the person loses write access. A read-only
view still receives remote changes. After `error.discard()`, the editor stays
read-only. Create the document and the editor again to go on.

Passing another document to `useCollaborativeEditor` replaces the view. If
the old view had focus, the new one takes it, with the caret in the same
block, or at the end if the new document lacks that block.

## Reject incompatible clients

Choose a protocol identifier in the host app. Send it with every page that
returns a snapshot, and with `read` and `commit`. Check it on the server before
reading or changing shared state, and throw `DocumentError("outdated")` in the
transport if it does not match. Change the identifier when clients can no longer
exchange edits safely. A new app build or dependency release need not change it.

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

If a document has blocks but no shared state yet, create the state once, under
the lock, with [`createDocumentSnapshot`](#create-a-document).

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
or retyped blocks since the edit was made. The client then sends the same write
again with `baseState`, the saved copy that the edit was made on.

A `DocumentError` with the reason `refused` means that the write can never be
saved. Answer with an error that the transport turns into the same reason.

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

## Test concurrent edits

1. Open two clients from one snapshot.
2. Type in a block on one client while the other client moves that block.
3. Drop the response of a write that was saved. Reconnect the client.
4. Type without a connection and reload.
5. Open a third client from the saved copy.
6. Compare block order, IDs and text on all three.

Remote edits must not trigger another local write or become local undo entries.
