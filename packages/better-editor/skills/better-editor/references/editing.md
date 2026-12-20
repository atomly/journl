# Mount an editor and choose the presentation

Start with a standalone editor when the host owns the commit queue. For
shared editing, use the session's document as the source instead. Both
examples here use [the handbook definition](definitions.md).

## Mount into an existing element

```ts
import { createDocumentEditor } from "@acme/better-editor/engine/editor";
import { type Block, definition } from "./definition";

export function mount(element: HTMLElement, save: (blocks: Block[]) => void) {
  const editor = createDocumentEditor({
    element,
    definition,
    initialBlocks: [],
    extensions: [],
    onCommit: save,
  });
  return () => editor.destroy();
}
```

Call the returned cleanup on unmount. Pass an existing document's validated
blocks on open. An empty array starts fresh. Use `editable: false` for a
reader even when no save callback exists. Editability defaults to true.

## Render a custom atom in React

```tsx
import { EditorContent } from "@acme/better-editor/ui/editor-content";
import { EditorRoot } from "@acme/better-editor/ui/editor-root";
import { useBetterEditor } from "@acme/better-editor/ui/use-better-editor";
import { NodeViews, useNodeViews } from "@acme/better-editor/ui/views";
import { type Block, definition, mentions } from "./definition";

export function Draft({ save }: { save: (blocks: Block[]) => void }) {
  const views = useNodeViews(mentions);
  const { editor, host, error, configurationError, callbackError, retryCommit } =
    useBetterEditor({
      definition,
      initialBlocks: [],
      extensions: [views.extension],
      onCommit: save,
    });

  return (
    <EditorRoot editor={editor}>
      {error && <p role="alert">Editing stopped. Keep this draft open.</p>}
      {configurationError && <p role="alert">The original draft is still open.</p>}
      {callbackError !== undefined && (
        <button type="button" onClick={retryCommit}>Retry save</button>
      )}
      <EditorContent editor={editor} ref={host} aria-label="Handbook draft" />
      <NodeViews store={views}>
        {({ props }) => <strong>@{props.label}</strong>}
      </NodeViews>
    </EditorRoot>
  );
}
```

Keep the content host mounted. React renders each portal within the host's
context. For editable nodes, leave the text in ProseMirror's `contentDOM`.
Add controls beside it. Subscribe to just the state a control needs through
`useEditorSelector` from `ui/editor-root`.

## Add a command

Pass the following items to `<SlashMenu items={items} />` from
`ui/slash-menu` inside the root. Each action receives a transaction with
the slash query already removed. Return the modified transaction or
`null` to cancel. Dispatching a separate edit can leave the query behind.

```ts
import type { SlashMenuItem } from "@acme/better-editor/engine/slash-items";

export const items: SlashMenuItem[] = [
  {
    id: "signature",
    title: "Signature",
    run: ({ transaction }) => transaction.insertText("Written by me"),
  },
];
```

For remote results, supply a source function that receives the query and
`{ editor, signal }`. Use the signal to cancel stale requests. Keep the edit
itself synchronous.

## Preserve edits

- Keep extensions stable. A callback or layout change can reuse the mounted
  editor. To replace a source, definition or extension, finish pending work,
  then change `resetKey` intentionally. This clears local history.
- A synchronous `onCommit` exception retains the last delivered baseline.
  `retryCommit()` delivers the latest valid changes again. Queue asynchronous
  saves in the host and handle their failures there. Report `cause` for
  editor failures separately from a rejected configuration change.
- Resolve a retained menu target against the current editor state. Check
  editability again on activation. Keep keyboard focus and selection through
  toolbar presses. Release gestures on cancellation or remote deletion.
- Compose controls in the host. Supply `SlashMenu` with items for the chosen
  schema. Use `blockPresentationExtensions()` from `ui/block-presentation`
  and `tablePresentationExtensions()` from `ui/table-presentation` for those
  views. For syntax highlighting pass selected grammars to
  `createSyntaxHighlighting` from `engine/code-block`. Add its `extension`
  to the editor and use its `languages` for the code language picker.

Test a failed commit followed by another edit and a retry. Switch the layout
during typing and verify caret and undo. Remove a selected block remotely
while its menu is open and verify the old action cannot change another block.
