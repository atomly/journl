# 0001 · Store pages and journal entries as block documents

Accepted · 2025-08-30 · Retrospective

## Context

A page has a title and a place in the library. A journal entry belongs to a
date. Both hold nested writing that a user can move, link to or edit a block at
a time.

## Decision

Keep the page or journal entry separate from the document that holds its body.
Give each block its own ID and document ID. Store content in the block’s data,
nesting through a parent ID and order through sibling edges. Enforce one journal
entry per user and date.

## Consequences

An edit can target a block without relying on its position. Moving a block can
preserve its identity. Reading a document requires reconstructing the tree and
checking sibling order. A move has to keep the parent and affected edges
consistent.

## Evidence

- [#50](https://github.com/atomly/journl/pull/50) introduced the block and page editors.
- [#61](https://github.com/atomly/journl/pull/61) used document blocks for journal entries.
- [#416](https://github.com/atomly/journl/pull/416) added conversion from a journal entry to a page.
- See the [block and edge schema](../../packages/db/src/core/block-node.schema.ts), [pages](../../packages/db/src/core/page.schema.ts) and [journal entries](../../packages/db/src/core/journal-entry.schema.ts).
