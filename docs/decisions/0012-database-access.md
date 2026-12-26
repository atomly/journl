# 0012 · Enable row-level security and enforce ownership in the app

Accepted · 2026-12-18 · Retrospective

## Context

Supabase’s public role could read an exposed table if its schema omitted
row-level security (RLS). Separately, the app connects as the table owner. The
app still needs to decide which documents the signed-in user can access.

## Decision

Enable RLS on every Drizzle table and test the schema for omissions. Apply the
same owner predicate to live document reads, writes and event delivery. Derive
the user ID from the authenticated session.

Mastra creates its own tables, which are not part of the Drizzle schema.
[Decision 0017](0017-mastra-schema.md) covers them.

## Two access paths

```mermaid
flowchart TD
    Public[Supabase public role] --> RLS[Table row-level security]
    RLS -->|No applicable policy| Deny[No rows visible]
    Browser[Authenticated app request] --> User[Resolve session user]
    User --> Scope[Scope document query by owner]
    Scope -->|Authorized| DB[App database connection]
    Scope -->|No match| Hide[No document returned]
    Signal[Change notification] --> Scope
```

The diagram separates the roles. Row-level security constrains direct access
through the public role. The application connection operates with owner
privileges. A missing owner predicate on that path can still expose another
account’s data. Conversely, filtering every app query would do nothing for
a new table accidentally readable directly through Supabase.

### Where an ownership check belongs

| Operation | Boundary | Failure to prevent |
| --- | --- | --- |
| Open or catch up | Join the requested ID to a document the session user owns | Returning a stored editing snapshot by ID alone |
| Commit | Resolve the owner, acquire locks in order and recheck access when locking the document | Trusting a check performed before ownership or availability changed |
| Subscribe | Filter requested IDs and scope subsequent reads of revisions and titles | Treating an existing stream or a change signal as a permanent grant |
| Write through an agent | Open the server draft with the authenticated context | Trusting the identity in a model request |

A useful distinction is between two tabs of the same account and two logged-in
accounts. Shared editing supports the first. A successful merge test in that
configuration says nothing about isolation between users.

## Consequences

The schema test enumerates the
exported PostgreSQL tables and checks the RLS flag. It cannot inspect a live
deployment or determine whether a future policy grants too much access. The
integration case for a second account covers opening, syncing, committing and
following the first account’s document. Both checks matter.

Introducing viewers or invited editors would change the assumption that the
same predicate governs reads and writes. That warrants an explicit decision
about read access, edits, cached state and revocation for open streams.

## Evidence

- See [document locks and reads](../../apps/web/src/documents/storage.ts) and [stream visibility](../../packages/better-editor/src/server/event-stream.ts).
- [#553](https://github.com/atomly/journl/pull/553) enabled row-level security across the schema.
- [#554](https://github.com/atomly/journl/pull/554) centralized document access checks.
- See the [schema test](../../packages/db/src/schema.spec.ts), [access predicate](../../apps/web/src/documents/access.ts) and [collaboration tests](../../apps/web/src/documents/collaboration.integration.spec.ts).
