# 0017 · Keep Mastra's tables in their own schema

Accepted · 2026-12-18

## Context

Mastra stores chats in tables that it creates while the app runs. It puts them
in `public` unless told otherwise, and doesn't turn on row-level security
(RLS). Supabase's API can serve `public` to anyone with the public key, so a
saved conversation could be read without signing in to Journl.

[Decision 0012](0012-database-access.md) protects Drizzle's tables with RLS and
a test. Neither covers Mastra's tables, and an upgrade of Mastra can add more.
Existing conversations have to survive the fix.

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
    Push[drizzle-kit push] --> Public
```

Two separate things keep the API out. Supabase only exposes `public` unless
someone adds another schema, and its public roles have no access to a new
schema until someone grants it. A table that a later version of Mastra adds is
private from the start, because it is created in the same place.

Each tool does this by design. Mastra added `schemaName` after
[a request about this risk](https://github.com/mastra-ai/mastra/issues/3189).
Supabase recommends keeping internal tables in
[a schema that isn't exposed](https://supabase.com/docs/guides/api/hardening-data-api).
`drizzle-kit push` only manages `public` by default, so it leaves Mastra alone.

### Alternatives

| Option | Why not |
| --- | --- |
| Turn on RLS from the app after Mastra starts | Wraps Mastra's classes, relies on table names, and protects nothing until someone uses chat |
| A database trigger that turns on RLS for new tables | Works, but lives outside Drizzle and Mastra, and leaves chats in the exposed schema |
| Declare Mastra's tables in Drizzle | Dozens of tables to copy again after every upgrade |
| Create the tables during a deploy with `disableInit` | Needs a deploy step that Journl doesn't have, and doesn't make the tables private |

Mastra [doesn't plan to support RLS](https://github.com/mastra-ai/mastra/issues/16991).

## Moving existing chats

A [script](../../packages/db/migrations/20261218_move_mastra_chats.sql) copies
threads, messages and working memory once the new version has created its
tables. Then it moves the old tables to another schema that isn't exposed.

Moving the old tables into `mastra` looks simpler, but Mastra puts the schema
in the names of its constraints. It doesn't recognize the old names, tries to
add a second primary key, and fails to start.

Suppose someone chats after the deploy and before the script. They get a new
first thread and empty working memory, with the same IDs as their old ones. The
script adds the old messages to that thread and keeps the working memory from
the older row. If a server with the old version later creates tables in
`public` again, running the script again collects those chats too. By then the
older row is the one in `mastra`, so history isn't replaced.

## Consequences

- Nobody has to remember anything when Mastra adds a table.
- The app's database role needs permission to create a schema.
- Old chats look missing between the deploy and the script. They stay as
  exposed as before until it has run.
- Rolling back past this change hides newer chats and creates public tables
  again. Run the script again after rolling forward. It brings back messages
  from the rollback, but not changes to thread titles or working memory.
- Adding `mastra` to Supabase's exposed schemas and granting access to it would
  undo the protection. The tests can't see production's settings.

Revisit this if Journl needs people to read chats through Supabase's API. That
would need RLS with policies for each person.

## Evidence

- [#578](https://github.com/atomly/journl/issues/578) describes the risk, and
  [#608](https://github.com/atomly/journl/pull/608) tried RLS from the app.
- The [integration test](../../apps/web/src/ai/mastra/memory/schema.integration.spec.ts)
  reads chats with a role like Supabase's, and runs the script on tables that
  Mastra created.
