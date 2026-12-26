# Mount an editor

Use a standalone editor when the host owns the save queue. For shared editing,
use a [shared document](collaboration.md), which saves itself.
The examples use the [handbook definition](definitions.md).

## Mount a standalone editor

```ts
import { createEditor } from "@acme/better-editor/engine/editor";
import { type Block, definition } from "./definition";

export function mount(element: HTMLElement, save: (blocks: Block[]) => void) {
  const editor = createEditor({
    element,
    definition,
    initialBlocks: [],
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
import { useEditor } from "@acme/better-editor/ui/use-editor";
import { NodeViews, useNodeViews } from "@acme/better-editor/ui/views";
import { type Block, definition, mentions } from "./definition";

export function Draft({ save }: { save: (blocks: Block[]) => void }) {
  const views = useNodeViews(mentions);
  const { editor, error } = useEditor({
    definition,
    initialBlocks: [],
    extensions: [views.extension],
    onCommit: save,
  });

  return (
    <EditorRoot editor={editor}>
      {error && <p role="alert">Editing stopped. Keep this draft open.</p>}
      <EditorContent aria-label="Handbook draft" />
      <NodeViews store={views}>
        {({ props }) => <strong>@{props.label}</strong>}
      </NodeViews>
    </EditorRoot>
  );
}
```

Keep `EditorContent` mounted. Each portal uses the React context of the host.
Pass `fallback` to `NodeViews` to show something when a node's properties
fail its schema. Without it, that node renders nothing.
For an editable node, leave the text in the ProseMirror `contentDOM`.
Place controls beside the text.

Use `useEditorSelector` from `ui/editor-root` to subscribe to the state
that each control needs.

## Add a slash command

Import `SlashMenu` from `ui/slash-menu`. `<SlashMenu />` inside `EditorRoot`
offers every block whose [definition](definitions.md#say-what-menus-and-hints-show)
has a `menu`. Pass `items` to offer other commands. Include only commands that
the document supports.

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

Items next to each other with the same `group` share a heading. `shortcut`
shows what a person can type instead. Set `onlyWhenTyped` on an item to leave
it out until something follows the `/`. `icon` shows before the title.
`defaultSlashItems(definition)` returns the items of the blocks, to put your own
commands between them.

For remote results, supply a source function that accepts the query and
`{ editor, signal }`. Use the signal to cancel obsolete requests.
Keep the edit synchronous.

## Choose optional views

- Use `blockPresentationExtensions()` from `ui/block-presentation` for block controls.
- Use `tablePresentationExtensions()` from `ui/table-presentation` for table layout.
- For syntax highlighting, pass the selected grammars to `createSyntaxHighlighting` from `engine/code-block`.
  Add the returned `extension` to the editor. Use `languages` for the language picker.

## Preserve edits

For a standalone draft, render `<Draft key={note.id} save={save} />`.
Use a stable key for the same note. The hook reads the initial blocks once.
It uses the latest callback for the current draft. Two notes can have the same
definition, so a callback change alone cannot identify a different note.

Keep the definition and extension instances stable. The editor ignores changes
to them and warns during development. Finish pending writes before changing
the key. A new key resets selection and local undo history.
Change `editable` to update permissions without remounting.

For [shared editing](transport.md#attach-a-react-view), pass the document from
`useCollaborativeDocument` to `useCollaborativeEditor`. Replacing the document
replaces the view automatically. The document retries and recovers by itself.

If a hook returns an `error`, the content cannot be read and editing stopped.
Preserve `error.original`. If the editor is visible, let the user copy their
work. Inspect `error.cause` before reopening.

A standalone `onCommit` must not throw. Queue saves in the host and handle
failures there. Every call has all blocks, so keep the latest ones and save
them again. A bad extension, an unexpected mount
exception or an internal failure while editing goes to the nearest React error
boundary. Fix the integration before retrying. Do not log document contents.

## Test recovery and focus

1. Make a save fail. Edit the document again. Save the latest blocks.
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
