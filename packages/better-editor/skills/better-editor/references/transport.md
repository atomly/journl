# Connect two clients to one document

This example runs in one browser tab. Two clients edit the same document, and
a small service keeps it in memory. Use it to test saving and live updates
before you connect a database.

1. Save the [handbook definition](definitions.md) as `definition.ts`.
2. Save [the client](collaboration.md#open-a-saved-copy-and-edit-it) as `connect.ts`.
3. Save [the document server](collaboration.md#save-documents-on-a-server) as `server.ts`.
4. Put the following files in the same directory.

## Create a document once

Save this file as `memory.ts`. The document starts at revision zero.
Each transaction waits for the one before it. After each save, the service
tells every client what changed.

```ts
import type {
  DocumentAdapter,
  StoredDocument,
} from "@acme/better-editor/collaboration/document-server";
import { createDocumentSnapshot } from "@acme/better-editor/collaboration/document-snapshot";
import type {
  DocumentListener,
  DocumentTransport,
} from "@acme/better-editor/collaboration/document-transport";
import { definition } from "./definition";
import { createServer } from "./server";

export function memory() {
  const snapshot = createDocumentSnapshot({
    blocks: [{ id: "intro", type: "paragraph", content: "Start" }],
    definition,
    documentId: "handbook",
  });
  let stored: StoredDocument = { ...snapshot, structureRevision: 0 };
  let last: Promise<unknown> = Promise.resolve();
  const listeners = new Set<DocumentListener>();
  const writes = new Set<string>();

  const adapter: DocumentAdapter<typeof definition> = {
    load: async () => stored,
    transaction(documentId, run) {
      const result = last.then(() =>
        run({
          hasWrite: async (writeId) => writes.has(writeId),
          load: async () => stored,
          async save(change, writeId) {
            stored = change.stored;
            writes.add(writeId);
            const { revision } = stored;
            const { update } = change;
            for (const listener of listeners)
              listener.update({ documentId, revision, update });
          },
        }),
      );
      last = result.catch(() => {});
      return result;
    },
  };
  const server = createServer(adapter);

  const transport: DocumentTransport = {
    commit: (write) => server.commit(write),
    read: (documentId, stateVector) => server.read(documentId, stateVector),
    subscribe(documentId, listener) {
      listeners.add(listener);
      listener.connected(true);
      listener.update({ documentId, revision: stored.revision });
      return () => listeners.delete(listener);
    },
  };
  return { snapshot, transport };
}
```

This adapter cannot undo a save, and it announces a change right away. With a
database, the transaction undoes it, and you announce after the commit.

## Send an edit and read it on the second client

Save this file as `demo.ts`. Call `await demo()` in a browser tab.

```ts
import { connect } from "./connect";
import { memory } from "./memory";

export async function demo() {
  const { snapshot, transport } = memory();
  const writer = connect(snapshot, transport);
  const reader = connect(snapshot, transport);
  const stop = [writer.sync(), reader.sync()];
  try {
    writer.edit([{
      type: "update",
      id: "intro",
      data: { type: "paragraph", content: "Edited" },
    }]);
    await writer.flush();
    return reader.blocks();
  } finally {
    for (const it of stop) it();
  }
}
```

The clients pass no `storage`, so each one has its own edits, as two browsers
would. The editor accepts plain text as input. After the round trip, the
paragraph contains a sequence of text nodes. In this example the text has no marks.

```json
[{
  "id": "intro",
  "type": "paragraph",
  "content": [{ "type": "text", "text": "Edited", "styles": {} }]
}]
```

## Attach a React view

`useCollaborativeDocument` follows the document while the component is mounted.
`useCollaborativeEditor` shows it. The document can be edited at once, so
there is no loading state.

```tsx
import type {
  DocumentSnapshot,
  DocumentTransport,
} from "@acme/better-editor/collaboration/document-transport";
import type { EditStorage } from "@acme/better-editor/collaboration/edit-storage";
import { EditorContent } from "@acme/better-editor/ui/editor-content";
import { EditorRoot } from "@acme/better-editor/ui/editor-root";
import { useCollaborativeDocument } from "@acme/better-editor/ui/use-collaborative-document";
import { useCollaborativeEditor } from "@acme/better-editor/ui/use-collaborative-editor";
import { useSaveState } from "@acme/better-editor/ui/use-save-state";
import { definition } from "./definition";

type Props = {
  snapshot: DocumentSnapshot;
  transport: DocumentTransport;
  storage: EditStorage;
  canWrite: boolean;
};

export function SharedEditor({ snapshot, transport, storage, canWrite }: Props) {
  const document = useCollaborativeDocument({
    definition,
    snapshot,
    storage,
    transport,
  });
  const { editor, host, error } = useCollaborativeEditor({
    document,
    editable: canWrite,
  });
  const { unsaved } = useSaveState(storage);
  return (
    <EditorRoot editor={editor}>
      <p role="status">{unsaved ? "Saving" : "Saved"}</p>
      {error && <p role="alert">This document cannot be shown.</p>}
      <EditorContent ref={host} aria-label="Shared draft" />
    </EditorRoot>
  );
}
```

- Keep `transport` and `storage` the same between renders.
- A snapshot with another `documentId` switches to that document. The edits
  of the previous one are still sent.
- A newer snapshot of the same document is taken over. An older one is ignored.
- Two views of one document share their edits if they use the same `storage`.

## Replace the service

| In memory | In the host |
| --- | --- |
| One closure per document | Bind each request and subscription to an authorized user and document. |
| Promise queue | Lock the document in a storage transaction, across all server processes. |
| Document and write IDs | Store both in the same transaction. |
| Listener set | Publish after commit. [Forward connection changes](collaboration.md#follow-other-writers) and unsubscribe on teardown. |
| Direct calls | Send the same objects as JSON. Validate them on the server. |
| Errors pass through | [Throw a `DocumentError`](collaboration.md#say-which-failures-are-final) if trying again cannot help. |

Test a lost response after storage succeeds. The client sends the same ID
again, and the revision advances only once. Then disconnect a reader, edit on
the writer and reconnect the reader. Compare both block trees.
