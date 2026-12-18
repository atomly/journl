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

## What the queue retained

The queue had to distinguish the last acknowledged body, the batch already
sent and the latest local body. These can all be different while one request
is on the wire. Only an acknowledgement advanced the accepted baseline and
its update timestamp. The title and body shared one loop.

```mermaid
sequenceDiagram
    participant Editor
    participant Draft
    participant Server
    Editor->>Draft: Change A to B
    Draft->>Server: Save B against version A
    Editor->>Draft: Change B to C
    Editor->>Draft: Undo C back to B
    Server-->>Draft: Acknowledge B
    Draft->>Draft: Compare latest B with acknowledged B
    Note over Draft: No second body write
```

If the writer had instead returned to A, the second write would be essential.
Comparing with the original A before the response would have missed the
revert. The queue needed to compare with the B that the server had just saved.

When a request failed, the draft retained the original batch and version.
Retrying only the newest snapshot would lose the ability to distinguish a
failed request from a lost acknowledgement. A flush waited for the active
save loop, so navigation could observe its outcome.

## Consequences

This kept a single writer’s pending work small. The queue alone could not
reconcile concurrent edits from other tabs or agents. Shared document sessions
took over pending writes and acknowledgements in December 2026.

### Why the replacement was necessary

A second tab can move a paragraph after A but before B. A timestamp can say
the base is stale. It cannot say where to put the newly typed text. Adding
more snapshots to the queue would still leave that decision unresolved.

The December transition separated [page titles](0015-merge-overlapping-edits.md)
from body updates, switched Pages and Journal together and removed the old
draft providers. [ADR 0014](0014-document-sessions.md) documents the later
unification of those writers. The enduring regression case is the edit back
to A while B is still pending.

## Evidence

- [#398](https://github.com/atomly/journl/pull/398) introduced editor save sessions.
- [#415](https://github.com/atomly/journl/pull/415) coalesced pending edits.
- [#542](https://github.com/atomly/journl/pull/542) switched both surfaces to shared writes.
- [#543](https://github.com/atomly/journl/pull/543) removed draft providers and recovery controls.
- [#544](https://github.com/atomly/journl/pull/544) deleted the queue.
- See the [historical draft implementation](https://github.com/atomly/journl/blob/eb2635c721df7fe2fa678de0154dea223f5cf8d6/apps/web/src/components/editor/document-draft.ts).
