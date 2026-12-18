# 0014 · Use one document session for pages, journals and agents

Accepted · 2026-12-18 · Retrospective

## Context

Two tabs could start the same empty journal date, or an agent could finish a
rewrite while the author kept typing. The first shared editing implementation
still had separate tables, procedures and hooks for pages and journal entries.
The same fix could require changes in three places.

## Decision

Supersedes [0006](0006-save-queue.md). Open a shared Yjs document from the
stored blocks on first use. Pass edits through one document writer with a base
revision, a write ID and an update. Within a transaction, check access, lock the
owner’s Explore state before the document, merge the change, update affected
block rows and save the shared state and commit receipt. A repeated write ID for
that document returns the recorded revision.

Reserve one document per owner and empty journal date. Turn the reservation into
an entry on the first edit. Page titles save separately from the body.

## Consequences

An editor can retry a lost response without applying an edit twice. A new
editing surface supplies a way to open its document. Writing block rows
independently would leave open sessions out of sync. Unsaved edits live only in
the open session. A cached saved revision can speed up reopening, but a reload
can lose pending edits.

See [event delivery](0010-document-events.md) for reconnects,
[access checks](0012-database-access.md) for ownership and
[overlapping edits](0015-merge-overlapping-edits.md) for merge behavior.

## Evidence

- [#532](https://github.com/atomly/journl/pull/532) bound editor state and history to Yjs.
- [#535](https://github.com/atomly/journl/pull/535) committed blocks with session state.
- [#536](https://github.com/atomly/journl/pull/536) reserved empty dates.
- [#539](https://github.com/atomly/journl/pull/539) adopted shared writes for agents.
- [#542](https://github.com/atomly/journl/pull/542) switched both editors.
- [#554](https://github.com/atomly/journl/pull/554) unified the implementations and removed draft restoration.
- [#555](https://github.com/atomly/journl/pull/555) covered the common path against PostgreSQL.
- See the [server writer](../../apps/web/src/documents/collaboration.ts), [browser session](../../apps/web/src/components/editor/document-session.ts) and [journal reservation](../../packages/db/src/core/journal-reservation.schema.ts).
