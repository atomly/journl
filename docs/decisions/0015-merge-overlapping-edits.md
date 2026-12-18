# 0015 · Merge overlapping edits in the session and on the server

Accepted · 2026-12-18 · Retrospective

## Context

One tab deletes a block while another keeps typing into it. Waiting until typing
stops to read the saved result can leave the second tab working from an
increasingly old revision. The server eventually discards that starting state.

## Decision

Use Yjs for ordinary typing. When structural edits overlap, BetterEditor can
replay both sides from their common starting state and reconcile blocks and
text. Run the same merge on the server and when a browser receives a newer saved
state with unsent edits. For a stale page title, read the saved title, merge the
text and retry separately.

## Consequences

Deleting a block removes the old text while preserving new typing from the other
writer. This avoids a prompt for ordinary overlaps. Keeping only recent starting
states bounds storage. If a merge needs a state that is no longer available,
leave the write unsaved and pause for review.

## Evidence

- [#556](https://github.com/atomly/journl/pull/556) added text, table and block merges.
- [#557](https://github.com/atomly/journl/pull/557) applied the rules to complete writes.
- [#558](https://github.com/atomly/journl/pull/558) adopted the merge in Journl and the browser session.
- See [mergeWrite](../../packages/better-editor/src/collaboration/merge-write.ts), the [session tests](../../packages/better-editor/src/collaboration/session.spec.ts) and [title handling](../../apps/web/src/components/editor/page-title-write.ts).
