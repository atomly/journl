# Open, edit and save a note

Start with the app's existing document type, storage API and UI framework.
Choose the smallest set of editor modules that supports the task.

## Set up the app

1. Check which package manager and dependency source the app uses.
2. Add `@acme/better-editor` to the application that imports it.
3. Install compatible versions of the [peer dependencies](#check-the-peer-dependencies).
4. Import each feature by its public path, such as `@acme/better-editor/nodes/heading`.

Use the app's usual install command for its registry, local package or archive.
If the installed exports point to TypeScript or JSX, include those files in the app's compilation step.

## Check the peer dependencies

A peer dependency is a library that the app shares with BetterEditor.
Use the version ranges in the installed package's `peerDependencies`.
Check these requirements even if the app uses only part of the editor.

Install **the same release** of these five Tiptap packages. Choose a release
that satisfies all five ranges in the editor's manifest.

- `@tiptap/core`
- `@tiptap/pm`
- `@tiptap/react`
- `@tiptap/extension-collaboration`
- `@tiptap/extension-node-range`

For example, an extension can require the exact core version that it ships
with. Upgrade the five packages together. The collaboration binding
`@tiptap/y-tiptap` has its own version range.

| Other peers | Why they matter |
| --- | --- |
| `@tiptap/y-tiptap`, `yjs` | The editor and the collaboration extension share the binding's plugin keys and one Yjs instance per runtime. |
| `prosemirror-state`, `prosemirror-view` | The editor, syntax highlighter and collaboration binding share the selection and view types. |
| `zod` | Built-in validators and storage helpers use Zod. Custom nodes can still use any compatible Standard Schema validator. |
| `react`, `react-dom` | The controls share the app's rendering runtime. BetterEditor marks the React type packages as optional. |

If the package manager requires explicit peer installation, check the requirements
of the Tiptap packages too. The collaboration binding needs `prosemirror-model`
and `y-protocols`. The React adapter can require `@types/react` and
`@types/react-dom`.

If Yjs reports a duplicate import, check the installed versions first.
Then check whether the build loads the same version more than once in one process.
For example, server rendering and request handlers can each bundle a copy.

## Choose the integration

| If the app needs to… | Start with… | What the app supplies |
| --- | --- | --- |
| Read, edit or export data in a server process or worker | [Operations](operations.md) | Input data, a definition and a destination for the result |
| Mount an editor with its own UI framework | [DOM editor](editing.md#mount-a-standalone-editor) | A DOM element, a commit handler and cleanup when the view closes |
| Render React controls | [The note example below](#mount-the-editor-and-save-one-version-at-a-time) | React, React DOM, view state and a save function |
| Share edits between users | [Collaboration](collaboration.md) | Access checks, transport and durable storage |

For browser views, create the editor after the DOM element mounts.
With React Server Components, put interactive editor code on the client side.
Keep the document definition in a module that both environments can import.

`EditorContent` imports the editor stylesheet. For a DOM mount, import
`@acme/better-editor/ui/editor.css` in the browser entry. If the app generates
utility styles by scanning source files, include the editor components in that scan.
Server jobs that only process data need no stylesheet or browser APIs.

## Follow the note example

The rest of this guide uses React and one writer per note. The app loads
a JSON array, checks it and gives the editor a starting point. The user
decides when to save. The app keeps new edits available while a save runs.

Adapt the example to the app's data model. If the app already stores blocks,
use its definition when you read and save them. If it stores a different
format, convert it at the storage boundary. Test a round trip before replacing
existing data.

## Define and read the saved data

Save this module as `note.ts`. Import it in the browser and in the write
handler on the server. The definition sets the available features. The
reader checks each block. The tree check also catches repeated IDs across
different branches.

```ts
import { bold, italic } from "@acme/better-editor/nodes/formatting";
import { heading } from "@acme/better-editor/nodes/heading";
import { paragraph } from "@acme/better-editor/nodes/paragraph";
import { compose } from "@acme/better-editor/spec/compose";
import { readBlock } from "@acme/better-editor/spec/reader";
import { walkBlocks } from "@acme/better-editor/spec/tree";
import type { BlockOf } from "@acme/better-editor/spec/types";

export const note = compose(paragraph, heading, bold, italic);
export type NoteBlock = BlockOf<typeof note>;

export function readNote(input: unknown): NoteBlock[] {
  if (!Array.isArray(input)) throw new Error("Expected a list of blocks");
  const blocks = input.map((item) => readBlock(note, item));
  walkBlocks(blocks);
  return blocks;
}
```

For a new note, use `[]`. If a read fails, keep the stored value.
Show the error before you mount the editor. An empty replacement can
overwrite content that a newer version of the app understands.

## Mount the editor and save one version at a time

Use `useEditor` for a local draft or read-only preview. Its options type is
`UseEditorOptions<typeof note>`. If several people can edit it, use
[the shared view](transport.md#attach-a-react-view) instead.

Save this component as `note-editor.tsx`. The host supplies a save function
that resolves after storage succeeds. Each commit replaces the pending
snapshot. On success, clear only the snapshot that the server accepted.

```tsx
import { EditorContent } from "@acme/better-editor/ui/editor-content";
import { EditorRoot } from "@acme/better-editor/ui/editor-root";
import { useEditor } from "@acme/better-editor/ui/use-editor";
import { useState } from "react";
import { note, type NoteBlock } from "./note";

type Props = {
  initial: NoteBlock[];
  canWrite: boolean;
  save: (blocks: NoteBlock[]) => Promise<void>;
};

export function NoteEditor({ initial, canWrite, save }: Props) {
  const [pending, setPending] = useState<NoteBlock[]>();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const { editor, host, error } = useEditor({
    definition: note,
    initialBlocks: initial,
    editable: canWrite,
    onCommit: (blocks) => setPending(blocks),
  });

  const canSave = pending !== undefined && canWrite && !saving && error?.kind !== "read";

  async function persist() {
    if (!canSave) return;
    setSaving(true);
    setFailed(false);
    try {
      await save(pending);
      setPending((latest) => latest === pending ? undefined : latest);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <EditorRoot editor={editor}>
      <EditorContent ref={host} aria-label="Note" />
      {error?.kind === "read" && <p role="alert">Editing stopped. Keep this note open.</p>}
      {failed && <p role="alert">Save failed. Your edits are still here.</p>}
      {pending && <p role="status">{saving ? "Saving…" : "Unsaved edits"}</p>}
      <button type="button" onClick={persist}
        disabled={!canSave}>
        {failed ? "Retry save" : "Save"}
      </button>
    </EditorRoot>
  );
}
```

`onCommit(blocks, operations)` supplies the full result and the changes
since the previous successful callback. This example saves the full result.
If you send operations instead, keep all batches in order until the server
accepts each one.

## Connect storage

Give each standalone draft a distinct React `key`, as shown below. The hook
reads `initialBlocks` on mount. Saving a new snapshot does not replace the
editor. Finish saving before navigating to another note.

Use the app's existing storage client for reads and writes. The editor
only needs the initial blocks, the current permission and the save callback.
A local database or an application service can supply those values.

The following example uses HTTP. The URL and request methods belong to this
example. Substitute the app's endpoints and authentication method.

Save this browser example as `open-note.tsx`. Call `openNote` from a client
event handler. Render the returned element in the app. Catch read errors
in the host before you replace the current view.

```tsx
import { readNote } from "./note";
import { NoteEditor } from "./note-editor";

export async function openNote(id: string, canWrite: boolean) {
  const url = "/api/notes/" + encodeURIComponent(id);
  const response = await fetch(url);
  if (!response.ok) throw new Error("Cannot open note");
  const initial = readNote(await response.json());

  return <NoteEditor key={id} initial={initial} canWrite={canWrite}
    save={async (blocks) => {
      const result = await fetch(url, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(blocks),
      });
      if (!result.ok) throw new Error("Cannot save note");
    }}
  />;
}
```

The app supplies both endpoints. For example, a successful GET can return
this array. PUT accepts the same shape.

```json
[
  { "id": "title", "type": "heading", "props": { "level": 2 }, "content": "Trip" },
  { "id": "plan", "type": "paragraph", "content": "Book the train." }
]
```

1. Check access on every request, including PUT.
2. Call `readNote` on the request body before storage.
3. Return success only after the write completes.
4. Before navigation, let the user save or explicitly discard pending edits.

This example keeps pending edits in component state. A reload loses them.
For navigation guards, expose the pending and saving flags to the router.
If another tab can write, use conditional writes or [a shared document](collaboration.md).

The React key resets the component and its save state for a different ID.
A new `initialBlocks` value alone does not replace an open note.
For a deliberate reload of the same ID, finish pending saves first.
Then remount with a new key.

## Check the result

1. Open the sample, type in the paragraph and delay PUT.
2. Click Save. Type another word before the response arrives.
3. Check that the second edit still needs a save.
4. Make the next PUT fail. Retry the save. Reopen the note.
5. Check both edits and the original IDs.
6. Reopen with `canWrite={false}`. Check that typing cannot change the note.

Next, add [formatting and commands](controls.md) to this component.
