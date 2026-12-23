# 0020 · Send each journal entry's saved state with the feed

Accepted · 2026-12-23

## Context

The Journal shows many dates in one scrolling list. Each date has its own
[document session](0014-document-sessions.md), with its own Yjs document,
revision, undo history and save queue.

Before this change, the feed returned stored blocks. The list mounted them in
a read-only preview editor. When the date's session opened, React replaced the
preview with a second, live editor. A cold load sent the same content twice,
once as blocks and once as Yjs state, and built every visible editor twice.
The swap could also drop a selection or move the page.

The fix had to keep the first readable text as fast as the preview, keep one
editor per visible entry, and keep the existing guarantees: access checks on
every open, one reservation per empty date across tabs, and recovery by
revision when an edit lands between two reads.

## Decision

Each feed row carries the saved shared state that a session needs to start:
the document ID, revision, guarded revision and Yjs update. The session
mounts that state read-only in the one editor the entry keeps. It then asks
`journal.open` to confirm the date, sending the document ID and revision it
already has. If nothing changed, the server answers with `state: null`, and
the same editor becomes writable without receiving the content again.

A document that has never been opened has no shared state yet. The feed runs
the server's normal first-open logic for that row, so a feed row and a later
open describe the same Yjs document.

We also measured a metadata-first feed that opened a bounded batch of visible
dates. It sent less in the feed, but the first entry stayed blank until its
open response arrived. With a delayed connection, readable text took about
twice as long as the preview did. Sending the state with the feed kept first
paint at the preview's speed and removed the duplicate transfer.

## Design

```mermaid
sequenceDiagram
    participant List as Journal list
    participant Session as Date session
    participant API as Web app
    List->>API: getEntries (5 dates)
    API-->>List: date, document ID, revision, state
    List->>Session: Start from the feed state
    Session-->>List: Read-only editor with saved text
    Session->>API: open(date, known ID and revision)
    alt Same document and revision
        API-->>Session: state null
    else Newer revision
        API-->>Session: Latest state
    else Different document
        API-->>Session: The date's current document
        Session->>Session: Restart with that document
    end
    Session-->>List: Same editor becomes writable
```

### A remote edit arrives between the feed and the open

Tab A loads the feed at revision 4. Tab B saves revision 5 before Tab A's
session confirms the date. Tab A sends `known: { revision: 4 }`, so the
server returns the state at revision 5. The session merges it into the
read-only document before it allows writing. Later gaps recover through the
[event stream](0010-document-events.md) as before.

### The date became a page

The server resolves the date under the current owner on every open. It never
trusts the client's document ID alone. If the entry was converted, the open
returns the date's new reservation and the session restarts with it. A
different account receives its own reservation for the same date.

### Who owns what

- **Journl** owns pagination, page size, empty-date reservations, access
  checks and when to drop feed snapshots.
- **The session registry** owns recent snapshots and pending saves. When a
  local save is newer than the feed, the session uses the local copy.
- **BetterEditor** keeps one editor per session and changes only whether it is
  editable.

When a newer page loads, the list removes the saved state from earlier pages
and keeps only the date index. Mounted entries keep their sessions, and the
registry's bounded recent cache serves a quick return. A date outside both
reopens through `journal.open`.

### Failure boundaries

| Event | Expected result |
| --- | --- |
| A stored document cannot be read | That row reports a read error. Other dates still load |
| A snapshot in the feed cannot be decoded | That entry shows a conflict and never mounts a blank editor |
| An empty date is still being reserved | The row keeps its writing space without a loading shimmer |
| An entry scrolls away during a save | The session keeps the pending save until it is acknowledged |

## Consequences

Visible entries mount once and keep scroll position, selection and focus as
they become writable. An unchanged open returns metadata only. Feed pages
are smaller than the old block payload, but each row now includes Yjs state,
so the page size dropped to five to keep the first response small.

The feed must call the first-open logic for documents without shared state.
That can write state during a read request, as `journal.open` already does.

Revisit this if feed pages need many more dates per request, or if Yjs state
grows much larger than the blocks it encodes. In that case, a metadata-first
feed with prefetching for nearby dates may be the better trade.

## Evidence

- [#672](https://github.com/atomly/journl/issues/672) describes the goal and the measurements to compare.
- [Journal procedures](../../apps/web/src/trpc/procedures/journal.ts) build feed rows and confirm known revisions.
- [Document session](../../apps/web/src/components/editor/document-session.ts) starts from a supplied snapshot.
- [Document integration tests](../../apps/web/src/documents/collaboration.integration.spec.ts) cover stale revisions, another owner and conversion.
- [Journal view tests](../../apps/web/src/app/(app)/journal/journal-view.browser.spec.ts) check one editor, selection, focus and scroll position with a delayed open.
