# 0006 · Coalesce edits while a save is in flight

Superseded by [0014](0014-document-sessions.md) · 2026-10-24 · Retrospective

## Context

A journal editor could unmount while the user scrolled. A second edit could also
arrive before the server acknowledged the first. Saving each intermediate
snapshot would queue work against a moving base.

## Decision

Keep the draft outside the mounted editor. Send one save at a time, retain the
latest local snapshot, then compute the next change against the last
acknowledged body. Include the expected update time with the save.

## Consequences

This kept a single writer’s pending work small. The queue alone could not
reconcile concurrent edits from other tabs or agents. Shared document sessions
took over pending writes and acknowledgements in December 2026.

## Evidence

- [#398](https://github.com/atomly/journl/pull/398) introduced editor save sessions.
- [#415](https://github.com/atomly/journl/pull/415) coalesced pending edits.
- [#542](https://github.com/atomly/journl/pull/542) switched both surfaces to shared writes.
- [#544](https://github.com/atomly/journl/pull/544) deleted the queue.
- See the [historical draft implementation](https://github.com/atomly/journl/blob/eb2635c721df7fe2fa678de0154dea223f5cf8d6/apps/web/src/components/editor/document-draft.ts).
