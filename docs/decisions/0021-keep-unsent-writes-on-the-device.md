# 0021 · Keep typing while a session catches up, and keep unsent writes on the device

Accepted · 2026-12-23

## Context

Someone writes in a page on a train. The connection drops. Before this
change, the editor stopped accepting input as soon as the
[document session](0014-document-sessions.md) noticed. It also stopped
after every gap in the [event stream](0010-document-events.md), every
reconnect and every tab wake-up, until a read confirmed the saved state.
Edits typed just before the drop lived only in memory. A reload, a closed
tab, a crash or a phone discarding the tab lost them. Mobile browsers often
skip the `beforeunload` prompt that was the only guard.

[#585](https://github.com/atomly/journl/issues/585) asked for unsent edits
to survive those events. The editor-loading proposal asked for writing to
start at once. Both needed the same parts:

- A session that accepts typing before it has confirmed the saved state.
- A record of the writes the server has not confirmed, as plain data.
- A place on the device to keep that record, per account.

These had to keep working:

- The server merges late writes. It applies each write ID only once
  ([ADR 0014](0014-document-sessions.md)). It can merge edits typed on a
  state up to 32 revisions old ([ADR 0015](0015-merge-overlapping-edits.md)).
- BetterEditor holds no storage policy ([ADR 0018](0018-better-editor-definitions.md)).
- Another account on the same browser never sees or sends these edits.

## Decision

The session gains a `local` status. A document that is already shown stays
editable while the session catches up. Nothing is sent before the first read
answers, so the server can say what is saved first.

The session reports its unsent writes through `onPending` and restores them
through `initial.pending`. A report is plain `SessionWrite` data: write ID,
base revision, Yjs update and, where present, the saved edits it repeats.
Journl stores the reports in IndexedDB, behind a `LocalEditStore` interface
with one shared contract test suite.

Journl keeps only unsent writes, never the whole document. It restores them
on top of the saved state that the page opens with. That state comes from
the server, so it holds every edit the writes depend on.

| Option | Why not |
| --- | --- |
| `y-indexeddb` | It stores every update, local and remote, and applies them all on load. It has no idea of a confirmed write or a revision, so it cannot tell which updates still need sending. It ties storage to Yjs, and it was last published in November 2023. |
| Store the whole document too | Encoding the document after each batch costs main-thread time that grows with the document. Pages cannot load offline without a service worker, so a stored copy would never be shown. |
| OPFS with WASM SQLite | It needs a worker and one writer tab. That is too heavy for a short list of writes. |
| `localStorage` or `sessionStorage` | Synchronous, about 5 MB, strings only. `sessionStorage` is lost when the tab closes. #584 removed the old version for these reasons. |
| Background Sync | Not available in Safari. |

## Design

### Offline typing, then a reload

```mermaid
sequenceDiagram
    participant Editor
    participant Session as BetterEditor session
    participant Journl as Journl session
    participant Device as IndexedDB
    participant API as Web app
    Editor->>Session: Typing
    Session->>API: commit(write a1)
    API--xSession: Network error
    Session->>Journl: onPending([a1])
    Journl->>Device: put(account, document, session, [a1])
    Note over Editor,Device: The tab reloads. No prompt, because the writes are kept.
    Journl->>API: open(document)
    API-->>Journl: Saved state at revision 7
    Journl->>Device: Writes that closed tabs left
    Device-->>Journl: [a1]
    Journl->>Session: initial = state 7 + pending [a1]
    Session-->>Editor: Text with a1, editable (local)
    Session->>API: First read confirms revision 7
    Session->>API: commit(a1, same ID)
    API-->>Session: Revision 8
    Session->>Journl: onPending([])
    Journl->>Device: Remove the record
```

The session reports shortly after typing (once per 100 ms batch), after each
receipt, when the page is hidden or left, and when it closes. Each report
replaces the stored list. The batch that is still collecting edits gets its
ID when it starts, so a reported batch is later sent with the same ID.

### Several tabs

Each session keeps its own record, keyed by account, document and session.
Each tab holds a Web Lock for its lifetime. The browser releases the lock
when the tab closes or crashes. When a page loads, Journl reads the
account's records and asks which tab locks are still held. Records of closed
tabs go to the next session that opens their document. That session saves
them under its own record and removes the old records in the same
transaction.

A live tab keeps its records, because it still sends them. If two new tabs
take the same left records, both send the same write IDs, and the server
saves each write once. Without Web Locks, every left record is handed over,
and write IDs still prevent double saves.

### Accounts and sign-out

Records are read by account only. Choosing to sign out removes that
account's records. The browser asks first, because signing out drops them.
An expired session removes nothing. The edits come back when the same
account signs in again.

### Who owns what

- **BetterEditor** decides when writes are unsent, gives each batch a stable
  ID and reports writes as plain data. It never stores them.
- **Journl's session** decides which records a session restores, saves each
  report and removes a record when the user discards the edits.
- **The store adapter** is the only code that knows about IndexedDB.
  Replacing it means one new file that passes the contract tests.

### Failure boundaries

| Event | Expected result |
| --- | --- |
| The tab reloads, closes or crashes with unsent writes | The next open of that document restores and sends them |
| Restored writes are too old to merge | The existing copy or discard dialog opens. Discarding removes the record |
| IndexedDB is missing, refuses to open or does not answer within a second | Edits stay in memory. Offline typing pauses and the leave prompt returns, as before. Editors never wait longer than that second |
| Storage is full | Saving stops claiming that edits are kept, and the leave prompt returns |
| Another account signs in | It never reads the first account's records |
| A tab closes while another tab is open | The open tab does not take the records. The next page load does |

## Consequences

Typing no longer stops on gaps, reconnects or wake-ups. While edits are kept
on the device, it continues offline too, and leaving the page needs no
prompt. A reload or closed tab no longer loses unsent writes. Before the
first read, typing still waits. The document may turn out to be another
one, as when a date has become a page.
[ADR 0022](0022-type-before-the-server-names-the-document.md) lifts that
wait.

The cost while typing is one merge of the current batch's updates per
100 ms and one IndexedDB write per report. Nothing runs per keystroke beyond
what the session already did.

Limits:

- Safari deletes script-written storage for sites not used for 7 days. Edits
  left unsent that long are lost.
- Records of a tab that closes while another tab stays open wait for the
  next page load.
- Pages still need the network to load. Offline page loads need a service
  worker, which is out of scope.

Revisit this if Journl adds offline page loads, or if a single document's
unsent writes grow large enough that a report each batch becomes costly.

## Evidence

- [#585](https://github.com/atomly/journl/issues/585) states the goals and the research questions.
- [Session](../../packages/better-editor/src/collaboration/session.ts) and its [local-status tests](../../packages/better-editor/src/collaboration/session-local.spec.ts).
- [Local edit store](../../apps/web/src/components/editor/local-edits/local-edit-store.ts), its [contract](../../apps/web/src/components/editor/local-edits/local-edit-store.contract.ts) and the [tab coordination](../../apps/web/src/components/editor/local-edits/local-edits.ts).
- [Browser tests](../../apps/web/src/components/editor/local-edits/local-edits.browser.spec.ts) cover reload, a closed tab, two tabs, sign-out, an expired session and edits too old to merge, in desktop Chromium and mobile WebKit.
