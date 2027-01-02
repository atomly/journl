# 0010 · Stream committed changes and recover gaps by revision

Accepted · 2026-12-14 · Retrospective

## Context

Several open documents can change while a tab is idle. So can the names of notes
that they mention, and the workspace that they are in. Broadcasting an edit
before commit could show a change that later rolls back. A disconnected database
listener can miss notifications even if the browser stays connected.

## Decision

Send messages through PostgreSQL `NOTIFY` inside the transaction, with one
[broker](../../packages/db/src/broker.ts) for two kinds of messages:

| | Saves of a document | What happened in a workspace |
| --- | --- | --- |
| Examples | Revision 12 of this document | `pageRenamed`, `entryBecamePage`, `documentMoved` |
| Carries | The revision, and a small edit itself | IDs only |
| Goes to | Tabs that have the document open | Every visible tab of the members |
| After a gap | The revision says what is missing | The tab reads its data again |

The rest of this page is about saves, up to
[What happened in a workspace](#what-happened-in-a-workspace).

A message about a save carries its revision and the change itself. Each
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
    Web-->>Tab: Current revisions
    Tab->>Web: Read what is missing, if it has an older one
    DB-->>Web: Committed document ID, revision and small edits
    Web->>DB: Recheck access
    alt Every edit since the last revision sent
        Web-->>Tab: Each revision with its edit
    else An edit is missing or too large
        Web-->>Tab: Revision number
        Tab->>Web: Read, and say what this tab has
        Web-->>Tab: What is missing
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
shares a database listener across those streams.

### Two independent connections can fail

A browser connection can end during a platform timeout. Heartbeats expose a
silent stream and a rotation event requests a new one. Separately, the server
can lose its database connection while its browser sockets still look healthy.
The [listener](../../packages/db/src/client.ts) connects again by itself, with
a pause that grows to 15 seconds, and says so each time. The streams then
close, and each tab opens a new one, which reads the current state. Until then
a tab doesn't know of the gap: its own writing is saved, and what others write
comes once the connection is back.

When a tab reads, it says which changes it has, with a Yjs snapshot of its copy.
That also lists what was removed, so a removal that the tab missed is found too.
The answer holds only the rest. A tab can't send this when the stream opens: the
browser's `EventSource` has only an address, and a long note needs more than fits
in one. So the stream starts with the revisions, and the tab reads if it has
another one.

### What happened in a workspace

[`@acme/events`](../../packages/events/README.md) carries events that are not
about the writing. The code that makes a change says what happened, and doesn't
know who listens:

```ts
await events.publish(pageRenamed, { documentId }, { to: workspaceId, tx });
```

Say someone renames "Garden", and another tab shows a note that mentions it. The
event has no title. The tab looks whether it shows that note anywhere, and only
then asks for the name, through the query that checks access. Before this, the
server looked up every note that mentions the page and signalled each of them.

- An event goes to a workspace. The server reads the memberships and the session
  when a tab connects, and again before it sends anything. A document that
  changes workspace is announced in both.
- Nothing is stored. A tab that was hidden or offline reads its names again once
  it is connected. On a bad connection, the first stream can open long after the
  page was loaded. So a tab reads the titles of its open notes again then, which
  also shows that a journal entry became a page. The names of other notes came
  with the page, and stay as they were until the next change or pause.
- A tab hears all workspaces of the account on one tRPC subscription, so it
  needs no input and no workspace header.
- The server ends a stream before the 60 seconds of the host. It says so first,
  and the browser opens the next one before it closes the old one.

That second connection costs 72 requests per hour for each visible tab, measured
in Chromium and WebKit as one new connection every 50 seconds. They come
beside 72 for the open note. A hidden tab has neither.

A workflow or an email that must not miss an event needs stored events. `publish`
already gets the transaction, so storing them later changes the broker and not
the code that publishes. See
[#582](https://github.com/atomly/journl/issues/582).

## Consequences

The database holds the saved state needed to recover after a gap. The listener
must say when it is back after a gap, so clients can catch up. A transaction
pool cannot hold a `LISTEN` subscription, so that deployment needs a direct or
session-mode connection to the same database.

The original listener could reconnect without telling the caller. A healthy
socket after that gap gave no evidence that the tab had seen every edit. So a
listener has to report each new connection. Verify a dropped listener, two open
documents and an event arriving before its own write acknowledgement.

## Evidence

- The [hub](../../packages/better-editor/src/server/hub.ts) manages the shared listener.
- [Browser document tests](../../packages/better-editor/src/collaboration/collaborative-document.spec.ts) exercise missed and reordered events.
- [#533](https://github.com/atomly/journl/pull/533) added transport callbacks and reconnection.
- [#537](https://github.com/atomly/journl/pull/537) introduced PostgreSQL notifications and server-sent events.
- [#553](https://github.com/atomly/journl/pull/553) made listener disconnects observable.
- [#554](https://github.com/atomly/journl/pull/554) unified the streams.
- See the [listener](../../packages/db/src/client.ts), [event stream](../../packages/better-editor/src/server/stream.ts) and [connection settings](../../.env.example).
