# 0014 · Use one document session for pages, journals and agents

Accepted · 2026-12-18 · Retrospective · Partly superseded by [0018](0018-better-editor-definitions.md#open-a-saved-copy-and-edit-it)

The single document writer described here stays. The browser session does not.
Since the revision of 0018, BetterEditor runs the browser side, unsent edits stay
on the device, and the server never refuses an edit for being old.

## Context

Two tabs could start the same empty journal date, or an agent could finish a
rewrite while the author kept typing. The first shared editing implementation
still had separate tables, procedures and hooks for pages and journal entries.
The same fix could require changes in three places.

## Decision

Supersedes [0006](0006-save-queue.md). Store a shared Yjs document with every note when it is created. Pass edits
through one document writer, with what the tab has and an update. Within a
transaction, check access, lock the owner’s Explore state before the document,
add the change, update affected block rows and save the shared state. Yjs
tells if an edit is in the saved state already. Such an edit changes nothing and
is announced again.

Reserve one document per owner and empty journal date. Turn the reservation into
an entry on the first edit. Page titles save separately from the body.

## How a write becomes durable

```mermaid
sequenceDiagram
    participant Tab as Browser or agent
    participant API as Web app
    participant DB as PostgreSQL
    participant Peer as Other tab
    Tab->>API: Send ID, update and what the tab has
    API->>DB: Check access and lock rows
    API->>API: Ask Yjs if the saved state has the edit
    alt Saved already
        API->>DB: Send the change signal again
    else Somebody changed the same thing
        API-->>Tab: Save nothing, and send what is missing
        Tab->>API: Repeat the edit on top of that, and send it
    else New write
        API->>API: Join and validate
        API->>DB: Update rows and outbox
        API->>DB: Save state and commit
        API->>DB: Send the change signal
        DB-->>API: Notify
        API-->>Peer: Stream authorized revision
    end
    API-->>Tab: Return receipt
```

The browser can see a revision event before it receives its own response.
A receipt says that a write is saved. An event announces the latest saved
state to subscribers. A client can skip reading back its result only when the
server confirms that applying its update to the copy it had gives exactly the
saved state.

### Two tabs open Tuesday before either writes

1. The Journal resolves the same owner and date to one reservation. Both
   tabs open that document. Tuesday stays out of entry lists while blank.
2. One tab types. The first change persists the initial paragraph along with
   the edit and turns the reservation into a journal entry.
3. The other tab writes from its earlier copy. It targets the same
   document, so the [merge rules](0015-merge-overlapping-edits.md) apply.
   An independent insert for the date would instead race the uniqueness
   constraint.
4. If the entry becomes a page, a tab still editing the transferred document
   keeps its target. A move event lets the host update the surrounding view.

### What each layer owns

A page query or a journal row returns the document's saved copy. BetterEditor
opens it, batches changes, retries and keeps unsent edits. Journl supplies
[the server calls and the account](../../apps/web/src/documents/client.ts),
and knows where to send a person who needs to resolve a save problem.
The server owns authorization, locking and durable storage. A server agent
edits a draft of the saved copy and submits an ordinary update.

The shared state is the original of a note, and is stored when the note is created.
Its [block rows](0001-block-storage.md) are only ever made from it, in the same
transaction, by one function. That includes a copied page, and the card that stays
on a day that became a page.
Subsequent writes can reorganize Yjs internally without changing a visible
block. In that case the shared revision still advances, but there is no reason
to rewrite unchanged rows or request fresh embeddings. For a body change,
[reference rows](0004-reference-projections.md) and pending work follow the
same transaction as the block edits.

## Consequences

An editor can retry a lost response without applying an edit twice. A new
editing surface only needs a query that returns the saved copy. Writing block rows
independently would leave open documents out of sync.

See [event delivery](0010-document-events.md) for reconnects,
[access checks](0012-database-access.md) for ownership and
[overlapping edits](0015-merge-overlapping-edits.md) for merge behavior.

### Failure boundaries

| Event | Expected result |
| --- | --- |
| Commit succeeded but the response was lost | Send the same edit again. It is in the saved state already, so nothing is added |
| Update is malformed, or builds on something that was never saved | Refuse it without advancing stored state |
| A client uses an incompatible editing protocol | Ask it to reload before accepting incompatible content |
| The server exits after commit but before scheduling embeddings | Recover the pending work through the [outbox](0002-app-workflows.md) |
| An edit arrives after a long time offline | [Merge it](0018-better-editor-definitions.md#an-edit-is-never-too-old). The tab repeats it if somebody changed the same thing since |

The owner lock orders writers against graph publication. It also means two
edits to different documents owned by one user can wait on each other.
Keep external model calls outside that transaction. The removed per-surface
writers avoided a common abstraction, but duplicated error recovery, event
routing and concurrency rules every time a new writer was introduced.

## Evidence

- [Document integration tests](../../apps/web/src/documents/collaboration.integration.spec.ts) cover lost acknowledgements, first writes, agent concurrency and conversion.
- [Protocol version](../../apps/web/src/documents/protocol.ts) defines when a deployed editor must reload.
- [#532](https://github.com/atomly/journl/pull/532) bound editor state and history to Yjs.
- [#535](https://github.com/atomly/journl/pull/535) committed blocks with session state.
- [#536](https://github.com/atomly/journl/pull/536) reserved empty dates.
- [#539](https://github.com/atomly/journl/pull/539) adopted shared writes for agents.
- [#542](https://github.com/atomly/journl/pull/542) switched both editors.
- [#554](https://github.com/atomly/journl/pull/554) unified the implementations and removed draft restoration.
- [#555](https://github.com/atomly/journl/pull/555) covered the common path against PostgreSQL.
- See the [server writer](../../packages/better-editor/src/server/editor-server.ts), [browser document](../../packages/better-editor/src/collaboration/collaborative-document.ts) and [journal reservation](../../packages/db/src/core/journal-reservation.schema.ts).
