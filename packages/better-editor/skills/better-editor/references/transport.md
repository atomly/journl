# Show a shared document in React

1. Save the [handbook definition](definitions.md) as `definition.ts`.
2. Save [the server](collaboration.md#save-documents-on-a-server) as `server.ts`, and
   [its route](collaboration.md#answer-the-browser).
3. Create [the connection](collaboration.md#reach-the-server) .
   Pass its `transport` and `storage` to the component below.
4. Send the snapshot with the page: `{ documentId, ...value }`, where `value` is
   what your handlers stored.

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
  const { editor, error } = useCollaborativeEditor({
    document,
    editable: canWrite,
  });
  const { unsaved } = useSaveState(storage);
  return (
    <EditorRoot editor={editor}>
      <p role="status">{unsaved ? "Saving" : "Saved"}</p>
      {error && <p role="alert">This document cannot be shown.</p>}
      <EditorContent aria-label="Shared draft" />
    </EditorRoot>
  );
}
```

- Keep `transport` and `storage` the same between renders.
- A snapshot with another `documentId` switches to that document. The edits
  of the previous one are still sent.
- A newer snapshot of the same document is taken over. An older one is ignored.
- Two views of one document share their edits if they use the same `storage`.

## Check it with two browsers

Open the same document in two browsers and type in one. Then stop the server
after it stored an edit and before it answered. The browser sends the edit again, and
the revision advances only once. Disconnect the other browser, go on typing and
connect it again. Compare both block trees.
