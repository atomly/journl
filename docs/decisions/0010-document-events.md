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

## Consequences

The database holds the saved state needed to recover after a gap. The listener
must expose disconnects so clients can catch up. A transaction pool cannot hold
a `LISTEN` subscription, so that deployment needs a direct or session-mode
connection to the same database.

## Evidence

- [#533](https://github.com/atomly/journl/pull/533) added transport callbacks and reconnection.
- [#537](https://github.com/atomly/journl/pull/537) introduced PostgreSQL notifications and server-sent events.
- [#553](https://github.com/atomly/journl/pull/553) made listener disconnects observable.
- [#554](https://github.com/atomly/journl/pull/554) unified the streams.
- See the [listener](../../packages/db/src/client.ts), [event stream](../../apps/web/src/documents/event-stream.ts) and [connection settings](../../.env.example).
