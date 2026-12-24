# 0015 · Merge overlapping edits in the browser and on the server

Accepted · 2026-12-18 · Retrospective

The proposed revision of [0018](0018-better-editor-definitions.md#an-edit-is-never-too-old)
keeps every starting state, so a write no longer pauses because its base expired.
The merge rules stay.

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

## When an ancestor is necessary

```mermaid
flowchart TD
    Start[Valid Yjs update] --> Overlap{Stale and structural?}
    Overlap -->|No| Result[Use merged Yjs state]
    Overlap -->|Yes| Base{Base available?}
    Base -->|No| Pause[Keep unsaved edits for review]
    Base -->|Yes| Replay[Reconstruct both versions from the base]
    Replay --> Same{Shared target?}
    Same -->|No| Result
    Same -->|Yes| Reconcile[Merge affected blocks, text and tables]
```

Malformed updates fail before saving. For a valid update that started on
an older revision, a structural change on either side requires a check
against the common base. Only if one side replaced a block the other side
touched does the reconciler need to rebuild the result.

A move or type change can rebuild a block. The shared text object that
received another writer’s typing may no longer be the one visible in the
result. In those cases the reconciler can compare block identities and both
versions with the common ancestor. It uses exact typed letters when available.
A server-side writer can supply its own saved base, so even a long-running
agent can finish after ordinary commit snapshots have expired.

### A deletion while another tab keeps typing

Start with a paragraph containing `tea`. One tab deletes the block. The
other appends ` tonight`. Reinstating the original paragraph would undo the
deletion. Accepting the removal alone would lose the new typing. The merge
keeps the newly typed characters while applying the deletion of “tea”.

The second tab may already be typing more before it sees that result. Its
next update can include previously acknowledged changes. The `resumes`
field identifies that repeated portion. Merging on receipt of a newer saved
state advances the local base even if typing never pauses. Without that step
each write would repeat more of the text that is already saved.

### Titles use a separate retry

A page version can change because the body changed. After a rejected rename,
read the current title. If it already equals the sent value, the earlier
response may have been lost. If the title is unchanged from the starting
value, retry against the new version. If both titles changed, merge the
starting, stored and latest local text. Bounded retries leave a failed save
visible rather than spinning indefinitely.

## Consequences

Merging automatically avoids interrupting a writer for ordinary overlaps.
Retaining only recent starting states limits snapshot storage per document. If a merge needs a state that is no longer available,
leave the write unsaved and pause for review.

### Limits of silent reconciliation

Comparing two strings must infer which letters a rewrite introduced. A shared
letter in the old and new word can be classified as old and disappear when
the other writer deletes the original. Two insertions at the same position
can also yield awkward prose. A structurally valid result cannot establish
that the authors intended the combined sentence.

Exercise both commit orders, steady typing across many revisions and a writer
that no longer has a required base. Check the cursor and the next keystroke
as well as the final stored text. A correct snapshot with a displaced cursor
still changes what the writer edits next.

## Evidence

- [Text merge implementation](../../packages/better-editor/src/collaboration/merge-text.ts) documents the limits of inferring insertions.
- [Title tests](../../apps/web/src/components/editor/page-title-write.spec.ts) cover retries independently of the editor.
- [#556](https://github.com/atomly/journl/pull/556) added text, table and block merges.
- [#557](https://github.com/atomly/journl/pull/557) applied the rules to complete writes.
- [#558](https://github.com/atomly/journl/pull/558) adopted the merge in Journl and the browser.
- See [mergeWrite](../../packages/better-editor/src/collaboration/merge-write.ts), the [browser document tests](../../packages/better-editor/src/collaboration/collaborative-document.spec.ts) and [title handling](../../apps/web/src/components/editor/page-title-write.ts).
