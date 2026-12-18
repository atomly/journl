# 0010 · Stream committed changes and recover gaps by revision

Accepted · 2026-12-14 · Retrospective

## Context

Several open documents can change while a tab is idle. Broadcasting an edit
before commit could show a change that later rolls back. A disconnected database
listener can miss notifications even if the browser stays connected.

## Decision

Publish the document ID and change kind through PostgreSQL `NOTIFY` inside the
transaction. Each server process shares a dedicated `LISTEN` connection. Check
access before reading content for a browser’s server-sent events stream. One
stream can follow several documents. Send a small update directly when the
client is one revision behind. Otherwise the revision tells the client to sync.

## Delivery and recovery

```mermaid
sequenceDiagram
    participant Tab as Browser session
    participant Web as Web process
    participant DB as PostgreSQL
    Tab->>Web: Subscribe to visible document IDs
    Web->>DB: Listen and read authorized current revisions
    Web-->>Tab: Current revisions and titles
    DB-->>Web: Committed document ID and event kind
    Web->>DB: Recheck access and read latest state
    alt One revision ahead and small enough
        Web-->>Tab: Revision and update
    else Missing revisions or large update
        Web-->>Tab: Revision number
        Tab->>Web: Sync from revision and optional Yjs vector
        Web-->>Tab: Missing changes or full saved state
    end
```

The PostgreSQL signal contains no document body. This keeps it small and
leaves the access check on the server before any content crosses the user
boundary. A tab can follow several journal dates in one stream. The process
shares a database listener across those streams. Renames and moves use the
same channel with different event kinds.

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

- [Event hub](../../apps/web/src/documents/event-hub.ts) manages the shared listener.
- [Session tests](../../packages/better-editor/src/collaboration/session.spec.ts) exercise missed and reordered events.
- [#533](https://github.com/atomly/journl/pull/533) added transport callbacks and reconnection.
- [#537](https://github.com/atomly/journl/pull/537) introduced PostgreSQL notifications and server-sent events.
- [#553](https://github.com/atomly/journl/pull/553) made listener disconnects observable.
- [#554](https://github.com/atomly/journl/pull/554) unified the streams.
- See the [listener](../../packages/db/src/client.ts), [event stream](../../apps/web/src/documents/event-stream.ts) and [connection settings](../../.env.example).
