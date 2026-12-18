# 0001 · Store pages and journal entries as block documents

Accepted · 2025-08-30 · Retrospective

## Context

A page has a title and a place in the library. A journal entry belongs to a
date. Both hold nested writing that a user can move, link to or edit a block at
a time.

The page editor first consolidated block storage in #50. Journal entries
adopted the same document model in #61. Conversion and live sessions came
later. They demonstrate why the distinction matters today.

## Decision

Keep the page or journal entry separate from the document that holds its body.
Give each block its own ID and document ID. Store content in the block’s data,
nesting through a parent ID and order through sibling edges. Enforce one journal
entry per user and date.

## How identity and order work

A page ID selects the page in the Library. Its document ID identifies the
writing. A block ID identifies a particular piece of that writing. An editor
position, such as “third paragraph”, can change without changing any of these
identities.

```mermaid
flowchart TD
    P[Page] -->|document_id| D[Document]
    J[Journal entry] -->|document_id| E[Another document]
    A[Heading A] -->|document_id| D
    B[Paragraph B] -->|document_id| D
    C[Paragraph C] -->|document_id| D
    A -->|next sibling| B
    B -->|next sibling| C
    X[Nested item X] -->|parent_id| A
    X -->|document_id| D
```

The diagram shows two different documents. Within the first one, the
heading’s child belongs to a different sibling list from the three top-level
blocks. Moving B below A as a child removes the A → B and B → C links, joins
A → C and puts B in A’s child list. If B follows X, that list gains X → B.
B keeps its ID. Duplicating B requires a fresh ID for it and for each child.

### Conversion is a transfer

When a journal entry becomes a page, the page takes the existing document.
The entry receives a reference to the page. Existing block targets can still
resolve against the transferred document. The date and the page have distinct
roles even though the user started with a single piece of writing.

## Consequences

An edit can target a block without relying on its position. Moving a block can
preserve its identity. Reading a document requires reconstructing the tree and
checking sibling order. A move has to keep the parent and affected edges
consistent.

Keeping a nested JSON copy in each surface would make it easy to render a
whole note, but copying the body at conversion would force a choice between
duplicating IDs and breaking old targets. The shared document lets both
surfaces use the [same reader](0005-document-contract.md). The price is that
row order alone cannot reconstruct the note.

A useful failure test moves a child, deletes its former parent and reloads.
The child must survive the parent’s cascading deletion. For conversion, try
the same request from a stale tab and check that a failed request creates
neither a second page nor a replacement body.

## Evidence

- [Save and conversion tests](../../apps/web/src/trpc/procedures/document-saves.integration.spec.ts) cover both cases.
- [#50](https://github.com/atomly/journl/pull/50) introduced the block and page editors.
- [#61](https://github.com/atomly/journl/pull/61) used document blocks for journal entries.
- [#416](https://github.com/atomly/journl/pull/416) added conversion from a journal entry to a page.
- See the [block and edge schema](../../packages/db/src/core/block-node.schema.ts), [pages](../../packages/db/src/core/page.schema.ts) and [journal entries](../../packages/db/src/core/journal-entry.schema.ts).
