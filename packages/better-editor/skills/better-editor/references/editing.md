# Mount an editor

Use a standalone editor when the host owns the save queue. For shared editing,
use the document from the [collaboration session](collaboration.md).
The examples use the [handbook definition](definitions.md).

## Mount a standalone editor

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

- For a new document, pass an empty array as `initialBlocks`.
- For an existing document, pass only blocks that meet the document definition.
- For a read-only view, set `editable: false`. The default is `true`, even without a save callback.
- When the host removes the view, call the cleanup function that `mount` returns.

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

Keep `EditorContent` mounted. Each portal uses the React context of the host.
For an editable node, leave the text in the ProseMirror `contentDOM`.
Place controls beside the text.

Use `useEditorSelector` from `ui/editor-root` to subscribe to the state
that each control needs.

## Add a slash command

Import `SlashMenu` from `ui/slash-menu`. Render `<SlashMenu items={items} />`
inside `EditorRoot`. Include only commands that the document supports.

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

The editor removes the slash query from the transaction before it calls
`run`. Return the modified transaction to apply the edit. Return `null`
to cancel. A separate transaction can leave the query in the document.

For remote results, supply a source function that accepts the query and
`{ editor, signal }`. Use the signal to cancel obsolete requests.
Keep the edit synchronous.

## Choose optional views

- Use `blockPresentationExtensions()` from `ui/block-presentation` for block controls.
- Use `tablePresentationExtensions()` from `ui/table-presentation` for table layout.
- For syntax highlighting, pass the selected grammars to `createSyntaxHighlighting` from `engine/code-block`.
  Add the returned `extension` to the editor. Use `languages` for the language picker.

## Preserve edits

Keep extensions stable across renders. A callback or layout change can reuse
the mounted editor. To replace the source, definition or extensions, finish
pending work first. Then change `resetKey`. This clears local history.

If `onCommit` throws synchronously, the editor retains the last successful
snapshot as its baseline. Call `retryCommit()` to deliver the latest valid
changes. The host must queue asynchronous saves and handle their failures.

| Signal | Meaning |
| --- | --- |
| `error` and `cause` | The editor could not open or process content safely. |
| `configurationError` | The editor rejected a change to the current configuration. The original view remains available. |
| `callbackError` | The commit callback threw an exception. |

## Test recovery and focus

1. Make the commit callback fail. Edit the document again. Retry the commit.
2. Change the layout while typing. Check the caret position and undo history.
3. Open a block menu. Remove that block from another client. Check that the menu cannot change another block.

Resolve the menu target against the current state when the user activates
the action. Check that the user can still edit the target. Preserve keyboard
focus and selection during toolbar actions. Release the gesture if the user
cancels it or another client removes its target.

## Connect a host service to a custom node

The handbook view above displays a mention. To let the user insert one,
connect the slash menu to the app's directory. The host supplies the
search function. The definition checks the properties that enter the document.

Save this file as `people.ts`. The example expects the service to return
an array of people. The host must check who can read the directory.

```ts
import type { SlashItemSource } from "@acme/better-editor/engine/slash-items";
import { z } from "zod/v4";

type Search = (query: string, signal: AbortSignal) => Promise<unknown>;
const people = z.array(z.object({ userId: z.string(), label: z.string() }));

export function mentionItems(search: Search): SlashItemSource {
  return async (query, { signal }) => {
    if (query.length < 2) return [];
    const matches = people.parse(await search(query, signal));
    return matches.map((props) => ({
      id: "mention-" + props.userId,
      title: props.label,
      run({ editor, transaction }) {
        const node = editor.schema.nodes.mention;
        const { $from } = transaction.selection;
        if (!node || !$from.parent.canReplaceWith($from.index(), $from.index(), node))
          return null;
        return transaction.replaceSelectionWith(node.create({ props }));
      },
    }));
  };
}
```

This adapter connects the service to the handbook editor. Save it as
`directory.tsx`. The endpoint returns objects such as
`{ "userId": "42", "label": "Ada" }` in a JSON array.

```tsx
import { SlashMenu } from "@acme/better-editor/ui/slash-menu";
import { mentionItems } from "./people";

const items = mentionItems(async (query, signal) => {
  const result = await fetch("/api/people?q=" + encodeURIComponent(query), { signal });
  if (!result.ok) throw new Error("Directory unavailable");
  return result.json();
});

export function Directory() {
  return <SlashMenu items={items} errorContent="Directory unavailable" />;
}
```

1. Import `Directory` in the module that defines `Draft`.
2. Render `<Directory />` inside `EditorRoot`, beside `EditorContent`.
3. Type `/Ad`. Select Ada. Inspect the blocks that reach `save`.
4. Check that the mention stores both `userId` and `label`.
5. Export the document with [interchange](operations.md). Check that the text contains `@Ada`.

The lookup can take time. The menu cancels obsolete requests.
The insertion uses the current selection when the user chooses a result.
Avoid storing a transaction while a request runs.

If the app also handles file uploads, keep upload progress in the app.
After upload, check the destination again. Store a durable URL in the media
block. Keep temporary browser URLs out of the saved content.
