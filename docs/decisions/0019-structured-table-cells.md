# 0019 · Migrate tables to one cell format

Accepted · 2026-12-21

## Decision

Every table cell is a `tableCell` object. Its content follows the document's
inline rules and its optional properties hold formatting and spans. Convert
stored notes once. This supersedes only the two-format table requirement in
[0005](0005-document-contract.md) and [0018](0018-better-editor-definitions.md).
Other compatibility and recovery guarantees still apply.

## Why a row could lose an edit

A writer types in an unformatted cell while someone else colors the row.
Before the migration, the first writer could send a string and the second
could send an object for the same cell. Styling one cell could change the
encoding of every cell in its row. [Issue #618](https://github.com/atomly/journl/issues/618)
showed why comparing these versions as unrelated values could lose text.

The [merge](../../packages/better-editor/src/collaboration/merge-text.ts)
now compares content and properties independently on every cell. A model
can still use short inputs to append a row. The [writer](../../apps/web/src/ai/server/document-writer-schema.ts)
turns those inputs into cells before any document operation runs.

## Upgrade one document together

Consider a reference at `/content/rows/0/cells/1/0`. Wrapping the inline
array moves the reference to `/content/rows/0/cells/1/content/0`.
The [one-time conversion](https://github.com/atomly/journl/pull/668) updates the stored
block and the occurrence path together. Reference IDs, targets, timestamps
and sibling edges stay intact. Existing structured cells keep their spans,
widths and formatting.

Yjs already stores individual cell nodes. Remove the row's encoding flag
in the live snapshot and in each retained snapshot, even if the latest
document has no table. Reconstructing a replica from the blocks would
assign new identities and break [reconciliation](0015-merge-overlapping-edits.md).
The conversion leaves revision numbers and commit IDs intact.

## Deployment and recovery

This requires a write pause. An older server could otherwise restore the
retired encoding after a document was converted. Back up the database first. Verify
that a second pass finds no rows, references or snapshots to change before
the new release accepts writes. Keep the conversion tool out of the release.
The [document version](../../packages/better-editor/src/collaboration/wire.ts) requires
older tabs to reload before writing.

If a snapshot cannot be decoded, roll back that document. Earlier documents
can stay converted while the operator fixes the error and repeats the run.
The application rejects unconverted rows through the existing document
recovery path. It never substitutes empty cells. When restoring an older backup, convert it
before reopening it to writers.
