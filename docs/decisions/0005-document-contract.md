# 0005 · Keep stored content independent of the editor

Accepted · 2026-10-24 · Retrospective

[0019](0019-structured-table-cells.md) supersedes the table cell compatibility rule.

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

## The compatibility boundary

```mermaid
flowchart TD
    Rows[Stored rows and edges] --> Read[Validate and reconstruct]
    Read -->|Valid| Blocks[Document blocks]
    Read -->|Invalid| Error[Diagnostics and original input]
    Blocks <-->|Adapter| Editor[Tiptap and ProseMirror]
    Blocks --> Ops[Headless operations]
    Ops --> Blocks
    Blocks --> Export[Markdown or HTML export]
    Blocks --> Encode[Encode rows and edges]
```

The reader accepts known historical variations explicitly. A missing paragraph
field and a block type the reader has never seen require different responses.
The first has a defined interpretation. Guessing the second could replace
authored data on the next save. Rows must also form one unambiguous sibling
order inside each parent and document.

| Input | Expected handling | Risk if guessed |
| --- | --- | --- |
| Historical table cell representation | Decode through the supported schema and round-trip the content | A rich cell becomes plain text |
| Two successors for one block | Return diagnostics and a complete copy of the input | An entire branch disappears |
| New editor configuration without reference support | Preserve content and report the missing feature | A later save strips live targets |
| Markdown export of an embed | Keep a readable label and link | Reimport cannot recreate the original live embed |

### Replacing the editor incrementally

The backend first stopped importing BlockNote types and its serialization
runtime. The original frontend could still cross an adapter while Tiptap was
introduced. That order let the same synthetic notes exercise both boundaries
before the old frontend was retired. It also kept the reference and AI paths
from having to release in step with each editor feature.

## Consequences

A new editor must round-trip the compatibility fixtures. Missing parents or
ambiguous ordering cannot safely become a partial save. JSON preserves the
content contract. Markdown and HTML exports can lose behavior such as live
embeds. Shared editing later added synchronized state under
[ADR 0014](0014-document-sessions.md).

When adding a block, first specify its stored representation, identity and
failure behavior. Exercise reconstruction, a headless edit and an adapter
round trip with nested content. Then decide how a lossy export should read.
Testing the toolbar alone would miss every reader that runs without React.

The codec preserves recovery evidence. It cannot decide which damaged version
a user wanted. That distinction matters when comparing a malformed saved
document with an ordinary live [merge conflict](0015-merge-overlapping-edits.md).

## Evidence

- [Historical content tests](../../packages/document/src/historical-content.spec.ts) capture the supported shapes and failure behavior.
- [#387](https://github.com/atomly/journl/pull/387) inventoried historical content.
- [#391](https://github.com/atomly/journl/pull/391) extracted the document contract.
- [#393](https://github.com/atomly/journl/pull/393) added the Tiptap adapter.
- [#428](https://github.com/atomly/journl/pull/428) retired the legacy frontend.
- See the [document fixtures](../../packages/document/src/fixtures.ts), [storage codec](../../packages/document/src/storage.ts) and [adapter tests](../../apps/web/src/documents/adapter.spec.ts).
