# 0017 · Keep Mastra's tables in their own schema

Accepted · 2026-12-18

## Context

Mastra stores chats in tables that it creates while the app runs. It puts them
in `public` unless told otherwise, and doesn't turn on row-level security
(RLS). Supabase's API can serve `public` to anyone with the public key, so a
saved conversation could be read without signing in to Journl.

[Decision 0012](0012-database-access.md) protects Drizzle's tables with RLS and
a test. Neither covers Mastra's tables, and an upgrade of Mastra can add more.

## Decision

Pass `schemaName: "mastra"` to Mastra's chat storage and vector storage. Mastra
then creates the schema and every table inside it.

```mermaid
flowchart LR
    Anyone[Public key] --> API[Supabase API]
    API -->|Exposed| Public[public schema<br>Drizzle tables with RLS]
    API -.->|Not exposed, no grant| Mastra[mastra schema<br>Mastra tables]
    App[Journl server] --> Public
    App --> Mastra
    Migrations[Drizzle migrations] --> Public
```

Two separate things keep the API out. Supabase only exposes `public` unless
someone adds another schema, and its public roles have no access to a new
schema until someone grants it. A table that a later version of Mastra adds is
private from the start, because it is created in the same place.

Each tool does this by design. Mastra added `schemaName` after
[a request about this risk](https://github.com/mastra-ai/mastra/issues/3189).
Supabase recommends keeping internal tables in
[a schema that isn't exposed](https://supabase.com/docs/guides/api/hardening-data-api).
Drizzle only manages the tables in its own schema files, so it leaves Mastra
alone.

### Alternatives

| Option | Why not |
| --- | --- |
| Turn on RLS from the app after Mastra starts | Wraps Mastra's classes, relies on table names, and protects nothing until someone uses chat |
| A database trigger that turns on RLS for new tables | Works, but lives outside Drizzle and Mastra, and leaves chats in the exposed schema |
| Declare Mastra's tables in Drizzle | Dozens of tables to copy again after every upgrade |
| Create the tables during a deploy with `disableInit` | Needs a deploy step that Journl doesn't have, and doesn't make the tables private |

Mastra [doesn't plan to support RLS](https://github.com/mastra-ai/mastra/issues/16991).

## Starting over with empty chats

Existing chats are not kept. Mastra creates empty tables in `mastra`, and the
old ones in `public` have to be dropped by hand. `db:push` was meant to do it,
but [it can't update this database](0018-database-migrations.md).

Drop them after the deploy. A server that still runs the old version stops
saving chats once its tables are gone. One that starts later creates them in
`public` again, so check once more when no old servers are left.

Keeping the chats would have needed a script. Mastra puts the schema in the
names of its constraints, so it doesn't recognize tables that were moved. It
tries to add a second primary key and fails to start.

## Consequences

- Nobody has to remember anything when Mastra adds a table.
- Everyone's earlier chats and the assistant's saved preferences are gone.
- The app's database role needs permission to create a schema.
- Old chats stay as exposed as before until their tables are dropped.
- Adding `mastra` to Supabase's exposed schemas and granting access to it would
  undo the protection. The tests can't see production's settings.

Revisit this if Journl needs people to read chats through Supabase's API. That
would need RLS with policies for each person.

## Evidence

- [#578](https://github.com/atomly/journl/issues/578) describes the risk, and
  [#608](https://github.com/atomly/journl/pull/608) tried RLS from the app.
- The [integration test](../../apps/web/src/ai/mastra/memory/schema.integration.spec.ts)
  saves a chat with Journl's storage and checks what a role like Supabase's can
  read.
