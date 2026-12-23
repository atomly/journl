# 0022 · Type before the server names the document

Accepted · 2026-12-23

## Context

Someone opens today's date in the journal and starts writing. The date has
no entry yet. Before this change, the page showed a shimmer until
`journal.open` reserved a document for the date and returned its first
state. On a slow phone connection that took seconds, and the first words
typed went nowhere.

[ADR 0021](0021-keep-unsent-writes-on-the-device.md) lets a session accept
typing while it catches up, but only once it shows a document. Two cases
still waited for the server:

- **An empty date.** There is no document to show. Its ID and its first
  state come from the server.
- **A saved entry shown from the feed or a recent copy.** The date may have
  changed since that copy was made. Another tab may have moved the entry to
  a page, so the server names another document. Typing waited for the first
  read so that it never landed in the wrong one.

These had to keep working:

- Two tabs that type on the same empty date end up with one entry.
- A date moved to a page keeps its new document. Edits typed on the old copy
  belong to the date, not the page.
- An ID that is already in use, by this account or another, is never reused.
- BetterEditor stays free of journal rules
  ([ADR 0018](0018-better-editor-definitions.md)).

## Decision

The browser shows an empty date at once, with a new document ID that it
proposes. `journal.open` takes the proposal as `propose`. If the date has no
reservation and no document has that ID, the server reserves it. Otherwise
it names the date's document, or a new one, as before.

Both sides build the same first state for an empty document.
`emptyDocumentState(documentId)` in `@acme/document` seeds one empty
paragraph whose ID comes from the document ID. BetterEditor's
`seedCollaborationState` writes it with a fixed Yjs client, so the bytes are
identical. `openDocument` uses the same function when it creates a
document's first state. Edits typed on the browser's copy therefore apply on
top of the server's copy without conversion.

When the server names another document, the session carries the typed edits
over with BetterEditor's `rebaseOnto`. It compares what was typed with the
copy it was typed on, and turns the difference into ordinary operations on
the named document. Nothing was sent before the first read, so nothing has
to be undone.

| Option | Why not |
| --- | --- |
| Reserve the document when the date is shown | Every date someone scrolls past would get a document. Most stay empty. |
| Keep waiting for the first read | The first words on a slow connection are the ones this change is for. |
| A random first state on each side, merged by Yjs | Two copies of the empty paragraph would merge into two paragraphs. The first keystrokes of each tab would land in separate blocks. |
| Send the typed Yjs updates to the named document | The updates refer to Yjs items of a document the server never had. They would wait forever for their missing parts. |
| Let the server carry the edits | The server would need the browser's copy and its edits. The browser already has both. |

## Design

### Two tabs on one empty date

```mermaid
sequenceDiagram
    participant A as Tab A
    participant B as Tab B
    participant API as journal.open
    A->>A: Show seed of document PA, type "Morning"
    B->>B: Show seed of document PB, type "Evening"
    A->>API: open(date, propose PA)
    API-->>A: PA reserved, first state = seed of PA
    Note over A: The typed edits apply as they are. A sends them.
    B->>API: open(date, propose PB)
    API-->>B: The date already has PA
    Note over B: rebaseOnto(seed of PB → typed, onto PA)
    B->>B: Restart on PA, add "Evening" as a new paragraph
    B->>API: commit(edits on PA)
```

Each tab proposes its own ID, because two tabs cannot agree on one without
the server. The loser carries its edits over. Its seeded paragraph does not
exist in `PA`, so its text becomes a new paragraph after A's. If A had not
typed yet, B's text fills A's empty paragraph instead.

### A date that became a page

Tab A shows a recent copy of the date's document `X` and takes typing.
Another tab has moved the entry to a page. The page keeps `X`, and the date
now has a new document `Y` with a reference to the page.

1. A's first read asks for the date with `known: X`.
2. The server answers with `Y`.
3. A compares its copy of `X` with what it typed. It finds one edited
   paragraph.
4. `Y` does not have that paragraph, so A adds it there with a new block ID.
   Block IDs are unique across a store, so `X`'s IDs cannot be reused.
5. A's session restarts on `Y` and sends the edit. The page never receives it.

The editor shows `Y` in place of `X`. BetterEditor's view keeps focus and
puts the caret back in the same block, or at the end when that block got a
new ID. Someone typing through the switch keeps typing without a click.

### What `rebaseOnto` carries

| Change in the typed copy | Block exists in the target | Block does not exist in the target |
| --- | --- | --- |
| Added block | Not possible | Added after the target's last block, with a new ID |
| Edited block | Edited in place | Added with a new ID, with its whole content |
| Moved block | Moved in place | Dropped |
| Removed block | Removed | Dropped. The target never had it |

An untouched target with one empty paragraph is filled, not appended to.

### Kept edits and proposals

ADR 0021 finds kept writes again by document ID. A proposed document is not
known to the server yet, so the next page load would not know its ID. Each
record of a proposed document also stores where it was typed, such as the
date. When a date is still empty on load, the browser proposes the ID that a
closed tab left there, and the kept writes apply to the seed again. Once the
server reserves the document, the record drops the place and is found by
document ID like any other.

### Who owns what

- **`@acme/document`** decides what an empty document is and derives its
  paragraph ID.
- **BetterEditor** seeds states, and turns edits on one copy into operations
  on another. It does not know about dates or reservations.
- **Journl's session** decides when to propose, notices when the server
  names another document, and restarts with the carried edits.
- **`journal.open`** decides whether a proposal is accepted.

### Failure boundaries

| Event | Expected result |
| --- | --- |
| Two tabs type on one empty date | One entry. The tab that lost carries its text over as new paragraphs |
| A recent copy is of an entry that became a page | Typed edits land in the date's new document. The page keeps what it had |
| A proposal names an ID in use by any account | The server makes a new document. The browser carries its edits over |
| A tab closes before the server reserves its proposal | The next load proposes the same ID and restores the kept writes |
| The first read fails | Typing continues. The session retries. Nothing is sent before it answers |
| The server names another document while someone types | The editor keeps focus and the caret. Typing continues in the named document |

## Consequences

Writing starts as soon as a date or a recent copy is on screen. A date with
no entry costs no request before the first keystroke shows.

The seeded empty paragraph has an ID derived from the document ID. That ID
is not secret, and it only has to differ between documents.

Carrying edits over loses some detail. An edited paragraph is copied whole,
so a page and a date can both end up with its earlier text. Moves and
removals of blocks the target lacks are dropped. These cases need a date to
change identity in the second between showing it and the first read.

Limits:

- A saved entry with no recent copy still shows a shimmer until the server
  answers. There is no copy to show.
- Kept writes of a saved entry that became a page stay with the page's
  document. They are restored when that page opens, not on the date.

## Evidence

- [Seeding](../../packages/better-editor/src/engine/collaboration.ts) and [carrying edits](../../packages/better-editor/src/collaboration/rebase.ts), with [their tests](../../packages/better-editor/src/collaboration/rebase.spec.ts).
- [The empty document](../../packages/document/src/empty-document.ts) shared by the browser and `openDocument`.
- [Reservation with a proposed ID](../../apps/web/src/trpc/procedures/journal.ts) and its [integration tests](../../apps/web/src/documents/collaboration.integration.spec.ts).
- [Browser tests](../../apps/web/src/app/(app)/journal/journal-open.browser.spec.ts) cover typing before the server answers on an empty date and a saved entry, two tabs on one empty date, a date that became a page while a tab showed it, and kept edits of an entry another device moved to a page, in desktop Chromium and mobile WebKit. The tabs that switch documents keep typing without a click.
