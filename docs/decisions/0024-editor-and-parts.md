# 0024 · Let BetterEditor provide the editor, and let apps choose its parts

Proposed · 2026-12-26

This replaces the ownership rules of [0018](0018-better-editor-definitions.md):
who owns each part, no presets, and one entry point per file. The rest of 0018
stays, such as merging, restoring edits and the stored format.

## Decision

**An app says which blocks a document can hold, how its own blocks look, and
where documents are kept. BetterEditor does the rest.** That holds in the
browser and on the server.

1. **A block is one unit.** Its definition holds everything about it that is
   not React: name, properties, content, fallback, menu entries, icons and hint.
   No other code looks for its name.
2. **The definition decides what the editor offers.** Menus, hints and stored
   schemas come from it.
3. **A part works alone inside `EditorRoot`.** It reads the editor from there and
   installs what it needs. It takes no editor, no selector and no render prop.
   A part that needs the space around the editor, such as the selection box,
   wraps the page. `EditorRoot` joins it.
4. **A part has useful content of its own.** Children replace it.
5. **What any editor would need belongs to the package.** This includes drafts, and
   links that become blocks. An app never writes an editor transaction.
6. **Whether a document can be edited never changes its layout.** That holds for the
   first paint, a lost connection, a lost permission, and while the assistant
   writes. The package decides, in one place, and an app never asks.
7. **There are few entry points**, named after what the reader wants to do.

## Why the earlier rules failed

0018 asked every app to put the editor together from small files, and forbade
presets. Journl was the only app, and it paid for that. Its editor view imported 22
files of the package and listed ten extensions in the right order. The selection
box needed a component, an extension and a selector for the page around it.
Adding a callout changed 21 files.

The rules kept Journl's behavior out of the package. They also pushed generic
editor code into Journl.

## A callout, from one line to a saved note

```diff
   quote,
+  callout,
   ...lists,
```

```mermaid
flowchart LR
    D[Definition of the callout] --> M[Slash menu, Turn into, block type]
    D --> H[Hint in an empty callout]
    D --> S[Schema for storing and for the assistant]
    D --> V[Version that finds old tabs]
```

A tab from before the change does not know the callout. The version differs, so
that tab is asked to reload. It cannot drop the block without telling anyone.

If an app wants another look, it passes a component under the same name. A wrong
name or a wrong property does not compile.

## Parts join one plugin

A part that adds behavior joins a plugin that every editor has from the start.

Tiptap can also add a plugin to a running editor. In a shared document that is not
safe. ProseMirror restarts the views of all plugins, and the one of Yjs answers by
replacing the whole document. Joining sends no transaction, so the selection, the
undo history and the shared document stay as they are.

## When a document is read-only

There are three cases: a note shown inside another note, a note that can't be saved
any more, and a note in which the assistant is writing. Loading and being offline
are not among them.

The document knows if it can be saved, so an app has no option for it. One filter
refuses this person's changes and lets changes from others through. A menu that was
already open can then do no harm, and no menu has to ask.

Journl once showed a read-only preview until the editor was ready. A table had
another width in the preview, so the page jumped when the editor arrived. Every
part of the app also asked if it might act: 86 lines in 21 files.

## How we know that it works

Browser tests decide. A flow through the app uses Playwright. A part of the package
has a story that a real browser runs. Logic without an interface is tested through
a public entry point. A test that looks inside a component says little: the first version
of this design passed every one of them, and still lost the fallback for copying a
link over plain HTTP.

## What we did not choose

- **One `<Editor>` with options.** Changing one menu would need another option.
- **A list of plugins next to the parts.** A part and its plugin can then be out of step.
- **React components in the definition.** The server would load React to check a note.
- **An option that says if a saved document can be edited.** Each app would have to
  work out when saving has stopped, and could be wrong.
- **A public way to add ProseMirror plugins.** No app needs it yet.
- **A shared preset of blocks.** Adding to it would change what every app stores.

## Consequences

- The package has more code, and an app has less.
- An icon in the definition is data, so the server loads a few kilobytes that it does not use.
- A block with a view of its own needs two files: one for its rules and one for React.
- An app that needs its own ProseMirror plugin has to ask for an entry first.
