# 0018 · Change the database with committed migrations

Accepted · 2026-12-19

## Context

`pnpm db:push` compared the Drizzle schema with a database and changed whatever
differed. That comparison is wrong for the Explore tables, which use foreign
keys on two or three columns so that a row can only point at its owner's data.
In `drizzle-kit` 0.31.11:

- A unique index that a foreign key points at is read as missing, so push tries
  to create it again and fails.
- The columns of a composite key can come back in a different order, so push
  replaces keys that are already correct.
- Names over PostgreSQL's 63-character limit never match the shortened name.

Push runs each statement on its own. A failure leaves the earlier changes in
place. It also failed on an empty database, because it adds the foreign keys
before the unique indexes they need.

## Decision

Commit an SQL migration with every schema change and apply it with
`pnpm db:migrate`. Remove `db:push`.

```mermaid
flowchart LR
    Schema[Drizzle schema] -->|db:generate| Compare{Compare with the<br>last snapshot}
    Compare --> File[SQL migration<br>and new snapshot]
    File -->|Review and commit| Migrate[db:migrate]
    Migrate -->|New files only,<br>one transaction| DB[(Database)]
    DB -.->|Which ones ran| Migrate
```

Drizzle compares the schema with a snapshot in the repository. It never reads
the tables of a database, so the mistakes above can't happen. If any statement
fails, PostgreSQL undoes the whole run.

### Alternatives

| Option | Why not |
| --- | --- |
| Adjust the schema until push reports no changes | Tried with short names and unique constraints. Push still replaced composite keys, and wanted to drop constraints that other tables need |
| Remove the composite foreign keys | They stop one person's data from pointing at another's |
| Patch `drizzle-kit` | The project doesn't patch dependencies |
| Wait for Drizzle 1.0 | Still a release candidate, and not tested here |

## Databases that already exist

The first migration creates every table, so it fails on a database that already
has them. Record it as applied there first. The pull request has the SQL.

Files in `packages/db/sql` are from before this decision. They stay as a record,
and nothing runs them.

## Consequences

- Reviewers see the SQL that will run, and can edit it. A rename, for example,
  needs care to keep the data.
- Drizzle still puts a new composite foreign key before the unique index it
  needs. Move the index up in the generated file. An integration test applies
  the migrations to an empty database and fails if the order is wrong.
- A unit test fails when a schema change has no migration.
- Changes made to a database by hand go unnoticed.
- Two branches can both add the next migration. The second one to merge has to
  generate its migration again.
- Someone still has to run `db:migrate` when a change ships. Deploys don't.

Revisit the last point if a deploy ever goes out before its migration.

## Evidence

- The [unit test](../../packages/db/src/migrations.spec.ts) compares the schema
  with the last snapshot.
- The [integration test](../../apps/web/src/testing/migrations.integration.spec.ts)
  migrates an empty database and compares it with the schema.
- Drizzle describes both approaches in
  [its migration guide](https://orm.drizzle.team/docs/migrations).
