# Edit one document with several people

BetterEditor has a server and a browser client for shared documents. They
save, merge, retry, follow other writers and keep unsent edits on the device.
The host says three things: where documents are kept, who is asking, and how
its server processes tell each other that something changed.

## Build a complete app

This app keeps notes in memory. It has every part that a real one has. Save
the [handbook definition](definitions.md) as `definition.ts` first. The server
and the browser both import it.

### The server

Save this module as `documents.ts`.

```ts
import {
  createDocumentServer,
  type StoredDocument,
} from "@acme/better-editor/server";
import { definition } from "./definition";

const notes = new Map<string, StoredDocument>();
const writes = new Set<string>();
const processes = new Set<(message: string) => void>();

export const documents = createDocumentServer({
  definition,
  notifications: {
    async publish(message) {
      for (const receive of processes) receive(message);
    },
    subscribe: async (receive) => void processes.add(receive),
  },
  storage: {
    load: async (id) => notes.get(id),
    revisions: async (ids) => ids.flatMap((id) => notes.get(id) ?? []),
    transaction: (id, _account, run) =>
      run({
        addWrite: async (writeId) => void writes.add(writeId),
        hasWrite: async (writeId) => writes.has(writeId),
        load: async () => notes.get(id),
        save: async (stored) => void notes.set(id, stored),
        tx: undefined,
      }),
  },
});
```

One process that never waits inside a transaction needs no lock. Replace this
storage before you use the app: see [Keep documents in a database](#keep-documents-in-a-database).

### The route

The handlers take a `Request` and return a `Response`. In Next.js, save this
module as `app/api/documents/[action]/route.ts`. `getSession` is the host's own.

```ts
import { documents } from "~/documents";
import { getSession } from "~/session";

export const { GET, POST } = documents.handlers({
  authorize: async (request) => (await getSession(request))?.user.id,
});
```

`authorize` runs again before the stream sends anything. Do not answer from a
cache, or someone who signed out keeps receiving edits.

In another framework, send the `GET` and `POST` requests below
`/api/documents/` to these functions.

### The browser

Save this module as `client.ts`.

```ts
"use client";

import { createDocumentClient } from "@acme/better-editor/collaboration";
import { createDocumentHooks } from "@acme/better-editor/react";
import { definition } from "./definition";

export const documentClient = createDocumentClient({
  definition,
  async fetch(input, init) {
    const response = await fetch(input, init);
    // Nobody is signed in any more. Unsent edits stay on the device.
    if (response.status === 401) window.location.assign("/sign-in");
    return response;
  },
  url: "/api/documents",
});
export const { DocumentProvider, useDocument, useSaveState } =
  createDocumentHooks(documentClient);
```

`fetch` is optional. Every request goes through it, except the event stream.

Render `<DocumentProvider account={user.id}>` once, above the routes. Load the
saved copy on the server with `documents.for(user.id).load(noteId)` and pass
it to the page. The answer has `damaged: true` instead if the stored blocks
can't be read. They are unchanged, so show a message and no editor.

```tsx
"use client";

import type { DocumentSnapshot } from "@acme/better-editor/collaboration";
import { EditorContent } from "@acme/better-editor/ui/editor-content";
import { EditorRoot } from "@acme/better-editor/ui/editor-root";
import { useCollaborativeEditor } from "@acme/better-editor/ui/use-collaborative-editor";
import { useDocument, useSaveState } from "./client";

export function Note({ snapshot }: { snapshot: DocumentSnapshot }) {
  const { document, editable } = useDocument(snapshot);
  const { editor } = useCollaborativeEditor({ document, editable });
  const { problem, state } = useSaveState();
  return (
    <EditorRoot editor={editor}>
      <p role="status">{problem ? problem.kind : state}</p>
      <EditorContent aria-label="Note" />
    </EditorRoot>
  );
}
```

A **snapshot** is a saved copy of one document, as plain JSON. The document can
be edited at once, with or without a connection, so there is no loading state.
A document that nobody opened before starts with one empty paragraph.

If a save fails after the person left the page, the save state says where the
note is. That is the address of the page that showed it. A page that shows
several documents passes one for each: `useDocument(snapshot, { href })`.

`document` can also be read and changed without the editor:

| Function | Use |
| --- | --- |
| `blocks()` | Read the document as it is on screen |
| `edit(operations)` | Apply all operations or none. It says whether anything changed. |
| `saveNow()` | Wait until every edit made so far is saved. It throws a `NotSavedError` if that fails, and the edits stay queued. |

Passing another document to `useCollaborativeEditor` replaces the view. If
the old view had focus, the new one takes it, with the caret in the same
block, or at the end if the new document lacks that block.

## Keep documents in a database

`storage` has three functions. Each one gets the account that asks.

- `load` reads the latest version. It needs no lock.
- `revisions` returns the revision of each document that the account may see.
- `transaction` locks the document, calls `run` and returns its result. If
  `run` throws, undo everything and pass the error on.

In `load` and `transaction`, check that the account may edit the document.
Throw `DocumentError("missing")` if it may not, or if there is no such
document. Return undefined if the document exists and was never opened.

Inside the transaction, `save` gets the new state and what the write changed.
`addWrite` stores the ID of a write, and `hasWrite` looks for it. Never delete
these IDs while a device can still send that write again.
`change` is absent if only the stored form changes. Update rows, search or links
from `change.before` and `change.after` in the same transaction.

If the app has writing from before it used BetterEditor, return its blocks from
`loadBlocks`. They are read once, when the document is opened for the first time.

If a write can never be stored, throw `DocumentError("refused")`. The person
can then copy the text. Any other error is tried again later.

### Tell other server processes

`publish` gets the transaction. Send the message so that it arrives only after
a commit. With PostgreSQL, `pg_notify` in the transaction does that.
`subscribe` resolves once messages arrive. Call `lost` when the connection
ends, and browsers reconnect and catch up. If messages have a size limit, set
`maxBytes`.

## Send your own events

An event of the host travels on the connection that brings the edits. Describe
it once, in a module that both sides import.

```ts
import { defineDocumentEvent } from "@acme/better-editor/collaboration";
import { z } from "zod/v4";

export const archived = defineDocumentEvent(
  "archived",
  z.object({ archived: z.boolean() }),
);
```

- On the server, call `documents.announce(archived, [documentId], tx)` in the
  transaction that makes the change.
- If the event has a current value, pass `events: [sendCurrent(archived, readArchived)]`
  to `createDocumentServer`. A browser that was away then gets the latest value.
  `readArchived` returns the values that the account may see. A title that other
  people can change, kept beside the document, reaches open tabs this way.
- In React, `useDocumentEvent(archived, documentId, ({ archived }) => …)`
  listens while the component is mounted. It comes from `createDocumentHooks`.

## Edit from a server process

An agent uses the same object as the browser route.

```ts
import type { Operation } from "./definition";
import { documents } from "./documents";

export async function edit(
  account: string,
  documentId: string,
  generate: (blocks: unknown[]) => Promise<Operation[]>,
  signal: AbortSignal,
) {
  const draft = await documents.for(account).open(documentId);
  const operations = await generate(draft.blocks);
  return draft.save(operations, { id: crypto.randomUUID(), signal });
}
```

`draft.blocks` does not change while people keep typing. `save` merges the
operations with everything saved in the meantime. Repeat an `id` to save the
same work only once. An unchanged batch returns `changed: false`.

## Say whether edits are saved

`useSaveState()` covers every document of the account in this tab.
`state` is `saving` while something is on its way. If there is a `problem`, its
`kind` says what to offer:

| `problem.kind` | What the host should do |
| --- | --- |
| `offline` | Say that edits are not saved yet. Typing continues, and BetterEditor tries again. |
| `outdated` | Offer to reload. The edits come back. |
| `missing`, `refused` | Let the person copy the text from the editor. Then call `problem.discard()`. |
| `stopped` | The editor failed. Let the person copy the text and open the document again. |

`problem.unsaved` says whether something still waits. `problem.href` is where
the document is. `useDocument` sets `editable` to false when trying again cannot
help, and `missing` when the document is gone.

## Sign out

Unsent edits stay on the device, separately for each account, and are sent when
that account is back. Before someone signs out, use
`documentClient.for(user.id)`:

- `hasUnsaved()` says whether signing out would lose edits. Ask first.
- `forget()` deletes them. Do not call it when a session expires.

## Deploy a new definition

A browser that is open during a deployment is told to reload if its definition
can no longer exchange edits with the server. BetterEditor works that out from
the definition, so there is no version number to keep. It can't see a rule
that JSON Schema can't express, such as a Zod `refine`. If such a browser can
start other work, such as an agent, send `documentClient.version` with it and
compare it with `documents.version`.

## Test concurrent edits

1. Open one note in two browsers.
2. Type in a block in one while the other moves that block.
3. Drop the response of a write that was saved. Reconnect.
4. Type without a connection and reload.
5. Open a third browser.
6. Compare block order, IDs and text in all three.

Remote edits must not cause another write or become undo steps here.
