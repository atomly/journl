---
name: better-editor
description: >
  Use this skill to integrate @acme/better-editor into an application.
  Use it to load and save blocks, build a toolbar, extend a document definition,
  render React views, export content or synchronize clients with a server.
metadata:
  purpose: Keep one document definition across editing, presentation, export and collaboration.
  type: core
  library: '@acme/better-editor'
  library_version: '0.0.0'
sources:
  - 'atomly/journl:packages/better-editor/src/spec/*.ts'
  - 'atomly/journl:packages/better-editor/src/nodes/*.ts'
  - 'atomly/journl:packages/better-editor/src/engine/editor.ts'
  - 'atomly/journl:packages/better-editor/src/engine/compile.ts'
  - 'atomly/journl:packages/better-editor/src/engine/collaboration.ts'
  - 'atomly/journl:packages/better-editor/src/engine/slash-items.ts'
  - 'atomly/journl:packages/better-editor/src/engine/block-entries.ts'
  - 'atomly/journl:packages/better-editor/src/engine/commands.ts'
  - 'atomly/journl:packages/better-editor/src/ui/editor-root.tsx'
  - 'atomly/journl:packages/better-editor/src/ui/command-button.tsx'
  - 'atomly/journl:packages/better-editor/src/ui/slash-menu.tsx'
  - 'atomly/journl:packages/better-editor/src/serialization/*.ts'
  - 'atomly/journl:packages/better-editor/src/ui/use-editor.ts'
  - 'atomly/journl:packages/better-editor/src/ui/use-collaborative-document.ts'
  - 'atomly/journl:packages/better-editor/src/ui/use-collaborative-editor.ts'
  - 'atomly/journl:packages/better-editor/src/ui/use-save-state.ts'
  - 'atomly/journl:packages/better-editor/src/ui/use-editor-engine.ts'
  - 'atomly/journl:packages/better-editor/src/ui/views.tsx'
  - 'atomly/journl:packages/better-editor/src/collaboration/*.ts'
---

# Integrate BetterEditor

The host is the application that uses BetterEditor. Its document definition
lists the content that the editor accepts.

1. Identify the host's UI framework, document format and save path.
2. Find the document definition in the host.
3. If the host has no definition, create a module that the browser and server can both import.
4. Use the same definition for editing, exports, server jobs and temporary replicas.

## Choose a starting point

- **Build a React editor.** Follow [Open, edit and save a note](references/getting-started.md).
  Then add [a toolbar and slash menu](references/controls.md).
- **Use an existing editor.** Find its definition and save path first.
  Follow [Mount an editor](references/editing.md) for DOM mounts, custom views and lifecycle changes.
- **Work without a browser.** Use [operations](references/operations.md) to change a tree or export it.
- **Allow multiple writers.** Start with [a shared document in React](references/transport.md).
  Use [collaboration](references/collaboration.md) to connect the same clients to persistent storage.

The guides use two examples. The note uses built-in content.
The handbook adds a custom mention and a callout. Replace the example
definition with the host's definition when integrating an existing app.

## Prepare the host

Follow the [setup steps](references/getting-started.md#set-up-the-app) for the host's environment.
Use the host's package manager, build tools and storage client.
The examples use TypeScript. The handbook uses Zod for custom properties.
Other validators can implement the same Standard Schema interface.

When Intent loads only this page, use
`intent load @acme/better-editor#better-editor --path` to locate the file.
Open the relevant guide in its adjacent `references/` directory.

## Start with a paragraph

Save this module as `paragraph.ts`. The same definition works in a browser,
a server request handler and a background job.

```ts
import { paragraph } from "@acme/better-editor/nodes/paragraph";
import { compose } from "@acme/better-editor/spec/compose";
import { readBlock } from "@acme/better-editor/spec/reader";
import { walkBlocks } from "@acme/better-editor/spec/tree";
import type { BlockOf } from "@acme/better-editor/spec/types";

export const definition = compose(paragraph);
export type Block = BlockOf<typeof definition>;

export function read(input: unknown): Block[] {
  if (!Array.isArray(input)) throw new Error("Expected blocks");
  const blocks = input.map((value) => readBlock(definition, value));
  walkBlocks(blocks);
  return blocks;
}
```

A **block** has a stable ID, a body and optional child blocks. A paragraph
is a block. An **inline node** appears within a line of text. A **mark**
formats a range of text.

The editor treats an **atom** as one unit. A mention is an inline atom.
A card can be a block atom with child blocks.

## Try the editor in a browser

Give the editor an empty element and an array of saved blocks.
This example keeps the latest edit in memory. The host can request
a snapshot for storage or an HTML export for display.

```ts
import { createEditor } from "@acme/better-editor/engine/editor";
import { interchange } from "@acme/better-editor/serialization/interchange";
import "@acme/better-editor/ui/editor.css";
import { definition, read } from "./paragraph";

export function open(element: HTMLElement, input: unknown) {
  let blocks = read(input);
  const editor = createEditor({
    element,
    definition,
    initialBlocks: blocks,
    onCommit(next) {
      blocks = next;
    },
  });
  return {
    snapshot: () => structuredClone(blocks),
    html: () => interchange(definition).html(blocks),
    destroy: () => editor.destroy(),
  };
}
```

1. Call `const draft = open(element, [])` after the element mounts.
2. Type a sentence. Compare `draft.snapshot()` with `draft.html()`.
3. Save the array from `draft.snapshot()` in the host.
4. Call `draft.destroy()` when you remove the view.
5. Pass the saved array to `open` to resume editing.

For a local React draft, use [`useEditor`](references/getting-started.md#mount-the-editor-and-save-one-version-at-a-time).
For a shared document, use [`useCollaborativeEditor`](references/transport.md#attach-a-react-view).
Call each hook in its own component. If a preview becomes a shared editor,
switch components so React can release the preview.
Mount a single editor for each view.

## Choose the modules

All paths below start with `@acme/better-editor/`.

| What you need | Where to start |
| --- | --- |
| Supported content and types | [Definitions](references/definitions.md) uses `nodes/*`, `spec/compose` and `spec/types`. |
| Validation and batch changes | [Operations](references/operations.md) uses `spec/reader` and `spec/tree`. |
| HTML, Markdown and Tiptap conversion | [Formats](references/operations.md#choose-a-format) uses `serialization/*`. |
| A browser with its own UI | [DOM mount](references/editing.md#mount-a-standalone-editor) uses `engine/editor`. |
| React layout and custom nodes | [React views](references/editing.md#render-a-custom-atom-in-react) uses `ui/use-editor` and `ui/views`. |
| App services | [Directory lookup](references/editing.md#connect-a-host-service-to-a-custom-node) connects a search API to a custom inline node. |
| Buttons, menus and keyboard actions | [Controls](references/controls.md) uses `engine/commands` and `ui/*`. |
| Shared editing and server writes | [Collaboration](references/collaboration.md) uses `collaboration/*` and `ui/use-collaborative-document`. |

Choose one save path per document. A standalone editor gives the app
blocks and operations through `onCommit`. A shared editor saves through its
document's transport. Saving both independently can overwrite edits.

## Handle missing views and unknown content

The host controls permissions, routing, network calls, storage and layout.
A view controls how a node appears. The definition determines whether the
editor can read the node.

- If an atom has no custom view, use its text fallback.
- If the definition does not recognize a node, stop the read.
- Keep the original input for recovery.
- Do not save a partial document.

For each custom atom, test a copy, a paste and a save. Reopen the document.
Check the atom's target, the number of occurrences and the position of the next character.
