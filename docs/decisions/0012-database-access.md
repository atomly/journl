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

## Consequences

Opening multiple tabs does not grant access to another account’s writing. A
future sharing change must address the common predicate and stream visibility
together. The schema test checks declarations. Applying those changes to a
deployed database and testing access across accounts remain separate checks.

## Evidence

- [#553](https://github.com/atomly/journl/pull/553) enabled row-level security across the schema.
- [#554](https://github.com/atomly/journl/pull/554) centralized document access checks.
- See the [schema test](../../packages/db/src/schema.spec.ts), [access predicate](../../apps/web/src/documents/access.ts) and [collaboration tests](../../apps/web/src/documents/collaboration.integration.spec.ts).
