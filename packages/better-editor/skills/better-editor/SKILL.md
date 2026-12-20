---
name: better-editor
description: >
  Use this skill to integrate @acme/better-editor into an application.
  It covers custom content, headless edits, exports, browser editors, React views
  and collaboration between clients and a server.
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
  - 'atomly/journl:packages/better-editor/src/serialization/*.ts'
  - 'atomly/journl:packages/better-editor/src/ui/use-better-editor.ts'
  - 'atomly/journl:packages/better-editor/src/ui/views.tsx'
  - 'atomly/journl:packages/better-editor/src/collaboration/*.ts'
---

# Integrate BetterEditor

The host is the application that uses BetterEditor. Its document definition
lists the content that the editor accepts.

1. Find the document definition in the host.
2. If the host has no definition, create a module that the browser and server can both import.
3. Use the same definition for editing, exports, server jobs and temporary replicas.

## Prepare the host

Add `@acme/better-editor` to the host's dependencies. For a package in the
same pnpm workspace, use `workspace:*`. For an external application, select
a release or a package archive that contains the required modules.

Check the peer dependencies in the package manifest. Import each module
by its path in the package exports. The examples use TypeScript.
The handbook example also imports Zod.

## Start with a paragraph

```ts
import { paragraph } from "@acme/better-editor/nodes/paragraph";
import { compose } from "@acme/better-editor/spec/compose";
import type { BlockOf } from "@acme/better-editor/spec/types";

export const definition = compose(paragraph);
export type Block = BlockOf<typeof definition>;
```

A **block** has a stable ID, a body and optional child blocks. A paragraph
is a block. An **inline node** appears within a line of text. A **mark**
formats a range of text.

The editor treats an **atom** as one unit. A mention is an inline atom.
A card can be a block atom with child blocks.

## Choose a guide

| Task | Guide |
| --- | --- |
| Define blocks, marks and custom nodes | [Definitions](references/definitions.md) |
| Read, edit or export blocks without a browser | [Operations](references/operations.md) |
| Mount an editor, add React views or handle errors | [Editing](references/editing.md) |
| Share edits between clients and a server | [Collaboration](references/collaboration.md) |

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
