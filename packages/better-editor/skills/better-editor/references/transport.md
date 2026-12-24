# Connect two clients to one document

This example runs in one browser tab. Each client has its own session.
A small service stores the shared state in memory. Use it to test the
save and notification paths before you connect a database.

1. Save the [handbook definition](definitions.md) as `definition.ts`.
2. Save [the session adapter](collaboration.md#open-one-browser-session-per-document) as `connect.ts`.
3. Save [the document server](collaboration.md#save-documents-on-a-server) as `server.ts`.
4. Put the following files in the same directory.

## Create a document once

Save this file as `memory.ts`. The service starts at revision zero.
Each transaction waits for the previous one. A repeated write ID is saved
once. A revision event tells the clients to read again.

```ts
import type {
  DocumentAdapter,
  StoredDocument,
} from "@acme/better-editor/collaboration/document-server";
import {
  decodeBytes,
  encodeBytes,
} from "@acme/better-editor/collaboration/document-transport";
import type { SessionEvents } from "@acme/better-editor/collaboration/session";
import { createCollaborativeDocument } from "@acme/better-editor/engine/collaboration";
import type { Transport } from "./connect";
import { definition } from "./definition";
import { createServer } from "./server";

const documentId = "handbook";
/** A state vector that has nothing. This session reads the rest itself. */
const nothing = encodeBytes(new Uint8Array([0]));

export function memory(): Transport {
  const seed = createCollaborativeDocument({
    definition,
    blocks: [{ id: "intro", type: "paragraph", content: "Start" }],
  });
  let stored: StoredDocument = {
    documentId,
    revision: 0,
    state: encodeBytes(seed.snapshot()),
    structureRevision: 0,
  };
  seed.destroy();

  const history = new Map([[0, stored.state]]);
  const listeners = new Set<SessionEvents>();
  const writes = new Set<string>();
  let last = Promise.resolve();

  const adapter: DocumentAdapter<typeof definition> = {
    load: async () => stored,
    transaction(_documentId, run) {
      const result = last.then(() =>
        run({
          load: async () => stored,
          hasWrite: async (writeId) => writes.has(writeId),
          async save(change, writeId) {
            stored = change.stored;
            writes.add(writeId);
            history.set(stored.revision, stored.state);
          },
        }),
      );
      last = result.then(() => {}, () => {});
      return result;
    },
  };
  const server = createServer(adapter);

  return {
    async commit({ id, base, update, resumes }) {
      const write = {
        id,
        base,
        documentId,
        stateVector: nothing,
        update: encodeBytes(update),
        resumes: resumes && encodeBytes(resumes),
      };
      let receipt = await server.commit(write);
      if (!receipt.saved)
        receipt = await server.commit({ ...write, baseState: history.get(base) });
      if (!receipt.saved) throw new Error("Unknown revision");
      const { revision, update: missing } = receipt.latest;
      for (const client of listeners) client.revision({ revision });
      return { revision, appliedAsSent: missing === undefined };
    },
    async catchUp() {
      return {
        revision: stored.revision,
        guardedRevision: stored.structureRevision,
        update: decodeBytes(stored.state),
      };
    },
    subscribe(events) {
      listeners.add(events);
      events.connection(true);
      return () => listeners.delete(events);
    },
    classifyError: () => "blocked",
  };
}
```

The session does not keep the version that an edit was made on, so this service
keeps old versions in `history` for `baseState`. This adapter also cannot undo a
save. In a database, the transaction does that.

The service returns the full snapshot on each read. For large documents, call
`server.read` with the state vector from the request, if there is one.

## Send an edit and read it on the second client

Save this file as `demo.ts`. Call `await demo()` in a visible browser tab.
The first flush waits for the initial read. The second flush waits for
the writer's receipt and the reader's synchronization.

```ts
import { connect } from "./connect";
import { memory } from "./memory";

export async function demo() {
  const service = memory();
  const open = () => connect(service, () => {}, () => {});
  const writer = open();
  const reader = open();
  try {
    const initial = await Promise.all([writer.flush(), reader.flush()]);
    if (initial.some((revision) => revision !== 0)) throw new Error("Open failed");
    writer.document.edit([{
      type: "update",
      id: "intro",
      data: { type: "paragraph", content: "Edited" },
    }]);
    if (await writer.flush() !== 1) throw new Error("Save failed");
    if (await reader.flush() !== 1) throw new Error("Read failed");
    return reader.document.blocks();
  } finally {
    writer.close();
    reader.close();
  }
}
```

The editor accepts plain text as input. After the round trip, the paragraph
contains a sequence of text nodes. In this example the text has no marks.

```json
[{
  "id": "intro",
  "type": "paragraph",
  "content": [{ "type": "text", "text": "Edited", "styles": {} }]
}]
```

The demo discards
its test data on failure. For user data, keep a failed session open.

## Attach a React view

For an interactive app, keep the session in a service that outlives the
views. Send `onStatus` and `onBusy` to the app's state store. Pass the current
values to the view. Mount the view after the initial read.
The hook takes `UseCollaborativeEditorOptions<D>`. The document supplies its
own definition and history. A new document instance replaces the editor view.
Keep the previous session alive until its pending writes finish.

```tsx
import type { SessionStatus } from "@acme/better-editor/collaboration/session";
import { EditorContent } from "@acme/better-editor/ui/editor-content";
import { EditorRoot } from "@acme/better-editor/ui/editor-root";
import { useCollaborativeEditor } from "@acme/better-editor/ui/use-collaborative-editor";
import type { connect } from "./connect";

type Props = {
  session: ReturnType<typeof connect>;
  status: SessionStatus;
  busy: boolean;
  canWrite: boolean;
};

export function SharedEditor({ session, status, busy, canWrite }: Props) {
  const { editor, host, error } = useCollaborativeEditor({
    document: session.document,
    editable: canWrite && (status === "ready" || status === "local"),
  });
  return (
    <EditorRoot editor={editor}>
      <p role="status">{status}{busy && " · Unsaved edits"}</p>
      {error && <p role="alert">Editing stopped. Keep this document open.</p>}
      <EditorContent ref={host} aria-label="Shared draft" />
    </EditorRoot>
  );
}
```

Use a separate React key for each session. Two views of the same document
in one app can use the same session. To test two independent writers, give
each view its own session against the same service.

## Replace the service

| In memory | In the host |
| --- | --- |
| One closure per document | Bind each request and subscription to an authorized user and document. |
| Promise queue | Lock the document in a storage transaction, across all server processes. |
| History and write IDs | Store both in the same transaction as the document. |
| Listener set | Publish after commit. Forward connection changes and unsubscribe on teardown. |
| Typed arrays | Use binary messages or encode the byte arrays for JSON. Decode them before merging. |
| Every failure stops retries | [Classify errors](collaboration.md#save-edits) so temporary failures can recover. |

Test a lost response after storage succeeds. Retry with the same ID.
Check that the revision advances only once. Then disconnect a reader,
edit on the writer and reconnect the reader. Compare both block trees.
