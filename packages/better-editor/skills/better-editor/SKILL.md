---
name: better-editor
description: >
  Use when integrating @acme/better-editor, defining document types and custom
  nodes, editing or exporting blocks without a UI, mounting a standalone or
  React editor, or synchronizing collaborative edits across clients and a server.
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

Find the host's document definition first. Reuse it everywhere the document
travels, including server jobs and temporary replicas. If the host has no
definition yet, start with a module that both browser and server can import.

```ts
import { paragraph } from "@acme/better-editor/nodes/paragraph";
import { compose } from "@acme/better-editor/spec/compose";
import type { BlockOf } from "@acme/better-editor/spec/types";

export const definition = compose(paragraph);
export type Block = BlockOf<typeof definition>;
```

A block owns an ID, a body and optional child blocks. A paragraph accepts
inline content. A mark formats text. An atom moves or disappears as a unit,
such as a mention in a sentence. An atomic block can still have child blocks.

Read the guide for the task. The examples use a shared `definition.ts` module.

| Task | Guide |
| --- | --- |
| Choose built-ins, add a block, mark or inline atom, validate properties | [Definitions](references/definitions.md) |
| Read external data, apply a batch, copy, paste or export | [Operations and interchange](references/operations.md) |
| Mount an editor, manage commits, compose React views and actions | [Editing and presentation](references/editing.md) |
| Share a session, connect a transport, merge writes or edit from a server | [Collaboration](references/collaboration.md) |

Use the installed package's `package.json` exports for import paths. Keep
permission checks, routing, network calls, storage and product decisions in
the host. A renderer is optional. An unknown node type is a read failure.
Keep the original input available for recovery and stop before overwriting it.

Verify the changed behavior with the same definition on both sides of the
boundary. For example, add a custom atom, paste it, save it, reopen it and
check its target and the next character typed beside it.
