# 0005 · Keep stored content independent of the editor

Accepted · 2026-10-24 · Retrospective

## Context

The server reconstructed stored rows as BlockNote types and relied on its
runtime for serialization. Replacing the editor could therefore change
historical notes, reference targets, search input and AI edits together.

## Decision

Keep the block schema, row and edge codecs, headless operations and exports in
`@acme/document`. Translate editor state at the adapter boundary. Preserve block
IDs, nesting, sibling order and reference targets across round trips. On an
unreadable document, retain the complete original input and diagnostics for
recovery.

## Consequences

A new editor must round-trip the compatibility fixtures. Missing parents or
ambiguous ordering cannot safely become a partial save. JSON preserves the
content contract. Markdown and HTML exports can lose behavior such as live
embeds. Shared editing later added synchronized state under
[ADR 0014](0014-document-sessions.md).

## Evidence

- [#387](https://github.com/atomly/journl/pull/387) inventoried historical content.
- [#391](https://github.com/atomly/journl/pull/391) extracted the document contract.
- [#393](https://github.com/atomly/journl/pull/393) added the Tiptap adapter.
- [#428](https://github.com/atomly/journl/pull/428) retired the legacy frontend.
- See the [inventory](../editor-inventory/README.md), [storage codec](../../packages/document/src/storage.ts) and [adapter tests](../../packages/better-editor/src/serialization/adapter.spec.ts).
