# Add editor controls

Use the [note editor](getting-started.md) for this example. The definition
already allows bold and italic. Adding a toolbar makes those actions visible.
Changing the toolbar leaves the saved document format intact.

## Use a built-in command and add your own

Save this component as `note-tools.tsx`. The Indent command moves a block
under its previous sibling. The first sibling has no such destination.

```tsx
import type { EditorCommand } from "@acme/better-editor/engine/actions";
import {
  canIndentBlock,
  indentBlock,
  selectedBlock,
} from "@acme/better-editor/engine/commands";
import { CommandButton } from "@acme/better-editor/ui/command-button";
import { useEditorSelector } from "@acme/better-editor/ui/editor-root";
import { EditorToolbar } from "@acme/better-editor/ui/editor-toolbar";
import { BoldButton, ItalicButton } from "@acme/better-editor/ui/mark-button";
import { SlashMenu } from "@acme/better-editor/ui/slash-menu";
import { items } from "./items";

const indent: EditorCommand = {
  canRun: (editor) => canIndentBlock(editor.state),
  run(editor) {
    const change = indentBlock(editor.state);
    if (change) editor.view.dispatch(change);
  },
};

export function NoteTools() {
  const id = useEditorSelector((editor) => selectedBlock(editor.state)?.id);
  return (
    <>
      <EditorToolbar aria-label="Format note">
        <BoldButton>Bold</BoldButton>
        <ItalicButton>Italic</ItalicButton>
        <CommandButton command={indent}>Indent</CommandButton>
      </EditorToolbar>
      <SlashMenu items={items} />
      {id && <small>Current block {id}</small>}
    </>
  );
}
```

1. Save the [slash command](editing.md#add-a-slash-command) as `items.ts`.
2. Import `{ NoteTools }` from `"./note-tools"` in `note-editor.tsx`.
3. Insert `{canWrite && <NoteTools />}` immediately before `EditorContent` inside `EditorRoot`.
4. Select text in the second block. Apply bold. Click Indent.
5. Save the note. Check the first block's `children` and the styles on the selected text.
6. Type `/sig` in an empty paragraph. Choose Signature. Undo the insertion.

`EditorRoot` supplies the editor to descendants. The selector reads a single
ID, so moving the caret within that block keeps the same result.
`CommandButton` checks editability and `canRun` again on activation.
After a command, it returns focus to the editor.

For a toggle, supply `isActive` to expose its pressed state. For a control
outside the toolbar, use `useEditorCommand` from `ui/use-editor-command`.
Connect its `disabled`, `active` and `run` values to the control.
Use `onActionError` on `EditorRoot` to report command exceptions.

## Change the presentation

For a toolbar that follows selected text, set `mode="floating"` and
`visibility="selection"` on `EditorToolbar`. Keep one `EditorContent`
mounted while the layout changes.

For a menu that can stay open during another user's edit, keep the block ID.
Find the current block again when the user selects an action. Cancel the
action if the block disappeared or the user lost write access.

## Select whole blocks with the mouse

Put `BlockMarquee` around the page. It renders a `div`, and a drag can start
in all of its blank space, including the margins beside the editor.

```tsx
import { BlockMarquee } from "@acme/better-editor/ui/block-marquee";

<BlockMarquee className="page">
  <h1>{title}</h1>
  <EditorRoot editor={editor}>
    <EditorContent />
  </EditorRoot>
</BlockMarquee>;
```

A drag that starts in blank space selects each block it touches and everything
inside those blocks. An empty block and the space beside a short line are
blank too. A drag from text, or from close to it, still selects text. Nothing
happens on touch screens, where a drag scrolls.

One `BlockMarquee` can hold several editors, such as the days of a journal. A
drag selects in the editor at the height of the press.

Commands that work on the selection, such as Indent, then change all the
selected blocks. Backspace removes them and Escape returns to a text cursor.
Set `--better-editor-block-selection` to change the highlight.

## Hint at what to write

`placeholderExtension` shows a hint in an empty block that has the cursor or
the mouse over it. A document with a single empty paragraph always shows it.
Each hint names the block's type unless you supply `text`:

```ts
import {
  blockPlaceholder,
  placeholderExtension,
} from "@acme/better-editor/engine/placeholder";

const placeholder = placeholderExtension.configure({
  text: (body) =>
    body.type.name === "paragraph"
      ? "Type text or / for commands"
      : blockPlaceholder(body),
});
```

Pass `emptyDocument`, a function, to say something else in a document with
nothing in it.

## Add lists, tables and code

This optional module extends `note.ts`. The host imports a JavaScript grammar
directly, so add `highlight.js` to its dependencies.

```ts
import { createSyntaxHighlighting } from "@acme/better-editor/engine/code-block";
import { codeBlock } from "@acme/better-editor/nodes/code-block";
import { checkListItem } from "@acme/better-editor/nodes/lists";
import { table } from "@acme/better-editor/nodes/table";
import { compose } from "@acme/better-editor/spec/compose";
import { blockPresentationExtensions } from "@acme/better-editor/ui/block-presentation";
import { tablePresentationExtensions } from "@acme/better-editor/ui/table-presentation";
import javascript from "highlight.js/lib/languages/javascript";
import { note } from "./note";

export const richNote = compose(...note, checkListItem, table, codeBlock);
const highlighting = createSyntaxHighlighting({ javascript });
export const languages = highlighting.languages;
export const extensions = [
  ...blockPresentationExtensions(),
  ...tablePresentationExtensions(),
  highlighting.extension,
];
```

For an app with a separate server build, move `richNote` and its node
imports into the shared definition module. Keep the presentation imports
and grammar in the browser module.

1. Use `richNote` in the reader, the editor and the server.
2. Derive the block type from `typeof richNote`.
3. Pass `extensions` to `useEditor` or `useCollaborativeEditor` at mount.
4. Supply `languages` to the host's language picker.
5. Open a checklist with `props: { checked: false }`. Click the checkbox and save.

The list view supplies the checkbox. The table view wraps the grid for
layout. For row and column actions, see `ui/table-controls-root` and
`engine/table-actions`. Code stays readable if its grammar is absent.

The editor checks the final schema against the definition. If an extension
adds a stored attribute or node, declare the data in the definition first.
Use extensions for behavior and presentation. Keep their identities stable.
