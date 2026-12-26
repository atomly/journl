# 0010 · Stream committed changes and recover gaps by revision

Accepted · 2026-12-14 · Retrospective

## Context

Several open documents can change while a tab is idle. Broadcasting an edit
before commit could show a change that later rolls back. A disconnected database
listener can miss notifications even if the browser stays connected.

## Decision

Publish the document ID and change kind through PostgreSQL `NOTIFY` inside the
transaction. An edit also carries its revision and the change itself. Each
server process shares a dedicated `LISTEN` connection. Check access before
passing anything to a browser’s server-sent events stream. One stream can follow
several documents. Send the edits when they follow the client’s revision without
a gap. Otherwise the latest revision tells the client to sync.

## Delivery and recovery

```mermaid
sequenceDiagram
    participant Tab as Browser session
    participant Web as Web process
    participant DB as PostgreSQL
    Tab->>Web: Subscribe to visible document IDs
    Web->>DB: Listen and read authorized current revisions
    Web-->>Tab: Current revisions, titles and mentioned notes
    DB-->>Web: Committed document ID, event kind and small edits
    Web->>DB: Recheck access
    alt Every edit since the last revision sent
        Web-->>Tab: Each revision with its edit
    else An edit is missing or too large
        Web-->>Tab: Revision number
        Tab->>Web: Sync from revision and optional Yjs vector
        Web-->>Tab: Missing changes or full saved state
    end
```

PostgreSQL refuses a notification of 8,000 bytes or more. A larger edit, such as
a long paste, is announced without its content. The signal stays between the
database and the server. The access check still runs before any content crosses
the user boundary. A tab that falls behind receives the edits it missed, up to
48 KB for each document. Beyond that it only receives the latest revision.

Signals used to carry no content. The server then compared the last two complete
states of the document for each edit and each open tab, which meant keeping the
earlier one. Two quick edits also counted as a gap, so the tab had to sync. A
tab can follow several journal dates in one stream. The process
shares a database listener across those streams. Renames and moves use the
same channel with different event kinds. A rename also signals the notes that
show the name, see [0004](0004-reference-projections.md#names-come-with-the-note).

### Two independent connections can fail

A browser connection can end during a platform timeout. Heartbeats expose a
silent stream and a rotation event requests a new one. Separately, the server
can lose its database connection while its browser sockets still look healthy.
The dedicated listener reports that loss so affected streams can close. A
fresh subscription reads current state and covers missed notifications.

A Yjs state vector describes which changes the client already knows. When a
sync request supplies one, the server can send the missing update if it is
smaller than the full state. A client claiming a revision ahead of the server
needs conflict handling, since silently accepting an older snapshot could
lose work.

## Consequences

The database holds the saved state needed to recover after a gap. The listener
must expose disconnects so clients can catch up. A transaction pool cannot hold
a `LISTEN` subscription, so that deployment needs a direct or session-mode
connection to the same database.

The original listener could reconnect without telling the caller. A healthy
socket after that gap gave no evidence that the tab had seen every edit.
Using a connection that reports loss trades transparent reconnection for an
explicit recovery path. Verify a dropped listener, two open documents and an
event arriving before its own write acknowledgement.

## Evidence

- [Event hub](../../packages/better-editor/src/server/event-hub.ts) manages the shared listener.
- [Browser document tests](../../packages/better-editor/src/collaboration/collaborative-document.spec.ts) exercise missed and reordered events.
- [#533](https://github.com/atomly/journl/pull/533) added transport callbacks and reconnection.
- [#537](https://github.com/atomly/journl/pull/537) introduced PostgreSQL notifications and server-sent events.
- [#553](https://github.com/atomly/journl/pull/553) made listener disconnects observable.
- [#554](https://github.com/atomly/journl/pull/554) unified the streams.
- See the [listener](../../packages/db/src/client.ts), [event stream](../../packages/better-editor/src/server/event-stream.ts) and [connection settings](../../.env.example).
