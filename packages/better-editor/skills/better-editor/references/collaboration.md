# Synchronize a shared document

Use the same trusted definition on the client and server. The examples use
the [handbook definition](definitions.md).

A **snapshot** is a saved copy of one document. It is plain JSON, with the
document's ID, its revision and its content. The browser opens it, and
BetterEditor sends the edits, tries again after a failure, merges what others
saved and restores unsent edits after a reload.

## Open a saved copy and edit it

Save this module as `connect.ts`. In React, [use the hook](transport.md#attach-a-react-view)
instead.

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

`createDocumentSync` connects a browser to an [editor server](#save-documents-on-a-server).
Create it once and keep it for as long as the tab is open. It returns the
`transport`, the `storage` and a function to hear what was saved.

```ts
import { createDocumentSync } from "@acme/better-editor/collaboration/document-sync";
import { definition } from "./definition";

export const sync = createDocumentSync({
  definition,
  storageKey: "handbook",
  url: "/api/editor",
});
```

`storageKey` can be any string. Unsent text waits on the device under this name,
and is only found with the same one. If several people can use one browser, put
the ID of the person in it, and create a connection for each.

To reach another server, write a `DocumentTransport`. It has two required functions.

- `read(documentId, known)` returns what the client is missing.
- `commit(write)` saves one batch of edits. Pass every field on unchanged.
  BetterEditor sends the same write again after a lost response. If the server
  answers `saved: false`, BetterEditor repeats the edit on top of what the answer
  brought, and sends that.

### Say which failures are final

Throw a `DocumentError` if trying again cannot help. Anything else that is
thrown is tried again later.

| Reason | Meaning |
| --- | --- |
| `missing` | The document does not exist, or may not be edited |
| `refused` | This can never be saved, for example because it is damaged |
| `outdated` | This client must reload before it can save |

If a session expires, throw the original error. With `storage`, the edits wait on
the device.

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

Pass `indexedDbStorage(name)` from `collaboration/indexed-db-storage` as
`storage`. It keeps only documents with unsent edits, and separates names.
The same name always gets the same object. For another place, implement
`EditStorage` from `collaboration/edit-storage`.

- Opening a document restores the edits that closed tabs left.
- `sendUnsentEdits({ definition, storage, transport })` sends them for
  documents that nobody opens again, and those of a tab that is still closing.
  Call it once when the app starts. It returns a function that stops it.
- `storage.clear()` deletes the edits in every tab, for example when somebody signs
  out. Check `storage.count()` and ask first.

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

`toValue` makes the first value from blocks. Store it with the document.

```ts
import { createEditorParser } from "@acme/better-editor";
import { definition } from "./definition";

const { toValue } = createEditorParser({ definition });

export const emptyDocument = (documentId: string) => ({
  documentId,
  ...toValue([{ id: `${documentId}-start`, type: "paragraph", content: "" }]),
});
```

The same blocks always give the same value, so a browser and a server that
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

Call `editor.setEditable(false)` when write access ends. A read-only
view still receives remote changes. After `error.discard()`, the editor stays
read-only. Create the document and the editor again to go on.

Passing another document to `useCollaborativeEditor` replaces the view. If
the old view had focus, the new one takes it, with the caret in the same
block, or at the end if the new document lacks that block.

## Reject incompatible clients

The editor server compares its definition with the one of the browser, and
answers `outdated` if they differ. A new app build that leaves the definition
alone changes nothing for open tabs.

## Save documents on a server

`createEditorServer` saves writes and answers readers. Your handlers say where a
document is kept and who may edit it. Save this module as `server.ts`.

```ts
import type { EditorValue } from "@acme/better-editor";
import { type Broker, createEditorServer } from "@acme/better-editor/server";
import { definition } from "./definition";

/** Whatever your app knows about a request. */
type Context = { canEdit: boolean };

const values = new Map<string, EditorValue | null>([["handbook", null]]);

export const createServer = (broker?: Broker) =>
  createEditorServer({
    broker,
    definition,
    handlers: {
      authorize: async (id, { canEdit }: Context) => canEdit && values.has(id),
      load: async (id) => values.get(id) ?? null,
      async save(id, merge) {
        const current = values.get(id);
        if (current === undefined) return;
        values.set(id, merge(current).value);
      },
    },
  });
```

The last argument of each is the context. Your [route](#answer-the-browser) makes
it. The package hands it on, and never looks inside.

- `authorize` says if this request may open and edit the document. Return false if
  it doesn't exist. It is asked before every `load` and `save`, and again before a
  change is sent to an open tab.
- `load` returns the stored value. It needs no lock. Return `null` if nothing
  was written yet.
- `save` locks the document, calls `merge` with the stored value, and stores
  what it returns. Update rows, search or links from `blocks` and
  `previousBlocks` in the same transaction. Not calling `merge` means that the
  document is gone.

`merge` throws if somebody else changed the same thing. Undo everything and pass
the error on. The browser then gets what it is missing, and sends its edit again.

Store the value as JSON, in any column. Throw an error with `status` 422 if it is
there but can't be read, so that nobody writes over it.

Pass a `broker` if the app runs on more than one server. It carries messages of
less than 8000 bytes, for example with PostgreSQL's `NOTIFY`.

Create a document [together with its first value](#create-a-document).

## Answer the browser

`toNextJsHandler` turns the server into the two functions of a route. Save this
file as `app/api/editor/[...all]/route.ts`.

```ts
import { toNextJsHandler } from "@acme/better-editor/next-js";
import { createServer } from "./server";

declare function getUser(
  headers: Headers,
): Promise<{ canEdit: boolean } | undefined>;

export const { GET, POST } = toNextJsHandler(createServer(), {
  async createContext({ headers }) {
    const user = await getUser(headers);
    return user ?? new Response("Sign in first", { status: 401 });
  },
});
```

It runs for every request. A `Response` is sent to the browser as it is. An app
without accounts returns an empty object.

## Edit from a server process

```ts
import type { Operation } from "./definition";
import type { createServer } from "./server";

export async function edit(
  server: ReturnType<typeof createServer>,
  documentId: string,
  generate: (blocks: unknown[]) => Promise<Operation[]>,
) {
  const editor = await server.open(documentId, { canEdit: true });
  await editor.update(await generate(editor.getBlocks()));
}
```

`getBlocks` does not change while people keep typing. `update` merges the
operations with everything saved in the meantime, and saves them.

## Test concurrent edits

1. Open two clients from one snapshot.
2. Type in a block on one client while the other client moves that block.
3. Drop the response of a write that was saved. Reconnect the client.
4. Type without a connection and reload.
5. Open a third client from the saved copy.
6. Compare block order, IDs and text on all three.

Remote edits must not trigger another local write or become local undo entries.
