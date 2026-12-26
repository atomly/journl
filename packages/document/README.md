# Journl document contract

`@acme/document` owns version 1 of Journl's block content: types, validation,
row/edge reconstruction, headless operations, and lossy Markdown/HTML exports.
The [document definition](src/definition.ts) composes built-in blocks and
Journl references. Import it from `@acme/document/definition` for browser
editing, shared documents and server merges. The [schemas](src/schema.ts) that
check stored blocks and the assistant's edits are built from it, so a block is
only described there. Headless edits and exports use
the same validators through framework-free BetterEditor modules. Reading
rows never starts a browser editor or opens a database connection. The app
reads block rows and sibling edges to initialize a shared document. After
that, the [document writer](../../apps/web/src/documents/document-adapter.ts)
updates the rows and shared state in one transaction. See
[ADR 0018](../../docs/decisions/0018-better-editor-definitions.md#open-a-saved-copy-and-edit-it).

Tables use `tableCell` objects for every cell, including unformatted text.
For the storage and recovery requirements, see [ADR 0019](../../docs/decisions/0019-structured-table-cells.md).

- `documentBlocks` reads structural DB rows and linked sibling edges. Missing
  paragraph props/content are accepted explicitly. Unknown payload keys/types,
  orphaned children, cycles, scope mismatches, and ambiguous ordering throw
  `DocumentReadError` with diagnostics and an independent complete original
  snapshot. Callers must not catch that error and save a partial/empty document.
  This package does not implement a recovery UI or automatic repair.
- `documentRows` encodes the same storage shape while preserving identity/order.
- `applyDocumentOperations` edits a copy atomically; moving preserves IDs and
  duplication requires injected new IDs. The server checks access and merges
  the resulting update against the saved revision.
- `zDocument` validates the versioned interchange envelope. The database
  stores block rows without a version column.
- Each block says in its definition how it is written as Markdown and HTML, and
  which Markdown it reads. Search reads this Markdown, so a change to it means
  new embeddings for every note.
- Markdown/HTML exports are explicitly lossy interchange: references become
  readable links, not live embeds. JSON remains the lossless representation.
  Clipboard handling belongs to the editor adapter.

The [BetterEditor adapter](../better-editor/src/serialization/tiptap.ts)
converts between stored blocks and Tiptap.
AI generation and search use this package's document operations and serialization.

Run `mise exec -- pnpm --filter @acme/document test:unit` for the codec and
operation tests. The [storage tests](src/historical-content.spec.ts) and
[adapter tests](../../apps/web/src/documents/adapter.spec.ts) exercise the same
[synthetic documents](src/fixtures.ts). The [shared history tests](../../apps/web/src/documents/shared-history.spec.ts)
also open saved Yjs updates whose identities cannot be recreated from JSON.

Import synthetic examples from `@acme/document/fixtures`. This separate entry
does not load Tiptap, React or database code.
